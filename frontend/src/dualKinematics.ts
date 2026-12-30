import * as T from 'three';

export const {PI,hypot,atan2,sin,cos,sqrt}=Math;
export const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const Q=()=>new T.Quaternion(), X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1);
const rad=T.MathUtils.degToRad, {lerp,clamp}=T.MathUtils;
export const sides=[1,-1], axis=[Y,Z,X,Z,X,Z,X];
export const name=(s:number)=>s>0?'Right':'Left';
// Demo proportions from frames 0, 72, 1782. Dimensions in metres, +X forward, +Y up.
// A single folding spine raises both shoulders. The yoke stays level.
export const pivot=V(.117,.373,0),spine=.250,half=.128,upper=.212,fore=.201,tool=.121;
// The level yoke keeps the offset vertical even at full rear fold.
// Preserve upright shoulder height and forward reach at 30 degrees of lean.
export const shoulderRatio=2;
export const shoulderOffset=V(.018,.036,0);
// The palm pivot drives a pin in a longitudinal slot on each finger.
// Keep the existing transverse pad travel and TCP in all clips.
export const jawPivotX=-.050,jawPivotZ=.021,jawLink=.040,jawSlotZ=.014;
export const jawAngle=(gap:number)=>Math.asin((gap+jawSlotZ-jawPivotZ)/jawLink);
// Forward of the waist bearing, behind the LI01. Tip the shoulders
// rearward while the caps pass the chest bracket on the vertical stroke.
export const dock=.087,handle=.104,span=.142,bay=.108,seat=.198;
export const bayFold=rad(22);
export const bayFace=.356,bayCentre=bayFace+.075,bayLift=.12;
// Two identical sprockets. The straight span contains exactly ten pitches.
export const yawCentres=.11,yawTeeth=24,yawPitch=yawCentres/10;
export const yawRadius=yawPitch*yawTeeth/(2*PI),yawLinks=20+yawTeeth;
export function yawPin(index:number,angle:number,out:T.Vector3){
  const half=yawTeeth/2,r=yawRadius;
  let n=((index+angle*yawTeeth/(2*PI))%yawLinks+yawLinks)%yawLinks;
  if(n<10)return out.set(n*yawPitch,0,r);
  n-=10;
  if(n<half)return out.set(yawCentres+r*sin(n*PI/half),0,r*cos(n*PI/half));
  n-=half;
  if(n<10)return out.set(yawCentres-n*yawPitch,0,-r);
  n-=10;
  return out.set(-r*sin(n*PI/half),0,-r*cos(n*PI/half));
}
// Both guide halves meet on the folding axis, with a straight axial land
// on either side. Coordinates are relative to the waist and spine respectively.
export const deckFeed=new T.CatmullRomCurve3([
  V(0,-.12,0),V(0,-.065,0),V(0,-.042,0),V(0,-.013,.013),V(0,0,.044),V(0,0,.06),V(0,0,.067)
]);
export const dualFeedPath=new T.CatmullRomCurve3([
  V(0,0,.067),V(0,0,.074),V(0,.012,.103),V(0,.041,.114),V(0,.095,.114),
  V(0,.121,.103),V(0,.143,.057),V(0,.162,.015),V(0,.192,0),
  V(0,.200,0),V(.017,spine-.018,0),V(.057,spine,0),V(dock,spine,0)
]);
dualFeedPath.arcLengthDivisions=1200;
export const feedStep=.048,feedCapacity=Math.floor((dualFeedPath.getLength()+deckFeed.getLength())/feedStep);
export const pitchTravel=(pitch:number)=>.090*Math.max(0,-sin(pitch));
export function feedPointAt(index:number,shift:number,fold:number,out:T.Vector3,pitch=0){
  const fromSeat=(index+.5+shift)*feedStep;
  const slide=pitchTravel(pitch);
  if(fromSeat<0)return out.set(dock+slide-fromSeat*cos(pitch),spine-fromSeat*sin(pitch),0).applyAxisAngle(axis[1],fold);
  // The chain pays out through the linear carriage before the pivot pocket.
  if(fromSeat<=slide)return out.set(dock+slide-fromSeat,spine,0).applyAxisAngle(axis[1],fold);
  const d=fromSeat-slide-dualFeedPath.getLength();
  if(d>0)return deckFeed.getPointAt(Math.max(0,1-d/deckFeed.getLength()),out);
  return dualFeedPath.getPointAt(-d/dualFeedPath.getLength(),out).applyAxisAngle(axis[1],fold);
}
export const hub=(fold=0)=>pivot.clone().add(V(-spine*sin(fold),spine*cos(fold),0));
export const ease=(t:number,a:number,b:number)=>{const u=clamp((t-a)/(b-a),0,1);return u*u*(3-2*u)};
export const mix=(p:number[],q:number[],u:number)=>p.map((a,i)=>a+atan2(sin(q[i]-a),cos(q[i]-a))*u);

