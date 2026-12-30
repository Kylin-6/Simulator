import assert from 'node:assert/strict';
import {Box3} from 'three';
import {MeshBVH} from 'three-mesh-bvh';
import {rig} from './geometry.mjs';
import {sample,clips} from './motion.mjs';

// Keep submeshes separate so the mast is not batched with the whole deck.
const {scene,apply}=await rig(false,false);
const get=n=>scene.getObjectByName(n),rear=[],moving=[];
apply(sample(clips[0],0));
function add(o){
  if(!o.isMesh)return;
  const box=new Box3().setFromObject(o,true);
  if(box.max.y>.34&&box.min.x<-.18&&box.max.x>-.30&&box.min.y<.75)
    rear.push({box,tree:new MeshBVH(o.geometry.clone().applyMatrix4(o.matrixWorld))});
}
get('Chassis').children.forEach(add);
get('LiftGantry').traverse(add);
get('Chest').traverse(o=>{
  if(o.isMesh){
    o.geometry.computeBoundingBox();
    moving.push(o);
  }
});
assert.ok(rear.length&&moving.length);
const bounds=new Box3();
let min=.020;
for(let i=0;i<=144;i++){
  apply(sample(clips[0],i/60));
  for(const mesh of moving){
    bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld).expandByScalar(min);
    for(const {box,tree} of rear){
      if(!bounds.intersectsBox(box))continue;
      mesh.geometry.boundsTree??=new MeshBVH(mesh.geometry);
      const hit=tree.closestPointToGeometry(mesh.geometry,mesh.matrixWorld,{},null,0,min);
      if(!hit)continue;
      min=Math.min(min,hit.distance);
      assert.ok(min>.004,`Rear clearance ${min*1000} mm at frame ${i} on ${mesh.parent.name}`);
    }
  }
}
console.log('Rear clearance (mm)',min*1000);
