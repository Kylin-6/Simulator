// Compile the sampled player rig to one-axis joints. Only motor coordinates
// vary during simulation. Link frames and the second pins of closed chains
// are fixed in the two rigid bodies' local coordinates.
import assert from 'node:assert/strict';
import {Vector3 as V,Quaternion as Q} from 'three';
const X=new V(1,0,0);
const pose=a=>({v:new V(...a),q:new Q(...a.slice(3)).normalize()});
const pack=({v,q})=>[...v,...q];
const mul=(a,b)=>({v:b.v.clone().applyQuaternion(a.q).add(a.v),q:a.q.clone().multiply(b.q)});
function rel(a,b){
 const q=a.q.clone().invert();
 return {v:b.v.clone().sub(a.v).applyQuaternion(q),q:q.multiply(b.q)};
}
const vector=q=>new V(q.x,q.y,q.z);
const longest=vs=>vs.reduce((a,b)=>a.lengthSq()>b.lengthSq()?a:b,new V());
const moved=(r,f)=>r.v.distanceTo(f.v)>2e-7||r.q.angleTo(f.q)>1e-6;
const varying=(base,ds)=>ds.filter(d=>d.frames.some(f=>moved(pose(base),pose(f))));
function fit(r){
 const base=pose(r.rest),ds=r.drives.flatMap(d=>d.frames.map(f=>rel(base,pose(f))));
 const turn=longest(ds.map(d=>vector(d.q)));
 const linear=turn.length()<1e-6;
 const axis=(linear?longest(ds.map(d=>d.v)):turn).clone().normalize();
 if(!axis.lengthSq())axis.copy(X);
 const pin=new V();
 if(!linear){
   // Recover the fixed centre in the plane normal to the hinge, d=(I-R)p.
   const d=ds.find(d=>vector(d.q).equals(turn)),t=d.v.clone().addScaledVector(axis,-axis.dot(d.v));
   pin.copy(t).addScaledVector(axis.clone().cross(t),d.q.w/turn.length()).multiplyScalar(.5);
 }
 const error=Math.max(0,...ds.map(d=>linear?d.v.clone().cross(axis).length():
   pin.clone().applyQuaternion(d.q).add(d.v).distanceTo(pin)));
 const twist=Math.max(0,...ds.map(d=>vector(d.q).cross(axis).length()));
 const b={v:pin,q:new Q().setFromUnitVectors(X,axis)};
 return {linear,error,twist,a:pack(mul(base,b)),b:pack(b)};
}
function topology(id,parent,close,rows){
 if(id===305||id===2735)for(const side of ['LegR','LegL']){
   const s=side+'_Thigh_',h=side+'_Shank';
   parent(s+'Parallel',s+'Rocker'); close(s+'Parallel',h);
   parent(s+'Tie',s+'Crank'); close(s+'Tie',s+'Rocker');
   parent(s+'Piston',h); close(s+'Piston',s+'Strut',true);
 }
 if(id===305||id===2771)close('BalanceCrank','BalanceCoupler');
 if(id===2711){
   for(let k=0;k<2;k++){
     parent('HCShank'+k,'HCThigh'+k);close('HCDrive'+k,'HCShank'+k);
     parent('HCTube'+k,'HCDrive'+k);close('HCTube'+k,'HCRod'+k,true);
     parent('HCWheel'+(k+2),'HCRail'+k);
   }
   close('HCCameraDeck','HCCameraFollower');close('UW01Coupler','UW01Follower');
 }
 if(id===2712)for(const side of ['Right','Left'])for(let k=0;k<2;k++)close(side+'Pad'+k,side+'JawLink'+k);
 if(id===2733){
   parent('PitchCrank','FoldArm');parent('PitchCoupler','PitchCrank');close('PitchCoupler','GunPitch_CAD');
   parent('AntennaCarrier','FoldArm');close('AntennaCarrier','AntennaLink');
 }
 if(id===2734)for(let k=0;k<4;k++){
   parent('Fork'+k,'Bar'+k+'Bottom');close('Fork'+k,'Bar'+k+'Top');
 }
 if(id===2734||id===2735)close('PitchCoupler','GunPitch');
 if(id===2736||id===2775){
   parent('TaurusLiftRod','TaurusLiftCrank');close('TaurusLiftRod','ElevationLink');
   if(rows.some(r=>r.label==='UwbCoupler'))close('UwbTray','UwbCoupler');
   else {close('TaurusPitchRod','TaurusPitchCrank');close('PitchTie','LevelCarrier');}
 }
 if(id===2737||id===2738)close('UwbTray','UwbCoupler');
 if(id===2771)for(let k=0;k<2;k++){
   parent('Shank_'+k,'Thigh_'+k); close('Shank_'+k,'DriveLink_'+k);
   parent('Cylinder_'+k,'Thigh_'+k);parent('Piston_'+k,'DriveLink_'+k);close('Piston_'+k,'Cylinder_'+k,true);
   parent('Wheel_'+(k+2),'Slider_'+k);
 }
 if(id===2764)for(let pad=0;pad<4;pad++)for(let side=0;side<2;side++){
   const s='Pad'+pad+'Side'+side;
   for(let end=0;end<2;end++){
     const f=s+'Finger'+end;
     parent(f+'Link',s+'Rod');parent(f+'Pin',f+'Jaw');
     close(f+'Inner',f+'Pin');
   }
 }
 if(id===2774)close('TdtPitchLink','TdtPitchOutput');
}
function connect(rows,id){
 const initial=structuredClone(rows);
 const index=name=>{
   const i=rows.findIndex(r=>r.label===name);
   assert.ok(i>=0,id+' '+name);return i;
 };
 // Evaluate both ends of every pin in the original unmodified graph.
 function relative(child,other){
   const controls=new Map();
   for(let i of [child,other])for(;i>=0;i=initial[i].parent){
     for(const d of initial[i].drives)controls.set(d.key+':'+d.index,d);
   }
   function at(d,j){
     function world(i){
       const r=initial[i],c=d&&r.drives.find(f=>d.key===f.key&&d.index===f.index);
       const a=pose(c?c.frames[j]:r.rest);
       return r.parent<0?a:mul(world(r.parent),a);
     }
     return pack(rel(world(other),world(child)));
   }
   const rest=at(),drives=[...controls.values()].map(d=>({...d,frames:d.samples.map((_,j)=>at(d,j))}));
   return {rest,drives:varying(rest,drives)};
 }
 topology(id,(name,p)=>{
   const child=index(name),parent=index(p);
   Object.assign(rows[child],{parent},relative(child,parent));
 },(name,p,slide=false)=>{
   const child=index(name),other=index(p);
   const {linear,a,b,error,twist}=fit(relative(child,other));
   assert.ok(linear===slide&&error<.00015&&twist<.00001,[id,name,p,linear,error,twist].join(' '));
   (rows[child].loops??=[]).push({other,linear,a,b});
 },rows);
}
// The drawn extending bar changes length about its centre. Its physical
// inner member is rigid and translates by twice the centre displacement.
function fingers(rows){
 for(let pad=0;pad<4;pad++)for(let side=0;side<2;side++){
   const s='Pad'+pad+'Side'+side;
   for(let end=0;end<2;end++){
     const f=s+'Finger'+end;
     const r=rows.find(r=>r.label===f+'Inner');
     for(const d of r.drives)for(const frame of d.frames)frame[0]=2*frame[0]-r.rest[0];
   }
 }
}
// Split compound strokes at the physical guides. Estimate the carriage
// fraction from a 1.5 mm wall around the two sides of the moving section.
function split(rows,r){
 const {v,q}=pose(r.rest);
 const rotated=r.drives.some(d=>d.frames.some(f=>pose(f).q.angleTo(q)>1e-6));
 const axes=[0,1,2].filter(k=>r.drives.some(d=>d.frames.some(f=>Math.abs(f[k]-r.rest[k])>2e-7)));
 if(!rotated)axes.pop();
 assert.ok(axes.length,r.label);
 const span=Math.max(.012,...[0,1,2].map(k=>r.box[k+3]-r.box[k]));
 const share=r.weight*.003/span;
 for(const k of axes){
   const rest=[...v,0,0,0,1];
   const drives=r.drives.map(d=>({...d,frames:d.frames.map(f=>{
     const row=rest.slice();row[k]=f[k];return row;
   })}));
   const h=span*.25;
   rows.push({parent:r.parent,label:r.label+'Guide'+k,rest,upper:r.upper,weight:share,
     area:0,box:[-h,-h,-.0015,h,h,.0015],cells:[],drives:varying(rest,drives)});
   r.weight-=share;r.parent=rows.length-1;
   for(const d of r.drives)for(const f of d.frames)for(let j=0;j<3;j++)f[j]=j===k?0:f[j]-r.rest[j];
   r.rest=[0,0,0,...q];v.set(0,0,0);
 }
 r.drives=varying(r.rest,r.drives);
}
function compile(rows,id){
 if(id===2764)fingers(rows);
 connect(rows,id);
 for(const r of rows.slice()){
   r.weight=Math.max(.003,r.area);
   if(fit(r).error>.00015)split(rows,r);
 }
 const ordered=[],remap=new Map();
 function emit(i){
   if(i<0)return -1;
   if(!remap.has(i)){
     const r=rows[i];r.parent=emit(r.parent);
     remap.set(i,ordered.length);ordered.push(r);
   }
   return remap.get(i);
 }
 rows.forEach((_,i)=>emit(i));
 for(const r of ordered){
   for(const loop of r.loops??=[])loop.other=remap.get(loop.other);
   const {a,b,linear,error,twist}=fit(r);
   assert.ok(error<.00015&&twist<.00001,[id,r.label,error,twist].join(' '));
   r.basis=b;r.linear=linear;
   for(const d of r.drives){
     let last;
     d.values=d.frames.map(frame=>{
       const {v,q}=rel(pose(a),mul(pose(frame),pose(b)));
       if(linear)return v.x;
       const x=2*Math.atan2(q.x,q.w);
       const prev=last??0;
       last=prev+Math.atan2(Math.sin(x-prev),Math.cos(x-prev));
       return last;
     });
   }
 }
 return ordered;
}
export function compileJoints(entry){
 entry.tree=compile(entry.tree,entry.id);
 if(entry.air_tree)entry.air_tree=compile(entry.air_tree,0);
}