// A shoulder or wrist can have several equivalent Euler triples. Interpolate
// the actual rotations, then factor them back onto the rig's joint axes.
export function blendArm(p:number[],q:number[],u:number){
  if(u<=0)return p;
  if(u>=1)return q;
  const joint=(a:number[],i:number)=>Q().setFromAxisAngle(axis[i],a[i]);
  const group=(a:number[],i:number)=>joint(a,i).multiply(joint(a,i+1)).multiply(joint(a,i+2));
  const blend=(i:number)=>group(p,i).slerp(group(q,i),u);
  const e=new T.Euler().setFromQuaternion(blend(0),'YZX');
  return [e.y,e.z,e.x,lerp(p[3],q[3],u),...wristAngles(blend(4))];
}

const pose=(s:number,yaw:number,elev:number,roll:number,bend:number,twist:number,pitch:number,last:number)=>[-s*yaw,elev,s*roll,bend,s*twist,pitch,s*last].map(rad);
export const openPose=(s:number)=>pose(s,50,-69,32,77,-22,s>0?44:-4,-19);
export const flat=(s:number)=>pose(s,90,0,0,0,0,0,-90);
// Keys correspond to changes of direction in the opening shot. Each arm has its own wrist.
export function deploy(t:number,s:number){
  const keys:[number,number[]][]=[
    [0,pose(s,32,0,-90,46,90,-4,6)],
    [.2,pose(s,41,5,-54,34,48,s>0?24:32,-16)],
    [.4,pose(s,59,7,-15,18,6,s>0?15:12,-27)],
    [.8,pose(s,74,6,2,20,-4,s>0?19:2,-24)],
    [1.2,pose(s,75,-9,10,41,-14,s>0?56:5,-35)],
    [1.6,pose(s,61,-42,25,68,-19,s>0?54:0,-28)],
    [2,openPose(s)],
  ];
  for(let i=1;i<keys.length;i++){
    const [b,q]=keys[i],[a,p]=keys[i-1];
    if(t<=b)return mix(p,q,ease(t,a,b));
  }
  return openPose(s);
}

export type GripGoal={s:number,point:T.Vector3,orientation:T.Quaternion};
const maxLean=PI/6;
const reach=upper+fore-.0001;
// Use the rig's relaxed elbow as the preferred assembly pose. The grip
// solver may open it farther wherever contact requires the full span.
const workingReach=sqrt(upper**2+fore**2+2*upper*fore*cos(relaxed(1)[3]));
// Both shoulders follow the same circular arc. Intersect the two wrist reach
// intervals on that arc, keeping the spine upright whenever it already fits.
export function forwardPitch(goals:GripGoal[],assembly=false){
  const span=assembly?workingReach:reach;
  let lean=0;
  for(const {s,point,orientation} of goals){
    const w=point.clone().sub(V(tool,0,0).applyQuaternion(orientation)).sub(pivot);
    w.sub(shoulderOffset);w.z-=s*half;
    const radius=hypot(w.x,w.y);
    if(radius<1e-9||w.x<=0)continue;
    const c=(w.lengthSq()+spine*spine-span*span)/(2*spine*radius);
    const start=atan2(w.x,w.y)-Math.acos(clamp(c,-1,1));
    lean=Math.max(lean,start);
  }
  return -Math.min(maxLean,lean);
}

