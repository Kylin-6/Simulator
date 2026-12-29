const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {attachRobotOcclusion,occlusionKey,readOcclusion}=require('../frontend/src/robotOcclusion.ts');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {batchMatchJoints}=require('../frontend/src/matchBatches.ts');
const {bindRobotLod,preloadRobotLod}=require('../frontend/src/robotLod.ts');
const {models}=require('../player/catalog.json')['drive/models'];
const links=readOcclusion(readFileSync('frontend/src/robotOcclusion.bin'));

test('link visibility distinguishes split normals and rejects incomplete streams',()=>{
  const g=new T.BoxGeometry(),key=occlusionKey(g);
  assert.notEqual(key,undefined);
  g.attributes.normal.setX(0,-1);
  assert.notEqual(occlusionKey(g),key);
  assert.throws(()=>readOcclusion(require('fflate').deflateSync(new Uint8Array(8))));
  let open=0,cavity=0,side=0;
  for(const attr of links.values()){
    const a=attr.array;
    for(let i=0;i<a.length;i+=4){
      if(a[i+3]<0||a[i+3]>64)assert.fail('invalid occlusion weight');
      if(!a[i+3])open++;
      if(a[i+3]>40)cavity++;
      if(Math.abs(a[i])+Math.abs(a[i+1])+Math.abs(a[i+2])>4)side++;
    }
  }
  assert.ok(open&&cavity&&side);
});

for(const id of [2733,2712,2774])test('baked visibility survives team cloning, joint batching and near/far/near '+id,async()=>{
  const url=models[id].asset;
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'');
  const template=prepareRobotScene(scene,url,false),plain=cloneForTeam(template,'red');
  const before=batchMatchJoints(plain,id===2712);
  const batchCount=o=>o.children.filter(c=>c.name==='JointBatch').length;
  const originalCount=batchCount(plain);
  before();
  attachRobotOcclusion(template,links);
  const red=cloneForTeam(template,'red'),blue=cloneForTeam(template,'blue'),studio=cloneForTeam(template,'blue',true);
  const casters=root=>{let n=0;root.traverse(o=>{if(o.isMesh&&o.castShadow)n++;});return n;};
  assert.equal(casters(red),casters(plain));
  assert.ok(casters(studio)>casters(red));
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(readFileSync(url));
  try{assert.equal((await preloadRobotLod()).length,3);}finally{globalThis.fetch=previous;}
  const original=new Map(),shared=new Set();
  blue.traverse(o=>{if(o.isMesh)shared.add(o.geometry);});
  red.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry,attr=g.attributes.aOcclusion;
    if(o.material.name==='TeamGlow')assert.equal(attr,undefined);
    if(!attr)return;
    assert.ok(shared.has(g));
    assert.equal(attr.count,g.attributes.position.count);
    if(attr.array.some(v=>v!==0))original.set(o,g);
  });
  assert.ok(original.size>0);
  const camera=new T.PerspectiveCamera(60,1,.05,100),pos=new T.Vector3();
  const select=bindRobotLod(red,true,()=>'high');
  await Promise.resolve();
  const undo=batchMatchJoints(red,id===2712);
  assert.equal(batchCount(red),originalCount);
  const batches=red.children.filter(o=>o.name==='JointBatch');
  if(id!==2774)assert.ok(batches.length);
  const streams=batches.map(b=>b.geometry.attributes.aOcclusion);
  for(const b of batches){
    assert.equal(b.geometry.attributes.aOcclusion.count,b.geometry.attributes.position.count);
    const shader={uniforms:{},...T.ShaderLib.standard};
    b.material.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes('#define ROBOT_JOINT'));
    assert.ok(shader.vertexShader.includes('linkToView*axes'));
    assert.ok(shader.fragmentShader.includes('robotDirect'));
  }
  for(const distance of [.25,45,.25]){
    select(camera,pos.set(0,0,-distance),900,false);
    red.updateMatrixWorld(true);
    let changed=0;
    for(const [mesh,g] of original){
      assert.equal(mesh.geometry.attributes.aOcclusion,g.attributes.aOcclusion);
      if(mesh.geometry!==g)changed++;
    }
    assert.equal(changed>0,distance===45);
    batches.forEach((b,i)=>assert.equal(b.geometry.attributes.aOcclusion,streams[i]));
  }
  undo();
},{timeout:60000});
