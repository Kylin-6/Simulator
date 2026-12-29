const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {cloneForTeam,chassisLighting}=require('../frontend/src/teamMaterials.ts');
const {bindRobotLod,preloadRobotLod}=require('../frontend/src/robotLod.ts');
const {plateLamp,reader}=require('../frontend/src/robotSignals.ts');
const {models,builtin_skins}=require('../player/catalog.json')['drive/models'];
const ground=new Set([...Object.values(models),...builtin_skins,...Object.values(require('../config/rules.json').robot_designs)]
  .filter(m=>m.role!=='aerial').map(m=>m.asset));

function parts(root,url){
  const nodes=root.getObjectsByProperty('name','FI02');
  assert.equal(nodes.length,1,url);
  const mount=nodes[0];
  assert.equal(mount.parent,root.getObjectByName('Chassis'),url);
  assert.equal(mount.children.length,2,url);
  const shell=mount.getObjectByName('FI02Housing'),lens=mount.getObjectByName('FI02Windows');
  assert.ok(shell?.isMesh&&lens?.isMesh,url);
  assert.equal(lens.geometry.index.count,4*6);
  assert.equal(lens.material.name,'TeamGlow');
  assert.equal(plateLamp(lens,url),false);
  return {mount,shell,lens};
}

for(const url of ground)test('one FI02 through gallery, team cloning and detail changes '+url,async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(readFileSync(url));
  try{assert.equal((await preloadRobotLod()).length,3);}finally{globalThis.fetch=previous;}
  const camera=new T.PerspectiveCamera(60,1,.05,100);
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'');
  const raw=parts(scene,url);
  raw.shell.geometry.computeBoundingBox();
  const {min,max}=raw.shell.geometry.boundingBox;
  assert.ok(Math.abs(max.x-min.x-2*reader.x)<1e-7&&Math.abs(max.z-min.z-2*reader.z)<1e-7);
  assert.ok(Math.abs(min.y+reader.h/2)<1e-7);
  // The four centre rays hit real lenses, even in the bare asset.
  raw.mount.updateWorldMatrix(true,true);
  for(const dir of [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]){
    const origin=raw.mount.localToWorld(new T.Vector3(...dir).multiplyScalar(.08));
    const normal=new T.Vector3(...dir).negate().transformDirection(raw.mount.matrixWorld);
    const hit=new T.Raycaster(origin,normal).intersectObject(raw.mount)[0];
    assert.equal(hit?.object,raw.lens,url);
  }
  const template=prepareRobotScene(scene,url,false);
  const studio=parts(cloneForTeam(template,'blue',true),url);
  const asset=cloneForTeam(template,'red'),{mount,lens,shell}=parts(asset,url);
  const lights=chassisLighting(asset);
  assert.equal(lights.reader,lens);
  assert.equal(studio.lens.geometry,lens.geometry);
  assert.equal(studio.shell.geometry,shell.geometry);
  assert.ok(lens.material.emissive.r>lens.material.emissive.b);
  assert.ok(studio.lens.material.emissive.b>studio.lens.material.emissive.r);
  asset.traverse(o=>{
    if(o.isMesh&&o!==lens)assert.notEqual(o.material,lens.material,url);
  });
  const geometry=shell.geometry,windows=lens.geometry;
  const select=bindRobotLod(asset,true,()=>'high');
  await Promise.resolve();
  for(const distance of [.25,45,.25]){
    select(camera,new T.Vector3(0,0,-distance),900,false);
    lights.power(distance<45);
    asset.updateMatrixWorld(true);
    assert.equal(lens.material.emissiveIntensity>0,distance<45);
    assert.ok(studio.lens.material.emissiveIntensity>0);
    assert.ok(mount.visible&&shell.visible&&lens.visible);
    assert.equal(shell.geometry,geometry);
    assert.equal(lens.geometry,windows);
    assert.ok(mount.matrixWorld.equals(lens.matrixWorld));
  }
});
