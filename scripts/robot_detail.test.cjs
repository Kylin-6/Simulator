const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {bindRobotLod,preloadRobotLod}=require('../frontend/src/robotLod.ts');
const {beyondDriverRange}=require('../frontend/src/world.ts');
const {batchMatchJoints}=require('../frontend/src/matchBatches.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {models}=require('../player/catalog.json')['drive/models'];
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

// Use connected rubber solids, not a total triangle budget. Otherwise a
// wheel missing one roller can pass by spending more faces on another.
function rollerGroups(g){
  const {position:p,color:c}=g.attributes,src=g.index.array;
  const rubber=Math.round(.86*255)*256+Math.round(.015*255);
  const parent=new Map(),weld=new Map();
  function root(i){
    if(!parent.has(i)){
      const key=[p.getX(i),p.getY(i),p.getZ(i)].join(',');
      if(!weld.has(key))weld.set(key,i);
      parent.set(i,weld.get(key));
    }
    while(i!==parent.get(i))i=parent.get(i);
    return i;
  }
  for(let j=0;j<src.length;j+=3){
    const a=src[j],b=src[j+1],d=src[j+2];
    if(c.array[4*a+3]!==rubber)continue;
    assert.equal(c.array[4*b+3],rubber);
    assert.equal(c.array[4*d+3],rubber);
    const head=root(a);
    parent.set(root(b),head);parent.set(root(d),head);
  }
  return new Map([...parent.keys()].map(i=>[i,root(i)]));
}

test('first-person reduction starts beyond 15 metres and preserves the driver and zoom',async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await preloadRobotLod();}finally{globalThis.fetch=previous;}
  const root=await load(OMNI_CAD),camera=new T.PerspectiveCamera(64,16/9,.05,160);
  bindFoldingOmni(root);
  const select=bindRobotLod(root,false,()=>'high',true);
  await Promise.resolve();
  const loom=root.getObjectByName('OmniLinkHarness'),pos=new T.Vector3(9,0,-12);
  const draw=own=>select(camera,pos,1080,own,0,beyondDriverRange(camera,pos));
  assert.equal(beyondDriverRange(camera,pos),false);
  draw(false);assert.ok(loom.visible);
  pos.z=-12.01;
  assert.ok(beyondDriverRange(camera,pos));
  draw(false);assert.equal(loom.visible,false);
  draw(true);assert.ok(loom.visible);
  draw(false);assert.equal(loom.visible,false);
  camera.zoom=3;camera.updateProjectionMatrix();
  draw(false);assert.ok(loom.visible);
  camera.zoom=1;camera.updateProjectionMatrix();
  draw(false);assert.equal(loom.visible,false);
  pos.set(0,0,-15);
  draw(false);assert.ok(loom.visible);
});

test('RMUL preserves complete meshes and visible harnesses at all camera ranges',async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await preloadRobotLod();}finally{globalThis.fetch=previous;}
  const camera=new T.PerspectiveCamera(64,16/9,.05,220);
  for(const mobile of [false,true]){
    const root=await load(OMNI_CAD);
    bindFoldingOmni(root);
    const full=count(root),loom=root.getObjectByName('OmniLinkHarness');
    const select=bindRobotLod(root,mobile,()=>'high',!mobile,true);
    await Promise.resolve();
    for(const depth of [1,14,15.01,45,1]){
      const pos=new T.Vector3(0,0,-depth);
      select(camera,pos,mobile?540:1080,false,0,beyondDriverRange(camera,pos));
      assert.ok(loom.visible);
      assert.equal(count(root),full);
    }
  }
});

test('desktop match uses the distant index only at range and restores full driver and zoom detail',async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await preloadRobotLod();}finally{globalThis.fetch=previous;}
  const root=await load(OMNI_CAD),camera=new T.PerspectiveCamera(42,16/9,.05,90);
  const select=bindRobotLod(root,false,()=>'high',true);
  await Promise.resolve();
  const full=count(root);
  const pos=new T.Vector3(0,0,-20);
  select(camera,pos,1147,false);
  assert.ok(count(root)<full);
  select(camera,pos,1147,true);
  assert.equal(count(root),full);
  select(camera,pos,1147,false);
  camera.zoom=6;camera.updateProjectionMatrix();
  select(camera,pos,1147,false);
  assert.equal(count(root),full);
});

test('opening camera, pilot and zoom preserve all omni and mecanum rollers across batch rebuilds',async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await preloadRobotLod();}finally{globalThis.fetch=previous;}
  const camera=new T.PerspectiveCamera(64,16/9,.05,90),pos=new T.Vector3();
  for(const id of [2733,2771]){
    const url=models[id].asset,bytes=await readFile('frontend/public'+url);
    const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
    const root=cloneForTeam(prepareRobotScene(gltf.scene,url,false),'blue');
    const wheels=new Map();
    for(let i=0;i<4;i++)root.getObjectByName('Wheel_'+i).traverse(o=>{
      if(o.isMesh&&o.material.name==='RobotMatteGraphite')wheels.set(o,{source:o.geometry,groups:rollerGroups(o.geometry)});
    });
    assert.equal(wheels.size,4);
    let detail='low';
    const bind=async()=>{const select=bindRobotLod(root,false,()=>detail);await Promise.resolve();return select;};
    let select=await bind();
    select(camera,pos.set(0,0,-32),864,false);
    // Switching away from a wide opening shot must not re-hash the far index as the source.
    select=await bind();
    select(camera,pos.set(0,0,-.8),864,false);
    for(const [m,{source}] of wheels)assert.equal(m.geometry,source);
    for(const height of [864,1080]){
      const dispose=batchMatchJoints(root);
      assert.ok(root.getObjectByName('JointBatch'));
      for(const distance of [1,4,9,32,9,4,1,32]){
        select(camera,pos.set(0,0,-distance),height,false);
        root.updateMatrixWorld(true);
        for(const [m,{source,groups}] of wheels){
          const unique=new Set(groups.values()),counts=new Map();
          assert.ok(unique.size>1);
          if(distance===1)assert.equal(m.geometry,source);
          if(distance===32)assert.ok(m.geometry.index.count<source.index.count);
          const ix=m.geometry.index.array;
          for(let i=0;i<ix.length;i+=3){
            const group=groups.get(ix[i]);
            if(group===undefined)continue;
            assert.equal(groups.get(ix[i+1]),group);
            assert.equal(groups.get(ix[i+2]),group);
            counts.set(group,(counts.get(group)??0)+1);
          }
          assert.equal(counts.size,unique.size,id+' at '+distance);
          assert.ok(Math.min(...counts.values())>=4);
        }
      }
      dispose();select.reset();
      for(const [m,{source}] of wheels)assert.equal(m.geometry,source);
      detail='high';
    }
  }
},{timeout:60000});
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
