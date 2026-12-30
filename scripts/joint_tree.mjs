// Capture relative transforms, in SI, by exercising the actual player rig.
import {Vector3,Quaternion,Box3,Triangle} from 'three';
import {bindFoldSuspension,bindLauncherRollers,wheelChannels,legRig,poseLegs} from '../frontend/src/robotRig.ts';
import {bindBalanceDrive} from '../frontend/src/balancePitch.ts';
import {bindDogleg} from '../frontend/src/dogleg.ts';
import {bindHeavySuspension,exchangePhase} from '../frontend/src/heavyConcept.ts';
import {axis,name,sides,jawAngle,shoulderRatio} from '../frontend/src/dualKinematics.ts';
import {bindFoldingOmni} from '../frontend/src/foldingOmni.ts';
import assert from 'node:assert/strict';
const v=p=>[p.x,p.z,p.y],q=p=>[-p.x,-p.z,-p.y,p.w];
const range=(a,b,n)=>Array.from({length:n+1},(_,i)=>a+(b-a)*i/n);
export function jointTree(rig,id,d,get){
 const heavy=d.role==='heavy',single=id===2711,dual=id===2712,two=id===305||id===2735;
 const w=Array.from({length:two?2:4},(_,i)=>get((single?'HCWheel':'Wheel_')+i));
 const channels=wheelChannels(rig,w);
 const yaw=!heavy&&get('Turret'),head=get(heavy?'HCLauncher':'GunPitch');
 const linkage=bindBalanceDrive(rig),roller=bindLauncherRollers(rig),dog=bindDogleg(rig);
 const fold=d.transform_allowed?bindFoldingOmni(rig):null;
 const susp=bindFoldSuspension(rig,w),hc=single&&bindHeavySuspension(get,w);
 const leg=id===305&&legRig(rig);
 const parts=[];rig.traverse(o=>parts.push(o));
 const saved=parts.map(o=>[o.position.clone(),o.quaternion.clone(),o.scale.clone()]);
 const rest=d.suspension_rest_m,nom=d.leg_nominal_m;
 const drives=[],probe=(key,index,lo,hi,n)=>drives.push({key,index,samples:range(lo,hi,n)});
 if(fold)probe('Fold',0,0,1,32);
 if(!heavy){probe('Yaw',0,0,.2,1);probe('Pitch',0,-.26,.78,8);}
 if([2773,2774,2775].includes(id)||(id===2736&&rig.getObjectByName('SmallYaw')))probe('Trim',0,0,.1,1);
 if(dual){probe('Spine',0,0,1,8);probe('Yaw',0,0,.2,1);probe('Pitch',0,0,.2,1);probe('Rear',0,0,.05,1);}
 if(heavy){
   for(let a=0;a<d.arm_count;a++)for(let i=0;i<(dual?8:7);i++)probe('Arm',8*a+i,0,i===(dual?7:6)?1:.15,1);
   probe('Install',0,0,1,40);
 }
 probe('Spin',0,0,.25,1);
 probe('Feed',0,0,.2,1);
 if(two)probe('Hip',0,0,.2,1);
 for(let k=0;k<w.length;k++){
   probe('Wheel',k,0,.2,1);
   if(dual)probe('Steer',k,0,.2,1);
   if(two)probe('Leg',k,d.leg_min_m,d.leg_max_m,16);
   else probe('Travel',k,-d.suspension_travel_m,d.suspension_travel_m,6);
 }
 function pose(key='',index=0,value=0){
   parts.forEach((o,i)=>{const [p,r,s]=saved[i];o.position.copy(p);o.quaternion.copy(r);o.scale.copy(s)});
   const at=(k,i=0,f=0)=>key===k&&i===index?value:f;
   const tr=k=>at('Travel',k),lengths=[at('Leg',0,nom),at('Leg',1,nom)];
   if(yaw){yaw.rotation.y=-at('Yaw');head.rotation.z=at('Pitch');linkage(at('Pitch'));}
   fold?.(at('Fold'),two?lengths:undefined,at('Hip'),-at('Trim'));
   if(leg)poseLegs(leg,lengths,w,at('Hip'));
   susp?.(rest,k=>rest-tr(k));dog?.live(rest,k=>rest-tr(k));
   if(single)for(let i=0;i<2;i++)hc(i,tr(i),tr(i+2));
   for(const [i,node] of w.entries()){
     const k=single?i:channels[i].channel;
     if(!susp&&!dog&&!two&&!single&&!dual)node.position.y+=tr(k);
     if(dual){
       get('SteerModule_'+i).rotation.y=-at('Steer',k);
       if(i<2){get('CornerSlide_'+i).position.y=tr(k);get('Runner_'+i).position.y=tr(k)*.5;}
       else node.position.y+=tr(k);
     }
     node.rotation.z+=(single?-1:channels[i].forward)*at('Wheel',k);
   }
   roller(at('Spin'));
   const disk=rig.getObjectByName('OmniFeedRotor');if(disk)disk.rotation.y=at('Feed');
   if(single){
     for(const [i,n,a,f] of [[0,'HCYaw','y',1],[0,'HCYawDrive','y',1],[1,'HCRootPitch','z',1],[2,'HCEndPitch','z',1],[2,'HCPinion','z',-30/17],[3,'HCInputRoll','x',1],[4,'HCWristPitch','z',1],[5,'HCWristRoll','x',1],[5,'HCPulley','x',-2]])get(n).rotation[a]=at('Arm',i)*f;
     const follower=rig.getObjectByName('UW01Follower'),coupler=rig.getObjectByName('UW01Coupler');
     if(follower&&coupler){follower.rotation.z=at('Arm',1);coupler.rotation.z=-at('Arm',1);}
     const phase=exchangePhase(at('Install')),tilt=-phase.across*Math.atan2(4,3);
     get('HCCameraServo').rotation.z=get('HCCameraFollower').rotation.z=tilt;
     get('HCCameraDeck').rotation.z=-tilt;
     for(const i of [0,1])get('HCJaw'+i).position.y=(i?1:-1)*(.002+.058*at('Arm',6));
     get('HCFeedDisk').rotation.y+=at('Feed');
     for(const i of [0,1,2]){
       const a=i*2*Math.PI/3-Math.PI/2,r=.046+.010*(phase.release-phase.secure);
       const lock=get('HCLock'+i);lock.rotation.x=-a;lock.position.set(0,Math.sin(a)*r,Math.cos(a)*r);
     }
     for(const i of [0,1,2])get('HCSpin'+i).rotation.z+=at('Spin');
   }
   if(dual){
     get('RearSlide').position.x-=at('Rear');
     get('Waist').rotation.y=-at('Yaw');get('DualYawInput').rotation.y=-at('Yaw');
     const f=at('Spine')*80*Math.PI/180;
     get('SpinePitch').rotation.z=f;get('ShoulderLevel').rotation.z=-f;
     for(const n of ['ChestModule','DualPitchInput','DualPitchSeat'])get(n).rotation.z=at('Pitch');
     get('DualPitchLink').rotation.z=-at('Pitch');
     get('DualLowerFeed').rotation.y+=at('Feed');
     for(const s of sides){
       const n=name(s),offset=s<0?0:8,arm=k=>at('Arm',offset+k);
       axis.forEach((a,k)=>get(n+'J'+(k+1)).quaternion.setFromAxisAngle(a,arm(k)));
       get(n+'WristPinion').rotation.z=-arm(5);get(n+'ShoulderPinion').rotation.y=-arm(0)*shoulderRatio;
       const gap=.030+.017*arm(7);
       for(const j of [0,1]){
         get(n+'Pad'+j).position.z=(j?-1:1)*gap;
         get(n+'JawLink'+j).rotation.y=(j?1:-1)*jawAngle(gap);
       }
     }
   }
   rig.updateMatrixWorld(true);
 }
 pose();
 const top=heavy?get(single?'HCLauncher':'ChestModule'):yaw;
 const rows=capture({rig,parts,drives,pose,head,yaw,top,two,dog,single,w,id,get});
 if(dual){
   // The rear carriage is an empty transform above both guides in the scene.
   const slide=rows.find(r=>r.label==='RearSlide');
   const guide=rows.find(r=>r.label==='SteerModule_0');
   const [x,y,z]=guide.rest,span=Math.abs(y);
   slide.box=[x-.012,-span,z-.012,x+.012,span,z+.012];
   slide.area=2*span*.024*4;
 }
 if(id===2736||id===2775)assert.equal(rows.filter(r=>r.drives.some(d=>d.key==='Spin')).length,2);
 if(!rows.some(r=>r.drives.some(d=>d.key==='Feed'))){
   const parent=rows.findIndex(r=>r.label==='Turret');
   assert.ok(parent>=0);
   const housing=rig.getObjectByName('TaurusFeeder');
   if(housing){
     const pos=housing.getWorldPosition(new Vector3()).sub(rig.getWorldPosition(new Vector3()));
     add(rows,'Indexer',0,v(pos),[.036,.036,.009],'Feed',0,1,[0,0,0],1);
   }else add(rows,'Indexer',parent,[0,0,0],[.036,.036,.009],'Feed',0,1,[0,0,0],1);
 }
 return rows;
}
function capture({rig,parts,drives,pose,head,yaw,top,two,dog,single,w,id,get}){
 const local=o=>[...v(o.position),...q(o.quaternion)];
 const initial=parts.map(local),changed=new Map();
 for(const drive of drives){
   for(const x of drive.samples){
     pose(drive.key,drive.index,x);
     parts.forEach((o,i)=>{
       if(local(o).some((v,j)=>Math.abs(v-initial[i][j])>1e-7)){
         if(!changed.has(o))changed.set(o,new Set());
         changed.get(o).add(drive);
       }
     });
   }
 }
 pose();
 const nodes=[rig,...parts.filter(o=>o!==rig&&(changed.has(o)||o===head||o===yaw))];
 // Scene graphs store several parallel mechanisms as siblings.
 const mounts=new Map();
 if(two)for(const i of [0,1])mounts.set(w[i],get(i?'LegL_Shank':'LegR_Shank'));
 if(dog||single)for(const i of [0,1])mounts.set(w[i],get((single?'HCShank':'Shank_')+i));
 // The measured TCR assembly carries the fixed axle datum and damper
 // solid on the swing. The wheel turns at that datum.
 if(id===2738)for(let i=0;i<4;i++){
   const swing=get('Swing'+i);
   assert.equal(get('Ankle'+i).parent,swing);
   assert.equal(get('DamperBody'+i).parent,swing);
   assert.equal(get('DamperRod'+i).parent,get('DamperBody'+i));
   mounts.set(w[i],swing);
 }
 if(single){mounts.set(get('HCInputRoll'),get('HCEndPitch'));mounts.set(head,get('HCEndPitch'));}
 for(const [child,mount] of mounts){
   assert.ok(nodes.includes(mount));
   if(nodes.indexOf(mount)>nodes.indexOf(child)){nodes.splice(nodes.indexOf(child),1);nodes.push(child);}
 }
 const parent=nodes.map((o,i)=>{if(!i)return -1;let a=mounts.get(o)??o.parent;while(!nodes.includes(a))a=a.parent;return nodes.indexOf(a)});
 function relative(i){
   if(!i)return [0,0,0,0,0,0,1];
   const o=nodes[i],a=nodes[parent[i]],r=a.getWorldQuaternion(new Quaternion()).invert();
   const p=o.getWorldPosition(new Vector3()).sub(a.getWorldPosition(new Vector3())).applyQuaternion(r);
   return [...v(p),...q(r.multiply(o.getWorldQuaternion(new Quaternion())))];
 }
 const rows=nodes.map((o,i)=>({label:o.name||'Part'+parts.indexOf(o),parent:parent[i],rest:relative(i),drives:[],area:0,box:[],upper:false}));
 for(const drive of drives){
   const affected=nodes.map((o,i)=>changed.get(o)?.has(drive)?i:-1).filter(i=>i>=0);
   const clips=affected.map(()=>({...drive,frames:[]}));
   for(const x of drive.samples){
     pose(drive.key,drive.index,x);
     affected.forEach((i,k)=>clips[k].frames.push(relative(i)));
   }
   affected.forEach((i,k)=>{
     if(mounts.has(nodes[i]) && drive.key!=='Wheel' && nodes[i].name!=='HCInputRoll')return;
     rows[i].drives.push(clips[k]);
   });
 }
 pose();
 const triangle=new Triangle();
 nodes.forEach((o,i)=>{
   const boxes=new Map();
   const row=rows[i],box=new Box3(),p=new Vector3(),origin=o.getWorldPosition(new Vector3()),inv=o.getWorldQuaternion(new Quaternion()).invert();
   for(let a=o;a;a=a.parent)if(a===top)row.upper=true;
   const visit=a=>{
     if(a!==o&&nodes.includes(a))return;
     if(a.isMesh){
       const g=a.geometry,pos=g.attributes.position,ix=g.index;
       if(!pos)return;
       const read=(at,j)=>at.fromBufferAttribute(pos,j).applyMatrix4(a.matrixWorld).sub(origin).applyQuaternion(inv);
       for(let j=0;j<pos.count;j++){
         box.expandByPoint(read(p,j));
         const key=v(p).map(x=>Math.floor(x/.085)).join(',');
         if(!boxes.has(key))boxes.set(key,new Box3());
         boxes.get(key).expandByPoint(p);
       }
       for(let j=0;j<(ix?ix.count:pos.count)-2;j+=3){
         read(triangle.a,ix?ix.getX(j):j);read(triangle.b,ix?ix.getX(j+1):j+1);read(triangle.c,ix?ix.getX(j+2):j+2);
         row.area+=triangle.getArea();
       }
     }
     a.children.forEach(visit);
   };
   visit(o);
   row.cells=boxes.size>4?[...boxes.values()].map(b=>[...v(b.min),...v(b.max)]):[];
   if(!box.isEmpty())row.box=[...v(box.min),...v(box.max)];
 });
 assert.ok(rows.length>4);
 return rows;
}

