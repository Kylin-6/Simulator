import {Euler,Matrix4,Quaternion,Vector3} from 'three';
import type {GroundPose} from '../groundOptics';
import {tdtAxes} from '../tdt';
import {mountKeys,type MountKey,type Joint,type Plate,type Rig,type buildRig} from './privateRig';

export const mountNames={aim:'自瞄相机',vt03:'VT03 图传',speed:'测速机构'};
const d=Math.PI/180;
// Frozen frames of the published 2774 package, including the axis adapter.
// Older packages predate artinx_camera. Never infer a lens from a substring.
const frames:[string,string,number[],number[]?][]=[
  ['axis_adapter','',[0,0,0],[Math.PI/2,0,0]],['Chassis','axis_adapter',[0,.078,0]],
  ['Turret','Chassis',[0,.056,0]],['TdtSightYaw','Turret',[.0565,.073,-.22]],
  ['TdtSightPitch','TdtSightYaw',[0,0,0]],['VT03','TdtSightPitch',[-.073602,-.0139504,0]],
  ['OpticalCenter','VT03',[.073602,.0139504,0]],['Roll','Turret',[-.04,.052,0]],
  ['MuzzleSpeedModule','GunPitch',[.150,.010,0]],
  ['TrimYaw','Roll',[.176,.076,0]],['GunPitch','TrimYaw',[0,.1,0],[0,0,-10*d]],
];
const stockFrames:Record<number,typeof frames>={
  2774:frames,
  2734:[['axis_adapter','',[0,0,0],[Math.PI/2,0,0]],['Chassis','axis_adapter',[0,.155,0]],
    ['Turret','Chassis',[0,.04033,0]],['GunPitch','Turret',[.00003,.08,0]],['Shroud','GunPitch',[0,0,0]],
    ['MuzzleSpeedModule','Shroud',[.20383,0,0]],['OpticFrame','Shroud',[.13772,.001,.08]],
    ['Sight','GunPitch',[.14008,-.0148,-.056]],['VT03','Sight',[-.0392525,0,0]],['OpticalCenter','VT03',[.073602,.0139504,0]]],
  2733:[['Chassis','',[0,0,0],[Math.PI/2,0,0]],['Turret','Chassis',[0,0,0]],
    ['FoldArm','Turret',[.0002,.20625,0]],['GunPitch','FoldArm',[0,.125,0]],['GunPitch_CAD','GunPitch',[0,0,0]],
    ['MuzzleSpeedModule','GunPitch_CAD',[.219326,0,-.008866534]]],
  2773:[['axis_adapter','',[0,0,0],[Math.PI/2,0,0]],['Turret','axis_adapter',[.0001,.0842,0]],
    ['SmallYaw','Turret',[.030,.061,0]],['FoldArm','SmallYaw',[0,.031,0]],['GunPitch','FoldArm',[0,.113,0]],
    ['OpticalCenter','GunPitch',[.190117,.0072496,.0451285]],['MuzzleSpeedModule','GunPitch',[.21933,-.00005,-.0139]]],
};
for(const slot of [305,2771])stockFrames[slot]=[
  ['Chassis','',[0,0,0],[Math.PI/2,0,0]],['Turret','Chassis',[0,slot===305?0:-.0447128527775,0]],
  ['GunPitch','Turret',[-.003,.4775,-.00017]],['GunPitch_CAD','GunPitch',[0,0,0]],
  ['MuzzleSpeedModule','GunPitch',[.2147,0,0]],
];
const nativeAxes:Record<string,number[]>={Turret:[0,1,0],SmallYaw:[0,1,0],Roll:[1,0,0],TrimYaw:[0,1,0],
  TdtSightYaw:[0,1,0],TdtSightPitch:[0,0,1],GunPitch:[0,0,1],GunPitch_CAD:[0,0,1],FoldArm:[0,0,1]};
