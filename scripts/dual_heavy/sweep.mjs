import {MeshBVH} from 'three-mesh-bvh';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Box3,Matrix4} from 'three';
import {bindDualHeavy} from '../../frontend/src/dualHeavy.ts';
import {spec} from './motion.mjs';
import {readFileSync} from 'node:fs';
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(new URL('../../build/dual-heavy/frames.glb',import.meta.url))).buffer,'');
const get=n=>scene.getObjectByName(n),rig=bindDualHeavy(scene);
const targets=['LeftShoulder4340P','RightShoulder4340P','LeftJ1','RightJ1','ChestModule','DualPitchSeat','DualPitchLink','LeftPad0','RightPad0','LeftPad1','RightPad1'];
const minima=Object.fromEntries(targets.map(key=>[key,.075])),results={};
function parts(root){
 const list=[];
 root.traverse(o=>{
   if(!o.isMesh)return;
   const g=o.geometry;
   if(!g.boundsTree)g.boundsTree=new MeshBVH(g);
   list.push(o);
 });
 return list;
}
const fixed=parts(get('SpineBridge')),moving=targets.map(key=>[key,parts(get(key))]);
const bound=o=>new Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
function check(label){
 scene.updateMatrixWorld(true);
 for(const o of fixed){
   const box=bound(o),inv=o.matrixWorld.clone().invert();
   for(const [key,meshes] of moving){
     if(!get(key).visible||minima[key]===0)continue;
     const area=box.clone().expandByScalar(minima[key]);
     for(const m of meshes){
       let hidden=false;
       for(let p=m;p;p=p.parent)if(!p.visible)hidden=true;
       if(hidden||!area.intersectsBox(bound(m)))continue;
       const hit=o.geometry.boundsTree.closestPointToGeometry(m.geometry,new Matrix4().multiplyMatrices(inv,m.matrixWorld),{},null,0,minima[key]);
       if(hit&&hit.distance<minima[key]){
         minima[key]=hit.distance;
         results[key]=[label,...hit.point.clone().applyMatrix4(o.matrixWorld).applyMatrix4(get('SpinePitch').matrixWorld.clone().invert()).toArray().map(x=>Math.round(x*1000))];
       }
     }
   }
 }
}
for(let i=0;i<=160;i++){rig.preview(i/10);check('preview '+i)}
for(let i=0;i<=80;i++){
  const u=i/80;
  const [lo,hi]=spec.pitch_limits_rad;
  const r={team:'red',alive:true,carried_units:0,ammo:12,launcher:'installed',dual_launcher:{rise:u,yaw:.08*(2*u-1),pitch:lo+(hi-lo)*u,ready:true,trigger:true}};
  rig.live({time:2,court:{width:28,height:15}},null,r,r,1,0,0,false);check('rise '+i);
  r.dual_launcher.rise=1;
  rig.live({time:2,court:{width:28,height:15}},null,r,r,1,0,0,false);check('pitch '+i);
}
console.log(minima,results);
if(Object.values(minima).some(v=>v<=0))process.exitCode=1;
