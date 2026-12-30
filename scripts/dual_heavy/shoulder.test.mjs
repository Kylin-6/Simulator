import assert from 'node:assert/strict';
import {MeshBVH} from 'three-mesh-bvh';
import {rig} from './geometry.mjs';
import {clips,sample} from './motion.mjs';

const {scene,apply}=await rig();
const meshes=name=>{
  const parts=scene.getObjectByName(name).children.filter(o=>o.isMesh);
  assert.ok(parts.length,name);
  for(const m of parts)m.geometry.boundsTree??=new MeshBVH(m.geometry);
  return parts;
};
const pairs=[];
for(const side of ['Left','Right']){
  const support=[...meshes(side+'ShoulderCarrier'),...meshes(side+'Shoulder4340P')];
  for(const key of ['ShoulderPinion','J1','J2','J3']){
    for(const rotating of meshes(side+key))for(const fixed of support)pairs.push([fixed,rotating]);
  }
}
for(const clip of clips){
  for(let i=0;i<=clip.seconds*10;i++){
    apply(sample(clip,i/10));
    for(const [fixed,rotating] of pairs){
      const relative=fixed.matrixWorld.clone().invert().multiply(rotating.matrixWorld);
      assert.ok(!fixed.geometry.boundsTree.intersectsGeometry(rotating.geometry,relative),
        `${clip.name} at ${i/10}s: ${rotating.parent.name} hits ${fixed.parent.name}`);
    }
  }
}
console.log('Both shoulder carriers cleared J1-J3 across all six clips.');

for(const side of ['Right','Left']){
 const nodes=n=>scene.getObjectByName(side+n).children.filter(o=>o.isMesh)
 const a=nodes('ShoulderPinion'), b=nodes('J1')
 for(const m of [...a,...b])m.geometry.boundsTree=new MeshBVH(m.geometry)
 for(let i=0;i<=36;i++){
  const state=sample(clips[0],0)
  state.arms.forEach(arm=>arm.q[0]=Math.PI*i/720)
  apply(state)
  for(const o of a)for(const m of b){
   const rel=o.matrixWorld.clone().invert().multiply(m.matrixWorld)
   if(o.geometry.boundsTree.intersectsGeometry(m.geometry,rel))throw Error([side,i,o.material.name,m.material.name].join(' '))
  }
 }
}
console.log('Both gear pairs clear across one tooth pitch')