export function isNjust(r:Rig){return r.baseModel===2734&&stockRig(r);}
export function isAimControl(r:Rig,j:Joint){
  return (j.name==='Turret'||j.name==='GunPitch')&&j.source==='template'&&isNjust(r);
}
export function isTdt(r:Rig){return r.baseModel===2774&&stockRig(r);}
function stockRig(r:Rig){
  const model=r.baseModel;
  return model!==undefined&&Object.hasOwn(stockFrames,model)&&stockFrames[model].every(([name,parent,xyz,rpy=[0,0,0]])=>{
    const j=r.links.find(l=>l.joint.name===name)?.joint;
    if(!j||r.links[j.parent]?.joint.name!==parent)return false;
    const axis=name==='GunPitch_CAD'&&model!==2733?undefined:nativeAxes[name];
    if(axis?(j.kind==='fixed'||!axis.every((v,k)=>v===j.axis[k])):j.kind!=='fixed')return false;
    return xyz.every((x,k)=>Math.abs(x-j.xyz[k])<1e-10&&Math.abs(rpy[k]-j.rpy[k])<1e-10);
  });
}
export function calibrated(r:Rig,raw=false){
  if((r.baseModel===2734&&!r.mounts)||!stockRig(r)||(!raw&&r.mounts))return r;
  const lens=(name:string,xyz:Plate['xyz']):Plate=>({link:r.links.findIndex(l=>l.joint.name===name),xyz,normal:[1,0,0],up:[0,1,0]});
  const model=r.baseModel;
  const video=()=>model===2733?lens('GunPitch_CAD',[.1495245,.0411004,-.008325]):
    model===305||model===2771?lens('GunPitch_CAD',[.123662,.0475504,0]):lens('OpticalCenter',[0,0,0]);
  // 305, 2771 and A234 use a shared view in groundOptics. Do not claim
  // that the same physical sensor has been measured twice.
  const mounts=r.mounts??{aim:model===2774?lens('GunPitch',[.155,-.029,0]):
    model===2733?lens('GunPitch_CAD',[.1397,.033,-.065]):video(),
    vt03:video(),speed:lens('MuzzleSpeedModule',[0,0,0])};
  const exitOffset=r.mounts?r.exitOffset:model===2774?.009:0;
  // A raw export has no joint controls. Preserve user-authored motion and control maps.
  if(r.motions?.length||r.links.some(l=>l.joint.source!=='zero'||l.joint.bias!==0))return {...r,mounts,exitOffset};
  return {...r,mounts,exitOffset,links:r.links.map(l=>l.joint.kind==='fixed'?l:{...l,joint:{...l.joint,source:'template'}})};
}
const follows=(r:Rig,j:Joint)=>j.source==='template'||(j.source==='zero'&&r.motions?.some(m=>m.body));
export function tdtPreview(r:Rig,elevation:number,major:number,stroke:number){
  const a=tdtAxes(major*d,elevation*d,stroke);
  const angles:Record<string,number>={Turret:a.major,TrimYaw:a.trim,Roll:a.roll,TdtRollInput:2*a.roll,
    GunPitch:a.pitch,TdtPitchDrive:a.pitch,TdtPitchOutput:a.pitch,TdtPitchLink:-a.pitch};
  return r.links.map(({joint:j})=>follows(r,j)&&Object.hasOwn(angles,j.name)?
    angles[j.name]-j.rpy.reduce((s,x,k)=>s+x*j.axis[k],0):j.bias);
}
function rotation(j:Joint){
  return new Quaternion().setFromEuler(new Euler(...j.rpy,'ZYX'));
}
export function localPose(r:Rig,p:Plate,values:number[]){
  const center=new Vector3(...p.xyz),forward=new Vector3(...p.normal),up=new Vector3(...p.up);
  for(let i=p.link;i>=0;){
    const j=r.links[i].joint,q=rotation(j),axis=new Vector3(...j.axis).normalize();
    if(j.kind==='prismatic')center.addScaledVector(axis,values[i]);
    else if(j.kind!=='fixed')q.multiply(new Quaternion().setFromAxisAngle(axis,values[i]));
    center.applyQuaternion(q).add(new Vector3(...j.xyz));forward.applyQuaternion(q);up.applyQuaternion(q);
    i=j.parent;
  }
  const convert=(v:Vector3)=>v.set(v.x,v.z,-v.y);
  convert(center).multiplyScalar(r.scale).y+=r.lift;
  return {center,forward:convert(forward),up:convert(up)};
}

