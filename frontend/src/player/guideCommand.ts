import type {Drone,Frame,MatchEvent,Robot} from '../types';
import type {CommandShot} from './GuideCommandCamera';
import {driveCode,keyLabel,movement} from './options';

type Stage='idle'|'fly'|'strike'|'impact'|'dart'|'result';
type Copy=[string,string,string,string,string];
const returning=(d:Drone)=>['return','align','descend','charge'].includes(d.flight_phase??'');
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));

// All motion goes through the same single-aircraft orders as a match. A
// commander fleet assignment would override the pilot's stick on every tick.
export class GuideCommand {
  stage:Stage='idle';
  camera?:CommandShot;
  fast=false;
  canAttack=false;
  strike?:MatchEvent;
  dart?:MatchEvent;
  private forward=0;
  private right=0;
  private index=0;
  private yaw=0;
  private distance=0;
  private phase='';
  private lastAngle?:number;
  private ready=false;
  private runUntil=0;
  private holdUntil=0;
  private retry=false;
  private launched=false;
  private pressed=false;
  get manual(){return this.stage==='fly';}
  constructor(hangar?:Robot){
    if(!hangar)return;
    this.stage='fly';
    this.index=hangar.drones![0].index;
  }
  steer(forward:number,right:number){
    const scale=Math.max(1,Math.hypot(forward,right));
    this.forward=forward/scale;this.right=right/scale;
    if(this.manual&&forward>0)this.pressed=true;
  }
  attack(){
    if(!this.manual||!this.canAttack)return;
    this.stage='strike';this.canAttack=false;
    this.steer(0,0);
  }
  private craft(r:Robot){return r.drones!.find(d=>d.index===this.index)!;}
  private order(f:Frame,d:Drone){
    if(this.stage==='impact'||this.stage==='dart'||this.stage==='result'){
      if(d.state==='flying'&&!returning(d))return {dock:true};
      return;
    }
    if(returning(d))return;
    const b=f.outposts.blue;
    if(this.manual){
      if(!this.pressed&&d.state!=='flying')return;
      // Throttle down near the tower. The pilot can still back out or orbit
      // the rotating armor, and releasing both axes commands a hover.
      const forward=this.forward*Math.min(.44,Math.max(0,this.distance-2)*.19);
      const thrust=this.forward<0?this.forward*.44:forward,side=this.right*.44;
      const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
      return {move:[thrust*c-side*s,thrust*s+side*c,0]};
    }
    // Hold one approach bearing. The guard needs a longer run-up than the
    // normal fleet's 0.45 m approach to register 50 ms of contact.
    const plate=b.armor_plates![0],gap=.74;
    const radius=Math.hypot(plate.center[0]-b.x,plate.center[1]-b.y)+gap;
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
    const angle=Math.atan2(plate.normal[1],plate.normal[0]);
    const spin=wrap(angle-(this.lastAngle??angle))/f.dt;
    this.lastAngle=angle;
    // Match the acceleration and attitude rise used by the 2761 flight
    // controller. Measure the actual plate phase on each referee tick.
    const lead=Math.sqrt(2*(gap-.0705)/(9.81*Math.tan(.6)))+.125;
    const error=wrap(angle+spin*lead-this.yaw-Math.PI);
    if(this.ready&&!d.flight_phase&&Math.abs(error)<.07){
      this.runUntil=f.time+lead+.20;this.ready=false;
    }
    if(f.time<this.runUntil)return {move:[c,s,0]};
    return {goto:[b.x-radius*c,b.y-radius*s,plate.center[2]]};
  }
  controls(f:Frame,r:Robot){
    const order=this.order(f,this.craft(r));
    return order?{drones:{[this.index]:order}}:{};
  }
  observe(f:Frame,r:Robot){
    let d=this.craft(r);
    this.fast=false;
    if(this.manual||this.stage==='strike'){
      if(returning(d)||d.state==='disabled'){
        // A late pilot may reach the automatic return deadline. Pick another
        // charged aircraft and require a new takeoff input.
        const spare=r.drones!.find(x=>!returning(x)&&x.state==='docked'&&x.battery_wh>0);
        if(spare){d=spare;this.index=d.index;}
        this.stage='fly';this.ready=this.pressed=false;this.runUntil=0;
        this.retry=true;this.steer(0,0);
      }
      const dx=f.outposts.blue.x-d.x,dy=f.outposts.blue.y-d.y;
      this.distance=Math.hypot(dx,dy);
      if(this.manual)this.yaw=Math.atan2(dy,dx);
      this.phase=d.flight_phase??'';
      this.fast=['dispatch','queued','launch','wait','recognize','recover'].includes(this.phase)||returning(d);
      this.canAttack=this.manual&&d.state==='flying'&&!returning(d)&&this.distance<=2.8;
      this.camera=d.state==='flying'?{kind:this.manual?'drone':'strike',index:d.index,yaw:this.yaw}:undefined;
      if(this.stage==='strike'){
        if(this.phase==='recognize')this.ready=true;
        if(this.phase==='recover'){this.runUntil=0;this.ready=false;}
        const hit=f.events.find(e=>e.type==='drone_strike'&&e.drone===d.id&&e.target==='outpost'&&e.target_team==='blue');
        if(hit?.valid&&(hit.damage??0)>0){
          this.strike=hit;this.stage='impact';this.holdUntil=f.time+1.1;this.fast=false;
        }
      }
    }
    if(this.stage==='impact'&&f.time>=this.holdUntil){this.stage='dart';this.camera=undefined;}
    if(this.stage==='dart'){
      const darts=f.darts!.red;
      this.launched||=f.events.some(e=>e.type==='dart_launch'&&e.team==='red');
      this.fast=!this.launched&&(darts.phase==='opening'||darts.phase==='cooldown'||darts.phase==='closing'||
        darts.phase==='closed'&&!darts.credits&&f.time<240);
      this.camera=this.launched||darts.phase==='opening'||darts.phase==='open'?
        {kind:'dart',index:0,yaw:0,released:this.launched}:undefined;
      this.dart=f.events.find(e=>(e.type==='dart_hit'||e.type==='dart_miss')&&e.team==='red');
      if(this.launched&&this.dart){this.stage='result';this.holdUntil=f.time+1.1;}
    }
    return this.stage==='result'&&f.time>=this.holdUntil;
  }
  copy(f:Frame,touch:boolean):Copy{
    const impact=this.strike?'前哨站 −'+this.strike.damage+' HP':'';
    const result=this.dart?.type==='dart_hit'?'飞镖命中，基地 −'+this.dart.damage+' HP！':'飞镖未命中，'+this.dart?.reason+'。';
    const success=impact+'。'+result+' 指挥手还能派机侦察、反导，或给哨兵下令。';
    const hint=touch?'推摇杆飞行':movement()+' 飞行';
    const range='蓝方前哨　'+this.distance.toFixed(1)+' m';
    if(this.manual){
      if(!this.camera)return ['指挥手，起飞！',this.retry?'上一架无人机已返航。换一架继续飞，趁电量充足靠近前哨。':
        '从 6 号机库放飞一架无人机。出舱后看机头图传，自己飞向蓝方前哨站。',touch?'向前推摇杆':keyLabel('KeyW')+' 起飞',
        this.phase==='dispatch'?'升降台上升中':this.index+' 号机',success];
      if(this.canAttack)return ['发起突击','松开方向控制，保持悬停。下达突击指令，无人机会识别旋转装甲，找准时机撞上去。',touch?'点击突击':keyLabel('Space')+' 突击',range,success];
      return ['飞向蓝方前哨站','机头对准前哨，向前飞到 2.8 米内。左右横移可以绕开障碍，松开就会悬停。',hint,range,success];
    }
    if(this.stage==='strike')return ['等装甲转到正面','先悬停识别，再加速撞击。擦过外壳不会扣血，没打中会重新进场。',
      this.phase==='recover'?'调整姿态':this.phase==='recognize'?'识别中':this.runUntil>f.time?'突击中':'对准装甲',range,success];
    if(this.stage==='impact')return ['撞中前哨！','这次撞击通过裁判判定。无人机正在返航，下一步指挥飞镖打基地。','观察撞击效果',impact,success];
    const d=f.darts!.red;
    if(this.dart)return [result,'飞镖要命中检测区才有效。留意敌方无人机，它们也能拦截飞镖。','观察落点',impact,success];
    if(this.launched)return ['跟随飞镖','看飞镖从架上弹出，越过场地，飞向蓝方基地的固定靶。','观察落点','飞镖在途',success];
    if(d.phase==='opening')return ['舱门开启中','开舱要 7 秒，完全打开后有 30 秒发射。瞄准基地固定靶，首发命中还能中断对手图传。','等待开舱',Math.round(100*d.gate)+'%',success];
    if(d.phase==='open')return ['发射飞镖','舱门已开，发射一枚。命中基地固定靶可以造成 200 点伤害。',touch?'指挥 → 飞镖控制 → 发射飞镖':'L 发射飞镖','余下 '+Math.ceil(d.phase_left)+' 秒',success];
    if(!d.credits&&f.time>=240)return ['本局开舱机会已用完','这一局错过了发射窗口。重新开局后，在舱门完全打开的 30 秒内发射。','点击重新开局','无开舱机会',success];
    if(d.phase!=='closed'||!d.credits)return ['准备第二次开舱','第一次开舱时间已过。开赛满 4 分钟会再获得一次机会。','等待开舱机会',impact,success];
    return ['飞镖瞄准基地固定靶','打开飞镖控制，确认基地固定靶并开舱。正式比赛中，开赛满 30 秒和 4 分钟各得一次开舱机会。',
      touch?'指挥 → 飞镖控制 → 确认开舱':'I 飞镖控制　2 基地固定　L 开舱',impact,success];
  }
}

export function bindGuideFlightKeys(command:GuideCommand){
  const pressed=new Set<string>();
  const update=()=>command.steer(Number(pressed.has('KeyW'))-Number(pressed.has('KeyS')),
    Number(pressed.has('KeyD'))-Number(pressed.has('KeyA')));
  const key=(event:KeyboardEvent)=>{
    const code=driveCode(event),down=event.type==='keydown';
    if(!command.manual||!['KeyW','KeyA','KeyS','KeyD','Space'].includes(code))return;
    if(down&&(event.altKey||event.ctrlKey||event.metaKey||event.isComposing))return;
    event.preventDefault();
    if(code==='Space'){if(down&&!event.repeat)command.attack();return;}
    if(down)pressed.add(code);else pressed.delete(code);
    update();
  };
  const reset=()=>{pressed.clear();update();};
  window.addEventListener('keydown',key);
  window.addEventListener('keyup',key);
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',reset);
  return ()=>{
    window.removeEventListener('keydown',key);
    window.removeEventListener('keyup',key);
    window.removeEventListener('blur',reset);
    document.removeEventListener('visibilitychange',reset);reset();
  };
}
