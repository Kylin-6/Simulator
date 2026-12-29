import {Vector3,type PerspectiveCamera} from 'three';
import {CLIP_SECONDS,clipRival,type HighlightClip} from '../highlights';
import type {Frame} from '../types';

const clamp=(v:number,min=0,max=1)=>Math.min(max,Math.max(min,v));
const ease=(u:number)=>u*u*(3-2*u);
const world=(frame:Frame,p:{x:number;y:number;z?:number},height=0)=>
  new Vector3(p.x-frame.court.width/2,(p.z??0)+height,p.y-frame.court.height/2);

function subjects(frame:Frame,clip:HighlightClip){
  const owner=frame.robots.find(r=>r.id===clip.star);
  const drone=owner?.drones?.find(d=>d.id===clip.drone);
  const rival=frame.robots.find(r=>r.id===clipRival(clip));
  const from=drone?world(frame,drone):owner?world(frame,owner,.36):null;
  const site=clip.rivalTeam&&(clip.subject==='base'?frame.bases[clip.rivalTeam]:
    clip.subject==='outpost'?frame.outposts?.[clip.rivalTeam]:null);
  const assembly=clip.subject==='assembly'&&clip.team&&frame.court.assembly_frames?.[clip.team];
  const to=site?world(frame,site,.85):
    clip.subject==='rune'&&frame.court.rune?world(frame,frame.court.rune):
    assembly?world(frame,{x:assembly.origin[0],y:assembly.origin[1],z:assembly.z0_m},.65):
    rival?world(frame,rival,.36):null;
  return {from,to};
}

// The replay is already in memory. Smooth on both sides of a sample so the
// camera follows a moving pair without lagging behind or following turret spin.
function smooth(points:Vector3[]){
  return points.map((_,i)=>{
    const p=new Vector3();let sum=0;
    for(let j=Math.max(0,i-6);j<=Math.min(points.length-1,i+6);j++){
      const weight=7-Math.abs(j-i);
      p.addScaledVector(points[j],weight);sum+=weight;
    }
    return p.divideScalar(sum);
  });
}

export function planReel(clip:HighlightClip,frames:Frame[],reduced:boolean){
  // Event times include substeps. The first snapshot at or after contact
  // carries the hit and the post-impact state, even across a half-tick tie.
  let hit=0;
  while(hit<frames.length-1&&frames[hit].time+1e-6<clip.time)hit++;
  const points=frames.map(frame=>subjects(frame,clip)),{from,to}=points[hit];
  const centre=new Vector3(0,.4,0);
  const wide=smooth(points.map(p=>p.from&&p.to?p.from.clone().lerp(p.to,.5):p.to??p.from??centre));
  const detail=smooth(points.map(p=>p.to??p.from??centre));
  const axis=from&&to?to.clone().sub(from):null;
  // Pick a side of the line of action once. Both shots stay on that side.
  const azimuth=axis&&Math.hypot(axis.x,axis.z)>.5?Math.atan2(-axis.z,axis.x):
    Math.atan2(detail[hit].x,detail[hit].z);
  const facing=clip.subject==='assembly'||clip.subject==='rune'?
    (clip.team==='red'?-Math.PI*.75:Math.PI*.25):
    azimuth+(Math.cos(azimuth)<0?Math.PI:0);
  const span=points.reduce((d,p)=>p.from&&p.to?Math.max(d,p.from.distanceTo(p.to)):d,0);
  const pre=frames[hit].time-frames[0].time,post=frames[frames.length-1].time-frames[hit].time;
  // Short windows bias the peak towards the available end of the footage.
  const impact=clamp(2.85+.8*(Math.min(1.5,pre)-Math.min(1.5,post)),1,4.1);
  return {kind:'reel' as const,frames,wide,detail,span,facing,impact,hit,reduced,
    cut:Math.max(.65,impact-.94),elapsed:0,cursor:0,close:!!from||!!to,structure:!!clip.subject};
}
export type ReelShot=ReturnType<typeof planReel>;
export type PostShot=ReelShot|{kind:'finish';start:number;reduced:boolean};

// A continuous speed ramp into contact, then back out. Actual replay times
// also cover sparse snapshots and an event on the first or last tick.
export function advanceReel(shot:ReelShot,elapsed:number){
  const {frames,hit,impact}=shot;
  const before=elapsed<impact,edge=before?0:frames.length-1;
  const u=clamp(Math.abs(elapsed-impact)/(before?impact:CLIP_SECONDS-impact));
  const source=frames[hit].time+(frames[edge].time-frames[hit].time)*(.28*u+.72*u*u);
  let i=Math.floor(shot.cursor);
  while(i>0&&frames[i].time>source)i--;
  while(i<frames.length-1&&frames[i+1].time<=source)i++;
  const alpha=i===frames.length-1?0:clamp((source-frames[i].time)/(frames[i+1].time-frames[i].time));
  shot.elapsed=elapsed;shot.cursor=i+alpha;
  return {index:i,alpha,source};
}

export function postCamera(shot:PostShot,age:number,cam:PerspectiveCamera,look:Vector3){
  let angle:number,distance:number,pitch:number;
  const aspect=Math.max(.45,cam.aspect);
  if(shot.kind==='finish'){
    const t=shot.reduced?0:1-Math.exp(-age*.55);
    angle=-.18+t*.26;pitch=.54+.13*t;
    distance=Math.max(24+4*t,43/aspect);
    look.set(0,.45,-.7);
  }else{
    const {elapsed,cut,wide,detail,span,structure,reduced}=shot;
    const close=!reduced&&shot.close&&elapsed>=cut;
    const path=close?detail:wide;
    const t=reduced?.5:close?(elapsed-cut)/(CLIP_SECONDS-cut):elapsed/cut;
    const i=Math.floor(shot.cursor);
    look.copy(path[i]).lerp(path[Math.min(path.length-1,i+1)],shot.cursor-i);
    if(!shot.close){
      angle=.16;pitch=.68;distance=Math.max(26,43/aspect);
    }else if(close){
      // Cut on the approach. Keep travelling when a terminal hit freezes the final frame.
      angle=shot.facing+.53-.53*t;
      pitch=(structure?.56:.63)-.22*t;
      distance=(structure?5.25:4.6)*(1-.26*ease(t))*Math.max(1,1.25/aspect);
    }else{
      angle=shot.facing-.18+.14*t;
      pitch=.84-.08*t;
      distance=Math.max(structure?7.8:7.2,(span+3.1)*1.85/aspect,(span+2)*.94)*(1.13-.13*t);
    }
  }
  cam.position.setFromSphericalCoords(distance,Math.PI/2-pitch,angle).add(look);
  cam.up.set(0,1,0);cam.lookAt(look);
}
