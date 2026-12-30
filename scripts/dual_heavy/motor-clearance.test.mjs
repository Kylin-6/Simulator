import assert from 'node:assert/strict';
import {rig} from './geometry.mjs';
import {sample,clips} from './motion.mjs';
import {MeshBVH} from 'three-mesh-bvh';
import {Box3} from 'three';
const {scene,apply}=await rig(false,false);
const get=n=>scene.getObjectByName(n);
apply(sample(clips[0],0));
const fixed=[],moving=[];
for(const o of get('Chassis').children)if(o.name!=='Waist')o.traverse(m=>{
  if(!m.isMesh)return;
  const box=new Box3().setFromObject(m,true);
  if(box.max.y<.30||box.min.x>-.09)return;
  fixed.push({box,tree:new MeshBVH(m.geometry.clone().applyMatrix4(m.matrixWorld)),name:m.parent.name});
});
for(const side of ['Left','Right'])get(side+'Shoulder4340P').traverse(m=>{
  if(!m.isMesh)return;
  m.geometry.boundsTree=new MeshBVH(m.geometry);
  moving.push(m);
});
assert.ok(fixed.length&&moving.length);
let min=.008;
for(let i=0;i<=144;i++){
  apply(sample(clips[0],i/60));
  for(const m of moving){
    const bounds=m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).expandByScalar(min);
    for(const {box,tree,name} of fixed){
      if(!bounds.intersectsBox(box))continue;
      const hit=tree.closestPointToGeometry(m.geometry,m.matrixWorld,{},null,0,min);
      if(hit){
        const actual=m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
        // A distance between surfaces cannot be smaller than the separation of their boxes.
        const lower=Math.max(0,...['x','y','z'].map(k=>Math.max(box.min[k]-actual.max[k],actual.min[k]-box.max[k])));
        const d=Math.max(lower,hit.distance);
        assert.ok(d>.004,`DM4340P to ${name}: ${d*1000} mm at frame ${i}`);
        min=Math.min(min,d);
      }
    }
  }
}
console.log('Motor clearance mm',min*1000);
