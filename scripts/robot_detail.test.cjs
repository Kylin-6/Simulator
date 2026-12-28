const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {bindRobotLod,preloadRobotLod}=require('../frontend/src/robotLod.ts');
const {OMNI_CAD,bindFoldingOmni}=require('../frontend/src/rmCad.ts');
const {bindHeavyConcept,HEAVY_CONCEPT,heavyUnit}=require('../frontend/src/heavyConcept.ts');
async function load(url){
  const bytes=await readFile('frontend/public'+url);
  const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  return prepareRobotScene(gltf.scene,url,false).clone(true);
}
function count(root){
  let total=0;
  root.traverseVisible(o=>{if(o.isMesh)total+=(o.geometry.index?.count??o.geometry.attributes.position.count)*(o.count??1)/3;});
  return total;
}
test('reduced detail preserves poses, lights and vertices, including the driver, and fully restores geometry',async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{assert.equal((await preloadRobotLod()).length,3);}finally{globalThis.fetch=previous;}
  const camera=new T.PerspectiveCamera(65,2,.05,90);
  camera.updateMatrixWorld();
  for(const url of [OMNI_CAD,HEAVY_CONCEPT]){
    const root=await load(url);
    const omni=url===OMNI_CAD;
    if(!omni)bindHeavyConcept(root,heavyUnit());
    const fold=bindFoldingOmni(root);
    let detail='high';
    const select=bindRobotLod(root,false,()=>detail);
    await Promise.resolve();
    const pos=new T.Vector3(0,0,-.1);
    const original=new Map(),lights=[];
    root.traverse(o=>{
      if(o.isMesh)original.set(o,o.geometry);
      if(o.material?.name==='TeamGlow')lights.push(o);
    });
    assert.ok(lights.length>0);
    const selected=root.getObjectByName(omni?'OmniLinkHarness':'HCChainPlates');
    assert.ok(selected.visible);
    const full=count(root);
    detail='low';
    select(camera,pos,1080,true);
    assert.equal(selected.visible,false);
    const near=count(root);
    assert.ok(near<full*.85,[url,near,full].join(' '));
    if(omni){fold(.65);assert.notEqual(root.getObjectByName('FoldArm').rotation.z,0);}
    pos.z=-21;
    select(camera,pos,450,false);
    const far=count(root);
    assert.ok(far<near);
    for(const [mesh,source] of original)assert.equal(mesh.geometry.attributes.position,source.attributes.position);
    for(const lamp of lights)assert.equal(lamp.geometry,original.get(lamp));
    detail='high';
    select(camera,pos,1080,true);
    assert.ok(selected.visible);
    for(const [mesh,source] of original)assert.equal(mesh.geometry,source);
    assert.equal(count(root),full);

  }
});