// The waist is locked during exchange. The nearest shoulder lies on
// the sagittal arc at the fixed lateral offset of the active arm.
export function reachPitch(goal:GripGoal,fold:number){
  const v=goal.point.clone().sub(pivot).sub(shoulderOffset);v.z-=goal.s*half;
  const radius=hypot(v.x,v.y);
  if(radius<1e-9)return fold;
  // Approach the reach limit on the shoulder arc instead of switching
  // straight to maximum lean the first time the wrist falls short.
  const c=(v.lengthSq()+spine**2-(workingReach+tool)**2)/(2*spine*radius);
  return Math.min(fold,-clamp(atan2(v.x,v.y)-Math.acos(clamp(c,-1,1)),0,maxLean));
}

// Keep the elbows low and the hands either side of the chest handles.
// This is a separate pose from the reach and exchange clips.
export function tucked(s:number){
  const at=hub().add(V(handle+tool,-half/2,s*(half+bay)));
  return solve(s,at,Q().setFromAxisAngle(X,s*PI));
}

// A cylindrical unit permits approach around its long axis. Change wrist
// azimuth only as far as required, preserving the bore and the pad centre.
export function gripOrientation({s,point,orientation}:GripGoal,fold:number,assembly=false,prior?:T.Quaternion,singlePin=false){
  const d=point.clone().sub(hub(fold)).sub(shoulderOffset);d.z-=s*half;
  const local=d.applyQuaternion(orientation.clone().invert());
  // Open the elbow farther on the low single pins, keeping the wrist
  // linkage off the cap even when the chassis pitches on the ramp.
  const preferred=lerp(workingReach,reach,singlePin ? .75 : .5);
  const span=assembly?clamp(local.length()-tool,preferred,reach):reach;
  const needed=(local.lengthSq()+tool**2-span**2)/(2*tool);
  if(singlePin){
    // A single inclined pin can pass through either projected axis.
    // Use the closest feed on the full wrist cone without switching planes.
    const cone=Math.acos(clamp(needed/Math.max(local.length(),1e-9),-1,1));
    // Fade the last part of the cone before it closes. acos alone has
    // unbounded slope at full extension.
    const angle=cone*ease(cone,0,relaxed(s)[3]);
    const direction=local.normalize();
    const arc=Q().setFromUnitVectors(X,direction);
    const total=arc.angleTo(Q());
    return orientation.clone().multiply(Q().slerp(arc,clamp(1-angle/Math.max(1e-9,total),0,1)));
  }
  if(!prior&&local.x>=needed)return orientation;
  const angle=atan2(-local.z,local.x);
  const bound=Math.acos(clamp(needed/Math.max(1e-9,hypot(local.x,local.z)),-1,1));
  // Project the last grip into the reachable arc. Choosing the endpoint
  // closest to zero on every frame flips the wrist when atan2 crosses pi.
  const previous=prior&&X.clone().applyQuaternion(prior).applyQuaternion(orientation.clone().invert());
  const delta=(previous?atan2(-previous.z,previous.x):0)-angle;
  const yaw=angle+clamp(atan2(sin(delta),cos(delta)),-bound,bound);
  const azimuth=orientation.clone().multiply(Q().setFromAxisAngle(Y,yaw));
  const radial=hypot(local.x,local.z);
  if(needed<=radial)return azimuth;
  // Pivot around the line joining the two pads. The bore keeps its original
  // orientation and the mineral stays exactly between the jaw faces.
  const elevation=atan2(local.y,radial);
  const freedom=Math.acos(clamp(needed/local.length(),-1,1));
  return azimuth.multiply(Q().setFromAxisAngle(Z,elevation-Math.sign(elevation)*freedom));
}

