import type {Frame,Robot,TeamId} from '../types';
import {unitsOnBoard} from '../types';
import {Patrol} from './patrol';
import {Defense} from './defense';
import {Navigator,course,dist,xy,local,zone,other,tunnelFit,rm26,type Point} from './routes';

type Station={team:TeamId;kind:'resource';units:number;pick_point:number[];pick_dir:number[]}
  |{team:TeamId;kind:'workbench';dock_point:Point};
type PlayerField={field_geometry:{fixtures:Station[]}};
const home:Point[]=[[10.8,6.25],[10.8,9.35]];
const away:Point[]=[[17.2,5.65],[17.2,8.75]];
const support:Point[]=[[15.35,10.1],[13.85,4.8],[16.1,4.65]];
const siege:Point[]=[[19.85,5.45],[20.05,9.4],[22.25,6.1]];
const stay:Point=[0,0];

function pointInfantry(f:Frame,friends:Robot[]){
  const infantry=friends.filter(m=>m.role==='infantry').map(robot=>({robot,fit:tunnelFit(f,robot)}));
  // Existing lineups keep their original slot order. When a new folding
  // chassis joins, choose the quicker fold, then the larger roof clearance.
  const compareFit=infantry.some(({robot})=>rm26(robot));
  infantry.sort((a,b)=>Number(!!b.fit)-Number(!!a.fit)||
    (compareFit&&a.fit&&b.fit?a.fit.seconds-b.fit.seconds||b.fit.clearance-a.fit.clearance:0)||
    a.robot.slot-b.robot.slot);
  return infantry[0]?.robot;
}

// State belongs to one seat in one match. Keep the approach stable through
// fire, short contests and folds. Dwell starts on arrival, never on dispatch.
export class Mission{
  nav=new Navigator();
  defense=new Defense();
  healing=false;
  servicing=false;
  refillSince?:number;
  readonly patrol=new Patrol();
  job='';
  goal?:Point;
  private since=0;
  private arrived?:number;
  private index=0;
  private grabbing=false;
  private load=0;
  private rackSince=0;
  private rackRetry=0;
  private parking?:Point;
  private retry=0;
  private progress='';
  private lastProgress=0;
  private retreat=0;

  decide(f:Frame,r:Robot,resupply=false){
    const a=f.court,team=r.team,enemy=other(team),now=f.time;
    this.servicing=false;
    if(r.role==='sentry'&&r.commander_marker){
      const action=this.patrol.drive(f,r);
      if(action){
        if(this.job!=='patrol'){this.job='patrol';this.nav=new Navigator();this.goal=undefined;}
        return action;
      }
    }
    if(r.role==='heavy'&&!r.weak){
      const action=this.transport(f,r);
      if(action){this.servicing=true;return action;}
    }
    const friends=f.robots.filter(m=>m.team===team&&m.alive&&!m.weak&&m.role!=='aerial');
    const lead=pointInfantry(f,friends);
    const guard=r.role==='sentry',defend=f.positions![team+'_outpost'],attack=f.positions![enemy+'_outpost'];
    const captured=attack.controller===team;
    const covered=friends.some(m=>m.id!==r.id&&defend.zones.some(id=>m.last_raw_zones?.includes(id)));
    const contest=defend.controller!==team||defend.control!=='full'||defend.active.includes(enemy);
    const base=f.positions![team+'_base'];
    const tunnel=tunnelFit(f,r);
    const choose=(job:string,points:Point[])=>{
      if(this.nav.crossing&&this.goal)return this.goal;
      if(job!==this.job||!this.goal){
        this.job=job;this.index=0;this.since=now;this.arrived=undefined;
        // A useful flank can be on this side of the next tunnel. Count the
        // route to each objective, including both transitions for every roof.
        if(rm26(r)&&tunnel&&(job==='flank'||job==='relieve')){
          const graph=course(f,r),start=xy(r),speed=r.speed_reference_mps!;
          let best=Infinity;
          points.forEach((p,i)=>{
            const path=graph.plan(r,local(a,team,p),f.robots);
            if(!path.length)return;
            const time=path.reduce((sum,leg,k)=>{
              const from=k?path[k-1].to:start;
              return sum+graph.cost(from,leg.to)/speed+(leg.link==='tunnel'?2*tunnel.seconds:0);
            },0);
            if(time<best){best=time;this.index=i;}
          });
        }
      }else{
        if(dist(xy(r),this.goal)<.4)this.arrived??=now;
        if(points.length>1&&(now-(this.arrived??now)>4.8||now-this.since>19)){
          this.index=(this.index+1)%points.length;this.since=now;this.arrived=undefined;
        }
      }
      return this.goal=local(a,team,points[this.index]);
    };
    let goal:Point;
    if(r.weak||resupply)goal=choose('recover',guard?[[2.1,12.48]]:[[1.65,13.45]]);
    else if((guard||r!==lead)&&(base.controller!==team||base.active.includes(enemy)))goal=choose('base',[[6.571,7.5],[4.15,6],[4.15,9]]);
    else if(guard&&rm26(r)&&tunnel&&!contest&&covered&&attack.active.includes(team))
      goal=captured&&f.bases[enemy].armor_open?choose('siege',siege):choose('support',support);
    else if(guard)goal=choose('defend',home);
    // A sentry may move in and out of the zone while it is contested.
    // Finish an assigned relief before leaving for the far side again.
    else if(contest&&r!==lead&&(!covered||rm26(r)&&this.job==='relieve'))goal=choose('relieve',home);
    else if(captured&&f.bases[enemy].armor_open&&r!==lead)goal=choose('siege',siege);
    else if(r===lead)goal=choose(captured?'hold':'capture',away);
    else if(tunnel){
      const deck=a.terrain.find(t=>t.id===enemy+'_trapezoid')!;
      goal=choose('flank',[local(a,team,[deck.x+deck.w/2,deck.y+deck.h/2]),...support]);
    }else goal=choose('support',support);
    // The heavy crosses the 4-seat's spawn lane on its way to the resource rack.
    if(r.role==='infantry'&&(now<1.2||r.slot===4&&now<3&&friends.some(m=>m.role==='heavy'&&
      dist(xy(r),xy(m))<1.6&&local(a,team,xy(m))[1]<9.55)))return {move:stay};
    return this.nav.drive(f,r,goal);
  }

