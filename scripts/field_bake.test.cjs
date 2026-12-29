const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const T=require('three');
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {removeStaticDartStations}=require('../frontend/src/dartStations.ts');
const {batchMeasuredFloor}=require('../frontend/src/matchBatches.ts');
const {bindFieldBake,fieldParts,readFieldBake}=require('../frontend/src/fieldBake.ts');

test('the fixed STEP walls keep their baked contact atlas through match batching and reject stale UVs',async()=>{
  const loader=new GLTFLoader().register(()=>({name:'geometryOnly',loadTexture:async()=>new T.Texture()}));
  const bytes=readFileSync('frontend/public/assets/map-rmuc2027-terrain.glb');
  const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
  const root=cloneForTeam(scene);
  removeStaticDartStations(root);
  for(const name of ['StepBase_red','StepBase_blue','StepOutpost_red','StepOutpost_blue'])root.getObjectByName(name)?.removeFromParent();
  const bake=readFieldBake(readFileSync('frontend/src/fieldBake.bin'));
  const {key,panels}=fieldParts(root);
  assert.ok(panels.length>0);
  assert.equal(key,bake.key);
  assert.ok(bake.pixels.some(b=>b<90)&&bake.pixels.some(b=>b>245));
  panels[0].position.y+=.1;
  assert.equal(bindFieldBake(root,bake),undefined);
  panels[0].position.y-=.1;
  assert.equal(bindFieldBake(root,{...bake,uv:bake.uv.subarray(2)}),undefined);
  const original=panels.map(m=>m.geometry);
  const binding=bindFieldBake(root,bake),{map}=binding;
  assert.equal(map.channel,1);
  const undo=batchMeasuredFloor(root);
  try{
    const batch=root.getObjectByName('Step27_PowderBatch');
    assert.equal(batch.material.aoMap,map);
    const {uv1,position}=batch.geometry.attributes;
    assert.equal(uv1.count,position.count);
    assert.ok(uv1.normalized);
    assert.equal(uv1.array.length,bake.uv.length);
    assert.ok(uv1.array.every((value,i)=>value===bake.uv[i]));
  }finally{undo();binding.dispose();}
  panels.forEach((m,i)=>assert.equal(m.geometry,original[i]));
});