// Solve a triangle with a specified elbow plane. Decompose the shoulder in Y-Z-X,
// hinge in Z and spherical wrist in X-Z-X. Jaw travel is separate from the seven axes.
export function solve(s:number,point:T.Vector3,orientation:T.Quaternion,fold=0,limit=false,swivel=0){
  const wrist=point.clone().sub(V(tool,0,0).applyQuaternion(orientation));
  const dir=wrist.sub(hub(fold)).sub(shoulderOffset).sub(V(0,0,s*half));
  // The game can request points outside this video-fitted linkage. Stop short of
  // the singularities without stretching a link or moving the physics target.
  if(dir.lengthSq()<1e-16)dir.x=1e-7;
  const r=limit?clamp(dir.length(),Math.abs(upper-fore)+.0001,upper+fore-.0001):dir.length();
  if(r>upper+fore+1e-8||r<=Math.abs(upper-fore))throw Error('Wrist outside reach '+r);
  dir.normalize();
  const a=(upper**2-fore**2+r*r)/(2*r);
  // Transport the outward, low elbow from the forward pose. Projecting a
  // fixed pole onto the wrist plane reverses it as the wrist passes the pole.
  const pole=V(0,-1,s*.84).normalize();
  if(swivel)pole.applyAxisAngle(X,-s*swivel);
  pole.applyQuaternion(Q().setFromUnitVectors(X,dir));
  const elbow=dir.clone().multiplyScalar(a).addScaledVector(pole,sqrt(Math.max(0,upper**2-a*a)));
  const x=elbow.clone().normalize(),f=dir.multiplyScalar(r).sub(elbow).normalize();
  const z=x.clone().cross(f).normalize(),y=z.clone().cross(x);
  const shoulder=Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  const e=new T.Euler().setFromQuaternion(shoulder,'YZX');
  const bend=Math.acos(clamp(x.dot(f),-1,1));
  const relative=shoulder.multiply(Q().setFromAxisAngle(Z,bend)).invert().multiply(orientation);
  return [e.y,e.z,e.x,bend,...wristAngles(relative)];
}
function wristAngles(relative:T.Quaternion){
  const d=X.clone().applyQuaternion(relative);
  const twist=atan2(d.z,d.y),pitch=atan2(hypot(d.y,d.z),d.x);
  const end=Q().setFromAxisAngle(X,twist).multiply(Q().setFromAxisAngle(Z,pitch)).invert().multiply(relative);
  return [twist,pitch,2*atan2(end.x,end.w)];
}
const inward=(s:number)=>Q().setFromAxisAngle(Y,s*PI/2);
export function relaxed(s:number){return pose(s,58,-63,-19,53,14,-22,-18);}
export function mount(t:number,fold=0){
  const rise=ease(t,1.65,2.55),pull=ease(t,2.55,3.85);
  const origin=hub().add(V(lerp(.236,dock,pull),(.565-pivot.y-spine)*(1-rise),0));
  const grip=ease(t,1.15,1.6),release=ease(t,4.15,4.6);
  const clearance=.052*(1-ease(t,.72,1.15))+.082*ease(t,4.6,5.14);
  const arms=sides.map(s=>{
    const goal=origin.clone().add(V(handle,0,s*(span+clearance)));
    const tilt=Q().setFromAxisAngle(Z,fold);
    goal.sub(hub()).applyQuaternion(tilt).add(hub(fold));
    const q=solve(s,goal,tilt.multiply(inward(s)),fold);
    const idle=fold?deploy(0,s):relaxed(s);
    const move=t<.72?mix(idle,q,ease(t,0,.72)):mix(q,idle,ease(t,5.14,5.95));
    return {q:move,gap:.028-.02*(grip-release)};
  });
  return {arms,origin};
}

export function gripFrame(s:number){
  const lateral=s*cos(PI/6);
  return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(V(0,.5,lateral),X,V(0,lateral,-.5)));
}