  private transport(f:Frame,r:Robot){
    const a=f.court,team=r.team,now=f.time,core=f.assemblies[team],economy=f.teams[team];
    const done=economy.completed_difficulties??[];
    const fixtures=(a as typeof a&PlayerField).field_geometry.fixtures;
    const rack=fixtures.find(s=>s.team===team&&s.kind==='resource');
    const bench=fixtures.find(s=>s.team===team&&s.kind==='workbench');
    if(rack?.kind!=='resource'||bench?.kind!=='workbench')return;
    const active=['unloading','moving','inserting'].includes(core.stage);
    const level=active?core.difficulty:[1,2,3].find(i=>!done.includes(i));
    const travel=(goal:Point,tolerance:number)=>this.nav.drive(f,r,goal,tolerance);
    const stop={move:stay,brake:true};
    if(!active){
      if(r.launcher==='installing'||r.launcher==='unlocked'){
        this.job='install';this.goal=bench.dock_point;
        if(dist(xy(r),this.goal)<=.25)return {...stop,install_launcher:true};
        return travel(this.goal,.2);
      }
      if(!level||r.launcher==='installed'||r.launcher==='fitted')return;
      const [x,y]=rack.pick_point,[u,v]=rack.pick_dir,reach=r.arm_count===2?.48:.60;
      const stock=(economy as typeof economy&{energy_units_left:number}).energy_units_left;
      const cargo=unitsOnBoard(r);
      if(!stock&&!cargo)return;
      if(now<this.rackRetry&&!cargo)return;
      // The six dispenser bores have different heights and lateral offsets.
      // After the first load, use the remaining seats (same centres as pilot.tsx).
      // Freeze the stop until the grip has cleared the rack.
      const seats=economy.resource_units?.filter(s=>s.available)??[];
      if(!this.grabbing){
        const centre=(i:number)=>seats.reduce((sum,s)=>sum+s.bore[i]+.075*s.axis[i],0)/seats.length;
        this.parking=r.arm_count===1&&seats.length>0&&seats.length<rack.units-1
          ?[centre(0)-u*reach,centre(1)-v*reach]:[x-u*reach,y-v*reach];
      }
      const pickup=this.parking!,gap=dist(xy(r),pickup);
      if(!cargo||cargo<2&&level!==3&&stock>0&&gap<1&&now>=this.rackRetry||r.unit_pickup&&r.unit_pickup.stage!=='carrying'){
        if(this.job!=='pickup'||gap>1||cargo>this.load)this.rackSince=now;
        if(now-this.rackSince>22&&!r.unit_pickup){
          this.rackRetry=now+15;this.grabbing=false;
          if(!cargo)return;
        }else{
          this.job='pickup';this.goal=pickup;
          const heading=Math.atan2(v,u);
          if(this.grabbing&&!r.unit_pickup&&cargo<=this.load)this.retry=now+.8;
          this.grabbing=!!r.unit_pickup;this.load=cargo;
          if(now<this.retry)return {...travel([pickup[0]-.4*u,pickup[1]-.4*v],.1),heading};
          const onLane=Math.abs((r.x-pickup[0])*v-(r.y-pickup[1])*u)<=.05;
          const motion=gap<=.12&&onLane?stop:travel(pickup,.03);
          if(this.nav.crossing)return motion;
          return {...motion,heading,pick_unit:!!r.unit_pickup||gap<=.3&&onLane};
        }
      }
    }
    this.grabbing=false;
    this.job='assembly';
    const [x,y]=zone(a,team+'_assembly'),{x_axis:[fx,fy],y_axis:[sx,sy]}=a.assembly_frames![team];
    let work:Point=[x-.05*fx-.08*sx,y-.05*fy-.08*sy],heading=Math.atan2(-sy,-sx);
    if(r.model_slot===2712){
      const {origin,initial_pose}=a.assembly_frames![team],front=dist(origin as Point,[x,y]);
      work=[origin[0]+front*fx+initial_pose[1]*sx,origin[1]+front*fy+initial_pose[1]*sy];
      heading=Math.atan2(-fy,-fx)+Math.PI/4;
      if(level===3&&core.stage==='inserting'){
        // Follow the pin through the flip and rotation, as in 2712 grip_xy.
        const rad=(a:number)=>a*Math.PI/180;
        const [px,py,,theta,phi,alpha]=core.current_pose;
        const yaw=Math.atan2(fy,fx)+rad(theta),p=rad(core.flipped??0),q=rad(core.rotation);
        const tx=.169-core.inserted+.075,ty=-.208+(core.lifted??0),lever=Math.sin(p)*tx+Math.cos(p)*ty-.015;
        const out=Math.cos(p)*tx-Math.sin(p)*ty-.169,up=.015+Math.cos(q)*lever+.208,side=Math.sin(q)*lever;
        const lateral=Math.sin(rad(alpha))*up+Math.cos(rad(alpha))*side;
        const vertical=Math.cos(rad(alpha))*up-Math.sin(rad(alpha))*side;
        const horizontal=Math.sin(rad(phi))*out-Math.cos(rad(phi))*vertical;
        const gx=origin[0]+px*fx+py*sx+Math.cos(yaw)*horizontal-Math.sin(yaw)*lateral;
        const gy=origin[1]+px*fy+py*sy+Math.sin(yaw)*horizontal+Math.cos(yaw)*lateral;
        const offset=(gx-origin[0])*sx+(gy-origin[1])*sy;
        const aligned:Point=[origin[0]+front*fx+offset*sx,origin[1]+front*fy+offset*sy];
        const rotating=['rotating','verifying','complete'].includes(core.operation);
        if(rotating)heading=Math.atan2(gy-r.y,gx-r.x)+Math.PI/4;
        const margin=core.requirements.tip_tolerance_m;
        const within=rotating&&dist(xy(r),[gx,gy])<=dist(aligned,[gx,gy])+margin;
        work=!within&&(core.blocked_reason==='arm_out_of_reach'||core.operation==='flipping')&&
          dist(xy(r),aligned)>margin?aligned:xy(r);
      }
    }else if(level===3){
      const [bx,by]=f.robot_models![2711].arm!.base_m;
      work=[x-.03*sx,y-.03*sy];
      heading=Math.atan2(-fy,-fx)-Math.atan2(by,bx);
    }
    if(core.stage==='inserting'){
      const progress=[core.attempt,core.operation,core.operation_progress.toFixed(2),core.rotation.toFixed(1),core.confirm_progress_s.toFixed(2)].join('/');
      if(progress!==this.progress){this.lastProgress=now;this.progress=progress;}
      if(now-this.lastProgress>5){this.retreat=now+.55;this.lastProgress=now;}
      if(now<this.retreat)work=[work[0]+.16*fx,work[1]+.16*fy];
    }else this.progress='';
    const gap=dist(xy(r),work);
    this.goal=work;
    if(gap>.4||this.nav.crossing)return travel(work,.1);
    if(gap>(active&&now>this.retreat+1&&!(r.model_slot===2712&&level===3)?.1:.04)){
      const scale=Math.min(.6/gap,4)/r.speed_reference_mps!;
      return {move:[(work[0]-r.x)*scale,(work[1]-r.y)*scale] as Point,heading};
    }
    if(active)return core.stage==='unloading'||now<this.retreat?{...stop,heading}:{...stop,heading,assembly_insert:true,assembly_lift:true,
      assembly_flip:true,assembly_confirm:true,assembly_rotate:core.cores[0].target_rotation};
    if(now>=(level-1)*60&&core.repeat_cooldown_s<=0)return {...stop,heading,assembly:level};
    return {...stop,heading};
  }
}