// Unsegmented drives. Distances in metres, hinge axis local Z.
function add(rows,label,parent,origin,e,key,index,end,shift=[0,0,0],turn=0){
 const [a,b,c]=e,rest=[...origin,0,0,0,1];
 const frames=[rest,[...origin.map((x,i)=>x+shift[i]),0,0,Math.sin(turn/2),Math.cos(turn/2)]];
 const drives=key?[{key,index,samples:[0,end],frames}]:[];
 rows.push({label,parent,rest,upper:rows[parent]?.upper??false,area:8*(a*b+b*c+a*c),box:[-a,-b,-c,a,b,c],cells:[],drives});
}
import {gameDeck} from '../frontend/src/as4Rig.mjs';
export function hangarTree(entry,d){
 const air=entry.air_tree=[],rows=entry.tree=[];
 add(air,'Cage',-1,[0,0,0],[.07,.07,.044]);
 const R=d.drone.rotor_radius_m;
 entry.rotors.forEach((at,k)=>add(air,'Rotor'+k,0,at,[R,R,.002],'Prop',k,1,[0,0,0],1));
 if(entry.id===2761){
   add(rows,'Deck',-1,[0,0,0],[.15,.15,.015]);
   for(let k=0;k<4;k++){
      const at=[k%2?.075:-.075,k<2?-.075:.075,d.chassis_size_m[2]-.004];
      add(rows,'Tray'+k,0,at,[.07,.07,.004],'Lift',k,.108,[0,0,-.108]);
      add(rows,'GuideTube'+k,0,[...at.slice(0,2),.102],[.019,.019,.031],'Lift',k,.108,[0,0,-.054]);
      add(rows,'LeadScrew'+k,0,[...at.slice(0,2),.094],[.004,.004,.085],'Lift',k,.001,[0,0,0],Math.PI/4);
   }
   for(let i=0;i<3;i++){
     const t=(1-i)*Math.PI/2;
     add(rows,'CameraPan'+i,0,[.129*Math.sin(t),.129*Math.cos(t),.044],[.011,.009,.006],'Yaw',i,1,[0,0,0],1);
     const pan=rows.at(-1);pan.upper=true;
     const spin=y=>[...pan.rest.slice(0,3),0,0,Math.sin((y-t)/2),Math.cos((y-t)/2)];
     pan.rest=spin(0);pan.drives[0].frames=[spin(0),spin(1)];
     add(rows,'CameraPitch'+i,rows.length-1,[0,0,0],[.01292,.014,.01122],'Pitch',i,1,[0,0,0],1);
     rows.at(-1).drives[0].frames[1]=[0,0,0,Math.sin(.5),0,0,Math.cos(.5)];
   }
   return;
 }
 const deck=gameDeck('red'),rig=deck.model,parts=[],drives=[];
 // Stable mechanical names only on this private bake instance.
 deck.pads.forEach(({bay},pad)=>bay.linkages.forEach(({horn,rod,links},side)=>{
   const s='Pad'+pad+'Side'+side;
   horn.name=s+'Horn';rod.name=s+'Rod';
   links.forEach(({link,inner,pin},end)=>{
     const f=s+'Finger'+end;
     link.name=f+'Link';inner.name=f+'Inner';pin.name=f+'Pin';
     bay.fingers[side*2+end].jaw.name=f+'Jaw';
   });
 }));
 rig.scale.setScalar(.001);
 rig.traverse(o=>parts.push(o));
 const sample=(key,index,end,n)=>drives.push({key,index,samples:range(0,end,n)});
 sample('Mast',0,2.85,57);sample('Yaw',0,.2,1);sample('Pitch',0,.2,1);
 for(let k=0;k<4;k++){
   sample('Lift',k,.094,5);sample('Grip',k,1,24);sample('Guide',k,1,28);
 }
 function pose(key='',index=0,x=0){
   const at=(k,i=0)=>k===key&&i===index?x:0;
   deck.pose(key==='Mast'?x:2.85,deck.pads.map((_,k)=>[at('Lift',k),at('Grip',k),at('Guide',k),0]),at('Yaw'),at('Pitch'));
   rig.updateMatrixWorld(true);
 }
 pose();
 entry.tree=capture({rig,parts,drives,pose});
 for(const r of entry.tree)r.upper=r.drives.some(d=>d.key==='Yaw'||d.key==='Pitch');
 deck.dispose();
}
