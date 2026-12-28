import {DEMO_STAGES,HEAVY_CONCEPT,HEAVY_DUAL,HEAVY_FIRE_DURATION} from '../heavyConcept';
import type {Object3D,Vector3} from 'three';
import type {RobotHardware} from '../types';

export const dualAxes=['肩部偏航','肩部抬升','上臂旋转','肘部屈伸','前臂旋转','腕部俯仰','腕部旋转','夹爪开合'];
export const heavyAxes=['基座偏航','大臂俯仰','肘部齿轮','前臂旋转','腕部俯仰','腕部带传动','夹爪开合'];
export type Clip={label:string;at:number;duration:number};
export function clipsFor(m:RobotHardware){
  const clips:Clip[]=[];
  function add(label:string,duration:number,at=0){clips.push({label,at,duration});}
  if(m.drone_count){
    for(let i=0;i<m.drone_count;i++)add('机位 '+(i+1)+' 起降',8,8*i);
    add('平台升降',4);add('旋翼对转',4);add('机库偏航',5);add('机库俯仰',5);
    return clips;
  }
  if(m.asset===HEAVY_CONCEPT){
    add('悬挂压缩',4);add('云台偏航',5);add('云台俯仰',5);add('摩擦轮',4);
    heavyAxes.forEach(label=>add(label,3));
    DEMO_STAGES.forEach(({label,at},i)=>add(label,DEMO_STAGES[i+1]?DEMO_STAGES[i+1].at-at:HEAVY_FIRE_DURATION,at));
  }else if(m.asset===HEAVY_DUAL){
    add('舵轮转向',4);add('展臂',2.75);
    dualAxes.forEach(label=>add(label,3));
    add('双臂前伸',3.05,2.75);add('双臂取矿',5);add('协同兑矿',5);add('安装模块',6,5.8);
    add('腰部偏航',4);add('模块俯仰',4);add('摩擦轮',4);add('发射',HEAVY_FIRE_DURATION);add('收臂',2.75,13.25);
  }else{
    add('云台偏航',5);
    if([2773,2774,2775].includes(m.slot))add('小轴微调',4);
    if(m.slot===2774)add('云台横滚',5);
    add('云台俯仰',5);
    add('摩擦轮',4);
    if(m.slot===2733)add('弹链传动',6);
    if(m.leg_type)add('轮腿伸缩',4);
    if(m.slot===2771)add('四连杆悬挂',4);
    add('云台瞄准',5);
    add('发射',3);
    if(m.transform_allowed)add('过洞收展',6);
    if(m.capabilities.jump){add('普通跳',3);add('大跳',3);}
    if(m.step_climb_m||m.slot===2771)add('登阶',4);
    if(m.capabilities.self_righting)add('自行翻正',5);
  }
  add('底盘行驶',4);
  return clips;
}
export type ShowClock={
  clips:Clip[];selected:number;playing:boolean;speed:number;elapsed:number;
  current:number;action:string;phase:number;duration:number;
  zoom:number;focusY?:number;detail?:{node:Object3D;point:Vector3};invalidate?:()=>void;
  report:(clock:ShowClock)=>void;
};
export function advance(c:ShowClock,dt:number){
  const playlist=c.selected<0;
  const single=c.clips[Math.max(0,c.selected)];
  c.duration=playlist?c.clips.reduce((sum,s)=>sum+s.duration,0):single.duration;
  if(c.playing)c.elapsed=(c.elapsed+Math.min(dt,.05)*c.speed)%c.duration;
  let local=Math.min(c.duration-.00001,c.elapsed),clip=single;
  if(playlist)for(const item of c.clips){
    clip=item;
    if(local<item.duration)break;
    local-=item.duration;
  }
  c.action=clip.label;
  c.phase=local/clip.duration;
  c.current=clip.at+local;
  c.report(c);
}

// Display choreography only. Leg lengths use the active chassis limits.
export function legMotion(m:RobotHardware,c:ShowClock){
  const nominal=m.leg_nominal_m!,low=m.leg_min_m!,high=m.leg_max_m!;
  let length=nominal,hip=0,lift=0,tilt=0;
  const p=c.phase;
  const ease=(a:number,b:number)=>{
    const t=Math.max(0,Math.min(1,(p-a)/(b-a)));
    return t*t*(3-2*t);
  };
  if(c.action==='轮腿伸缩'){
    length+=(high-nominal)*Math.sin(Math.PI*p)**2;
    lift=length-nominal;
  }else if(c.action==='普通跳'||c.action==='大跳'||c.action==='登阶'){
    const step=c.action==='登阶'?m.step_climb_m!:0;
    const tuck=nominal-low,extend=high-nominal;
    length+=-tuck*ease(.05,.24)+(extend+tuck)*ease(.24,.34)
      -(extend+tuck)*ease(.34,.47)+(extend+tuck)*ease(.53,.66)
      -(extend+tuck)*ease(.66,.77)+tuck*ease(.77,.92);
    const u=Math.max(0,Math.min(1,(p-.34)/.32));
    const arc=4*u*(1-u)*(c.action==='大跳'?extend*1.6:extend*.75);
    lift=(u>0&&u<1?extend:length-nominal)+arc+step*ease(.34,.66);
    hip=step?-.65*(ease(.32,.48)-ease(.5,.69)):0;
  }else if(c.action==='自行翻正'){
    tilt=-Math.PI/2*(ease(.02,.21)-ease(.48,.82));
    length-=(nominal-low)*(ease(.16,.33)-ease(.69,.87));
    hip=-2*Math.PI*ease(.24,.8);
    lift=length-nominal;
  }
  return {length,hip,lift,tilt};
}
