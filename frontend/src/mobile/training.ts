import {Mission} from './missions';
import {rm26} from './routes';
import {robotPlate,sightBlocked,rotateVector} from '../aiming';
import {SEASON_MAPS,type Frame,type Robot,type TeamId,type Metadata} from '../types';
import type {Catalog} from '../player/formation';
import type {Formation} from '../player/transport';

export function trainingSetup(plan:Formation,catalog:Catalog){
  const {season,team,slot,lineup}=plan;
  function seats(side:TeamId){
    return catalog.seasons[season].slots.filter(n=>plan.modes[side][n]!=='off')
      .map(n=>({slot:n,model:(team===side?lineup:plan.opponent_lineup)[n]}));
  }
  function skins(selected:Formation['red_skins']){
    return Object.fromEntries(catalog.skins.filter(s=>selected[s.base_model]===s.id).map(s=>[s.base_model,s]));
  }
  const lineups={red:seats('red'),blue:seats('blue')};
  const map=SEASON_MAPS[season],seed=42,duration=catalog.duration;
  const sentry_modes={red:'automatic',blue:'automatic',[team]:plan.sentry_mode??'automatic'} as const;
  const metadata:Metadata={seed,map,duration,season,lineups,sentry_modes,driver:{season,team,slot,lineup},
    skins:{red:skins(plan.red_skins),blue:skins(plan.blue_skins)},
    teams:{red:{name:'ARTINX',mode:'robot',version:catalog.version},blue:{name:'BRTINX',mode:'robot',version:catalog.version}}};
  return {metadata,init:{op:'init',map,seed,duration,lineups,sentry_modes,skins:metadata.skins}};
}

// Same opposing hangar policy as the desktop command seat (runner._opposing_darts).
export function opposingDarts(f:Frame,team:TeamId){
  const d=f.darts?.[team];
  if(!d?.remaining)return;
  const order={team,slot:8,request_id:'cpu-'+team+'-'+f.tick};
  if(d.phase==='closed'&&d.credits)return {...order,action:{dart_open:'fixed'}};
  if(d.phase==='open'&&!d.flights.length&&f.time>=d.blocked_until&&(f.time>=240||d.remaining>2))
    return {...order,action:{dart_fire:true}};
}

// Low arc for the training bots and touch assist. Same integration interval, drag
// and launch point as the simulator. The referee still decides every hit.
export function trainingAim(frame:Frame,r:Robot,point:number[]){
  const dx=point[0]-r.x,dy=point[1]-r.y,d=Math.max(.01,Math.hypot(dx,dy)),aim=Math.atan2(dy,dx);
  const speed=r.role==='hero'?(r.deployed?16.5:12):
    frame.robot_models?.[r.model_slot??r.slot]?.muzzle_speed_mps??(r.role==='heavy'?15.6:25);
  const reach=r.muzzle_reach_m??.3,h=r.muzzle_height_m??.55;
  const z0=r.z+(r.quaternion?rotateVector(r.quaternion,[0,0,h])[2]:h);
  const carry=(r.vx*dx+r.vy*dy)/d,heavy=r.role==='heavy';
  const drag=.5*1.225*.47*Math.PI*(heavy?.02125:.0084)**2/(heavy?.0445:.0032),dt=1/120;
  function height(angle:number){
    let x=reach*Math.cos(angle),z=z0+reach*Math.sin(angle);
    let vx=speed!*Math.cos(angle)+carry,vz=speed!*Math.sin(angle)+r.vz;
    for(let i=0;i<540&&vx>0&&z>z0-8;i++){
      const a=-drag*Math.hypot(vx,vz),ax=a*vx,az=a*vz-9.81;
      const nx=x+vx*dt+.5*ax*dt*dt,nz=z+vz*dt+.5*az*dt*dt;
      if(nx>=d)return z+(nz-z)*(d-x)/Math.max(1e-8,nx-x);
      x=nx;z=nz;vx+=ax*dt;vz+=az*dt;
    }
    return -Infinity;
  }
  let lo=-Math.PI/12,hi=Math.PI/4;
  for(let i=0;i<13;i++){
    const mid=(lo+hi)/2;
    if(height(mid)<point[2])lo=mid;else hi=mid;
  }
  return {aim,pitch:(lo+hi)/2};
}

// Local training runs in the Android client, with one mission per AI seat.
export function trainingBot(frame:Frame,r:Robot,memory:Map<string,Mission>){
  if(!r.alive||r.red_card){
    if(r.role==='sentry'&&!r.red_card)memory.get(r.id)?.patrol.interrupt();
    else memory.delete(r.id);
    return {};
  }
  if(r.role==='aerial')return {drone_mode:'attack'};
  if(!memory.has(r.id))memory.set(r.id,new Mission());
  const motion=memory.get(r.id)!.decide(frame,r);
  if(r.role==='heavy'&&r.launcher!=='installed'&&r.launcher!=='fitted')return motion;
  // A command is held for two physics frames. Explicitly clear the trigger
  // even without a target, including the first fold and final unfolding tick.
  if(rm26(r)&&('transform' in motion||(r.transform_progress??0)>0)){
    const aim='heading' in motion?motion.heading??r.heading:r.heading;
    const moving=r.role==='sentry'&&frame.time>=(r.posture_ready_at??0);
    return {transform:false,...motion,aim,pitch:0,fire:false,...(moving?{posture:'move',posture_enhanced:false}:{})};
  }
  const eye:[number,number,number]=[r.x,r.y,r.z+(r.muzzle_height_m??.55)];
  const enemies=frame.robots.filter(t=>t.team!==r.team&&t.alive&&t.role!=='aerial');
  const distance=(t:Robot)=>Math.hypot(t.x-r.x,t.y-r.y);
  enemies.sort((a,b)=>distance(a)-distance(b));
  const visible=enemies.find(t=>distance(t)<12&&!sightBlocked(frame.court,eye,robotPlate(t,eye).point));
  const target=visible??enemies[0];
  if(!target)return motion;
  const {aim,pitch}=trainingAim(frame,r,robotPlate(target,eye).point);
  return {...motion,aim,pitch,
    fire:!!visible&&r.heat<r.max_heat*.85&&!r.overheated&&!('transform' in motion)&&!('jump' in motion),
    ...(r.ammo===0&&frame.tick%40===0?{buy_ammo:{remote:frame.tick>0}}:{})};
}