// Preserve the currently measured world point when moving to a different joint.
export function reparent(r:Rig,p:Plate,link:number,values:number[]):Plate{
  const pose=localPose(r,p,values);
  const frame=localPose(r,{link,xyz:[0,0,0],normal:[1,0,0],up:[0,0,1]},values);
  const inv=new Matrix4().makeBasis(frame.forward,frame.up.clone().cross(frame.forward),frame.up).transpose();
  return {link,xyz:pose.center.sub(frame.center).divideScalar(r.scale).applyMatrix4(inv).toArray(),
    normal:pose.forward.transformDirection(inv).toArray(),up:pose.up.transformDirection(inv).toArray()};
}

// Only reproducible motion can move a simulation camera. Never transfer a client
// world position to the host. It reconstructs the link chain from its own state.

function chain(r:Rig,p:Plate,key:MountKey){
  const path=[],stock=stockRig(r);
  for(let i=p.link;i>=0;){
    const j=r.links[i].joint;
    const unsupported=()=>Error(mountNames[key]+' · '+j.name+' 需要固定、偏航、俯仰、变形进度或支持的原机挂点');
    const fixed=j.kind==='fixed',template=!fixed&&follows(r,j);
    if(template&&(!stock||!stockFrames[r.baseModel!].some(([name])=>name===j.name)))throw unsupported();
    if(!fixed&&(r.motions?.some(m=>(m.body||!isAimControl(r,j))&&m.targets.some(t=>t.joint===j.name))||
      (!template&&(j.velocity||!['zero','constant','yaw','pitch','fold'].includes(j.source)))))throw unsupported();
    const source=stock&&r.baseModel===2734&&j.name==='Chassis'?'Chassis':fixed?'fixed':template?j.name:j.source;
    const axis=new Vector3(...j.axis).normalize().toArray();
    path.unshift({xyz:j.xyz,rotation:template?[0,0,0,1]:rotation(j).toArray(),axis,source,
      slide:j.kind==='prismatic',gain:j.gain,bias:j.bias,min:j.kind==='continuous'?-1e5:j.min,max:j.kind==='continuous'?1e5:j.max});
    i=j.parent;
  }
  return {xyz:p.xyz,normal:p.normal,up:p.up,path};
}
export function mountLayout(r:Rig){
  const {aim,vt03,speed}=r.mounts??{};
  if(!aim&&!vt03&&!speed)return;
  return {scale:r.scale,lift:r.lift,exit_offset:r.exitOffset??0,aim:aim?chain(r,aim,'aim'):null,
    vt03:vt03?chain(r,vt03,'vt03'):null,speed:speed?chain(r,speed,'speed'):null};
}
export type MountLayout=ReturnType<typeof mountLayout>;
export function matchesMounts(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<1e-9;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,x])=>Object.hasOwn(b,k)&&matchesMounts(x,(b as Record<string,unknown>)[k]));
}

export function bindPrivateOptics(r:Rig,obj:ReturnType<typeof buildRig>){
  if(!r.mounts)return;
  const right=new Vector3(),up=new Vector3(),basis=new Matrix4();
  const lenses=mountKeys.filter(key=>r.mounts![key]).map(key=>({key,p:r.mounts![key]!}));
  return (pose:GroundPose)=>{
    for(const {key,p} of lenses){
      const node=obj.nodes[p.link];
      node.updateWorldMatrix(true,false);
      if(key==='speed'){
        pose.direction.fromArray(p.normal).transformDirection(node.matrixWorld);
        pose.muzzle.fromArray(p.xyz).applyMatrix4(node.matrixWorld).addScaledVector(pose.direction,r.exitOffset??0);
        pose.reference.copy(pose.muzzle).addScaledVector(pose.direction,10);
        continue;
      }
      const aim=key==='aim',forward=aim?pose.visionForward:pose.forward;
      (aim?pose.vision:pose.position).fromArray(p.xyz).applyMatrix4(node.matrixWorld);
      forward.fromArray(p.normal).transformDirection(node.matrixWorld);
      up.fromArray(p.up).transformDirection(node.matrixWorld);
      if(aim)pose.visionUp.copy(up);
      else pose.rotation.setFromRotationMatrix(basis.makeBasis(forward,up,right.crossVectors(forward,up).normalize())).normalize();
    }
  };
}
