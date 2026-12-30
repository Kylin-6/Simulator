const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {attachRobotOcclusion,readOcclusion}=require('../frontend/src/robotOcclusion.ts');
const {cloneForTeam,chassisLighting}=require('../frontend/src/teamMaterials.ts');
const {bindVenueMetal}=require('../frontend/src/metalReflections.ts');
const {bindRobotLod,preloadRobotLod}=require('../frontend/src/robotLod.ts');
const {batchMatchJoints}=require('../frontend/src/matchBatches.ts');
const {models}=require('../player/catalog.json')['drive/models'];

const batches=root=>root.children.filter(o=>o.name==='JointBatch'&&o.geometry.attributes.color?.itemSize===3);
function compile(material){
  const shader={...T.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  return shader;
}
function count(geometry){return Math.min(geometry.index.count,geometry.drawRange.count);}

test('Taurus7 keeps the original RGB surface, occlusion, poses and shadow indices at all distances',async()=>{
  const url=models[2775].asset;
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'');
  const template=prepareRobotScene(scene,url,false);
  attachRobotOcclusion(template,readOcclusion(readFileSync('frontend/src/robotOcclusion.bin')));
  const root=cloneForTeam(template,'red'),links=[];
  const lighting=chassisLighting(root);
  root.traverse(o=>{
    if(o.isMesh&&o.material.name==='RobotMatteGraphite'&&o.geometry.attributes.color?.itemSize===3)links.push(o);
  });
  assert.equal(links.length,37);
  const original=links[0].material;
  assert.equal(original.customProgramCacheKey(),'rm27-cad-finish-occlusion');
  assert.ok(links.every(o=>o.material===original));
  const previous=globalThis.fetch;
  globalThis.fetch=async file=>new Response(readFileSync(file));
  try{await preloadRobotLod();}finally{globalThis.fetch=previous;}
  const select=bindRobotLod(root,false,()=>'high');
  await Promise.resolve();
  const lens=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().makeOrthographic(-20,20,20,-20,-20,20));
  const undo=batchMatchJoints(root,false,lens,1024);
  const atlas={value:new T.Texture()},unlit=bindVenueMetal(root,atlas,false);
  assert.equal(batches(root).length,1);
  const [batch]=batches(root);
  assert.ok(links.every(mesh=>mesh.visible&&mesh.layers.mask===0));
  assert.equal(batch.parts.length,links.length);
  assert.ok(root.children.some(m=>m.name==='JointBatch'&&m.geometry.attributes.color?.itemSize===4));
  const shader=compile(batch.material);
  assert.equal(shader.fragmentShader,compile(original).fragmentShader);
  assert.equal(shader.uniforms.uVenueAtlas,atlas);
  assert.ok(shader.vertexShader.includes('ivec3 pigment='));
  assert.ok(shader.vertexShader.includes('linkToView*axes'));
  assert.equal(batch.material.color,original.color);
  for(const {mesh,offset} of batch.parts)for(const key of ['position','normal','color','aOcclusion']){
    const source=mesh.geometry.attributes[key],target=batch.geometry.attributes[key];
    assert.equal(target.normalized,source.normalized);
    assert.deepEqual(target.array.subarray(offset*source.itemSize,(offset+source.count)*source.itemSize),source.array);
  }
  const camera=new T.PerspectiveCamera(70,1,.01,100);
  const turret=root.getObjectByName('Turret');
  const counts=[];
  for(const [k,z] of [1,45,1].entries()){
    select(camera,new T.Vector3(0,0,-z),1080,false);
    root.position.set(k,2,1);root.rotation.y=.12*k;turret.rotation.y=.7*k;
    lighting.power(k!==1);
    root.updateMatrixWorld(true);
    const pose=shader.uniforms.uPose.value;
    const relative=new T.Matrix4(),inverse=batch.matrixWorld.clone().invert();
    let total=0,depth=0;
    for(const [slot,{mesh,offset}] of batch.parts.entries()){
      const indices=mesh.geometry.index.array;
      for(let i=0;i<indices.length;i++)if(batch.geometry.index.array[total+i]!==offset+indices[i])assert.fail(mesh.name);
      total+=indices.length;
      if(mesh.castShadow)depth+=indices.length;
      relative.multiplyMatrices(inverse,mesh.matrixWorld);
      assert.deepEqual([...pose.subarray(slot*16,slot*16+16)],relative.elements.map(Math.fround));
    }
    assert.equal(count(batch.geometry),total);
    counts.push(total);
    batch.onBeforeShadow();
    assert.ok(depth>0&&depth<total);
    assert.equal(count(batch.geometry),depth);
    batch.onAfterShadow();
    assert.equal(count(batch.geometry),total);
  }
  assert.equal(counts[0],counts[2]);
  assert.ok(counts[1]<counts[0]);
  unlit();undo();select.reset();
  assert.ok(links.every(mesh=>mesh.visible&&mesh.layers.mask===1&&mesh.material===original));
});

test('linear parts keep individual picking, live visibility and separate source materials',()=>{
  const root=new T.Group(),lens=new T.Frustum();
  const source=new T.MeshStandardMaterial({name:'RobotMatteGraphite',vertexColors:true});
  const other=source.clone();
  other.color.set(0xff0000);
  source.customProgramCacheKey=other.customProgramCacheKey=()=>'rm27-cad-finish';
  const parts=Array.from({length:7},(_,i)=>{
    const g=new T.PlaneGeometry(.2,.2);
    g.deleteAttribute('uv');
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(12).fill(.07*i),3));
    const mesh=new T.Mesh(g,i<3?source:other);
    mesh.position.set(i,0,-2);
    mesh.receiveShadow=true;
    root.add(mesh);
    return mesh;
  });
  parts[6].onBeforeRender=()=>{};
  const draw=()=>root.updateMatrixWorld();
  const small=batchMatchJoints(root,false,lens,256);
  assert.equal(batches(root).length,0);small();
  lens.setFromProjectionMatrix(new T.Matrix4().makeOrthographic(-1,8,1,-1,.01,10));
  const undo=batchMatchJoints(root,false,lens,1024);draw();
  const [a,b]=batches(root);
  assert.equal(batches(root).length,2);
  assert.equal(a.material.color,source.color);assert.equal(b.material.color,other.color);
  assert.equal(parts[6].layers.mask,1);
  const ray=new T.Raycaster(new T.Vector3(1.01,.02,0),new T.Vector3(0,0,-1));
  assert.deepEqual(ray.intersectObject(root).map(h=>h.object),[parts[1]]);
  parts[1].visible=false;draw();
  assert.equal(count(a.geometry),12);assert.equal(ray.intersectObject(root).length,0);
  parts[1].visible=true;parts[1].position.y=.45;draw();
  assert.equal(count(a.geometry),18);assert.equal(ray.intersectObject(root).length,0);
  ray.ray.origin.y+=.45;
  assert.deepEqual(ray.intersectObject(root).map(h=>h.object),[parts[1]]);
  undo();
  assert.deepEqual(ray.intersectObject(root).map(h=>h.object),[parts[1]]);
});
