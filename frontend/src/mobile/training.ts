import {Mission} from './missions';
import {ammoPrices,disengageWait,inSupply,respawnClock,reviveCostFor} from '../pilotHud';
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

const {local,remote}=ammoPrices(null,'2027','17mm');
function infantrySupply(f:Frame,r:Robot,mission:Mission){
  if(r.weak||r.pending_ammo?.length||r.ammo>=30){
    mission.refillSince=undefined;
    return {};
  }
  const team=f.teams[r.team],left=local.cap-(team.purchased_17??0);
  if(left<local.batch||team.resources<local.cost){
    mission.refillSince=undefined;
    return {};
  }
  const reserve=(local.cap-2*remote.batch)*Math.max(0,f.remaining-60)/Math.max(1,f.duration-60);
  const partner=f.robots.find(m=>m.team===r.team&&m.role==='infantry'&&m.slot!==r.slot&&!m.red_card
    &&m.ammo<30&&!m.pending_ammo?.length);
  const share=Math.floor(left/(2*local.batch))*local.batch;
  const emergency=Math.ceil((30-r.ammo)/local.batch)*local.batch;
  const available=Math.min(Math.max(left-reserve,emergency),partner?Math.max(left-30,share,local.batch):left);
  if(inSupply(r,f)){
    mission.refillSince=undefined;
    if(partner&&Math.min(available,team.resources)<2*remote.batch
      &&(partner.slot<r.slot)===(f.tick%4===0))return {recover:true};
    const load=f.remaining<30?40:remote.batch;
    const amount=local.batch*Math.min(Math.floor(Math.min(available,load-r.ammo)/local.batch),Math.floor(team.resources/local.cost));
    return {buy_ammo:{amount,remote:false}};
  }
  if(f.remaining<=10||(f.remaining<=30&&r.ammo>8))return {};
  mission.refillSince??=f.time;
  if(f.time-mission.refillSince>=18&&r.ammo<=8&&!disengageWait(f,r)&&available>=remote.batch&&team.resources>=remote.cost+150)
    return {buy_ammo:{amount:remote.batch,remote:true}};
  return {recover:true};
}

// Local training runs in the Android client, with one mission per AI seat.
export function trainingBot(frame:Frame,r:Robot,memory:Map<string,Mission>){
  if(!r.alive||r.red_card){
    if(r.role==='sentry'&&!r.red_card)memory.get(r.id)?.patrol.interrupt();
    else memory.delete(r.id);
    if(r.role==='infantry'&&!r.red_card&&frame.remaining>12&&respawnClock(frame,r).seconds>15){
      const team=frame.teams[r.team];
      if((r.ammo>=10||r.pending_ammo?.length||(team.purchased_17??0)+remote.batch<=local.cap)
        &&(!r.instant_revives||frame.remaining<60)&&team.resources>=reviveCostFor(frame,r)+2*remote.cost)
        return {revive:true};
    }
    return {};
  }
  if(r.role==='aerial')return {drone_mode:'attack'};
  if(!memory.has(r.id))memory.set(r.id,new Mission());
  const infantry=r.role==='infantry';
  const supply=infantry?infantrySupply(frame,r,memory.get(r.id)!):{};
  const collect=r.role==='sentry'&&r.ammo<45&&Math.floor(frame.time/60)>(r.supply_grants_taken??0);
  const motion=memory.get(r.id)!.decide(frame,r,collect||supply.recover);
  const order=supply.buy_ammo?{buy_ammo:supply.buy_ammo}:
    r.role==='heavy'&&r.ammo===0&&frame.tick%40===0?{buy_ammo:{remote:frame.tick>0}}:{};
  if(r.role==='heavy'&&r.launcher!=='installed'&&r.launcher!=='fitted')return motion;
  // A command is held for two physics frames. Explicitly clear the trigger
  // even without a target, including the first fold and final unfolding tick.
  if(rm26(r)&&('transform' in motion||(r.transform_progress??0)>0)){
    const aim='heading' in motion?motion.heading??r.heading:r.heading;
    const moving=r.role==='sentry'&&frame.time>=(r.posture_ready_at??0);
    return {transform:false,...motion,aim,pitch:0,fire:false,...(moving?{posture:'move',posture_enhanced:false}:{})};
  }
  const eye:[number,number,number]=[r.x,r.y,r.z+(r.muzzle_height_m??.55)];
  const enemies=frame.robots.filter(t=>t.team!==r.team&&t.alive&&!t.invulnerable&&t.role!=='aerial');
  const distance=(t:Robot)=>Math.hypot(t.x-r.x,t.y-r.y);
  enemies.sort((a,b)=>distance(a)-distance(b));
  const visible=enemies.find(t=>distance(t)<12&&!sightBlocked(frame.court,eye,robotPlate(t,eye).point));
  const target=visible??enemies[0];
  if(!target)return {...motion,...order};
  const {aim,pitch}=trainingAim(frame,r,robotPlate(target,eye).point);
  let paced=true;
  if(infantry&&frame.remaining>=30){
    const seats=frame.robots.filter(m=>m.team===r.team&&m.role==='infantry'&&!m.red_card).length;
    const rounds=r.ammo+(local.cap-(frame.teams[r.team].purchased_17??0))/seats;
    paced=frame.time-(r.last_shot_time??-1e9)>=Math.max(r.ammo<=15?1.2:0,.65*Math.min(3,frame.remaining/Math.max(1,rounds)));
  }
  return {...motion,...order,aim,pitch,
    ...(r.dual_launcher&&visible&&r.ammo>0?{track_launcher:true}:{}),
    fire:!!visible&&paced&&!r.weak&&r.ammo>0&&r.heat<r.max_heat*.85&&!r.overheated&&!('transform' in motion)&&!('jump' in motion)};
}
