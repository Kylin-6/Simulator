import {MeshBVH} from 'three-mesh-bvh';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Matrix4} from 'three';
import {bindDualHeavy} from '../../frontend/src/dualHeavy.ts';
import {readFileSync} from 'node:fs';
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(new URL('../../frontend/public/assets/robot-heavy-dual.glb',import.meta.url))).buffer,'');
const get=n=>scene.getObjectByName(n),rig=bindDualHeavy(scene);
const parts=node=>{
  const list=[];
  node.traverse(m=>{if(m.isMesh){m.geometry.boundsTree??=new MeshBVH(m.geometry);list.push(m)}});
  return list;
};
const pairs=['Left','Right'].map(s=>({
  name:s,grip:get(s+'Handle'),tcp:get(s+'TCP'),
  pads:parts(get(s+'TCP')).filter(m=>!get(s+'Unit').getObjectById(m.id)),
  forks:[...parts(get(s+'UpperYoke')),...parts(get(s+'LowerYoke'))]
}));
let gap=Infinity,miss=0,stopGap=Infinity;
const bounds=m=>m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
for(let i=0;i<=360;i++){
  const time=i/60;
  rig.preview(5.8+time);
  scene.updateMatrixWorld(true);
  for(const {name,grip,tcp,pads,forks} of pairs){
    if(time>=.72&&time<=5.14){
      const inverse=grip.matrixWorld.clone().invert();
      for(const pad of pads){
        const box=pad.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(pad.matrixWorld));
        stopGap=Math.min(stopGap,.031-box.max.y,.031+box.min.y);
      }
    }
    if(time>=1.6&&time<=4.15){
      const d=tcp.position.clone().setFromMatrixPosition(tcp.matrixWorld).applyMatrix4(grip.matrixWorld.clone().invert());
      miss=Math.max(miss,d.length());
    }
    for(const f of forks){
      const b=bounds(f).expandByScalar(gap);
      for(const p of pads){
        if(!b.intersectsBox(bounds(p)))continue;
        const hit=f.geometry.boundsTree.closestPointToGeometry(p.geometry,new Matrix4().copy(f.matrixWorld).invert().multiply(p.matrixWorld),{},null,0,gap);
        if(hit&&hit.distance<gap){
          gap=hit.distance;
          if(gap<1e-6)throw Error(name+' jaw crossed yoke at '+time);
        }
      }
    }
  }
}
console.log({maxGripErrorMm:miss*1000,minJawToYokeMm:gap*1000,minStopGapMm:stopGap*1000});
if(miss>.0001||stopGap<=0||!Number.isFinite(gap))process.exitCode=1;
