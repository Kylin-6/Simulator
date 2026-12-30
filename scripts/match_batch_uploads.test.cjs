const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {WebGLUniforms}=require('three/src/renderers/webgl/WebGLUniforms.js');
const source=fs.readFileSync(path.join(__dirname,'../frontend/src/matchBatches.ts'),'utf8');
const scope={exports:{},Uint16Array,require:id=>id==='three'?T:require(id)};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
}}).outputText,scope);
const {batchMobileHardware,batchMatchJoints}=scope.exports;

// Exercise Three's actual array uploader. Capture the final WebGL arguments,
// including any padding performed by its uniform flattener.
function recorder(material,capacity=32){
  const shader={...T.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  const active=Object.keys(shader.uniforms).map(id=>({
    name:id+'[0]',size:id==='uInk'?capacity*2:capacity,type:id==='uInk'?0x8b52:0x8b5c,
  }));
  const gl={
    getProgramParameter:()=>active.length,getActiveUniform:(_,i)=>active[i],
    getUniformLocation:(_,name)=>name.slice(0,-3),
    uniformMatrix4fv:(id,transpose,v)=>{assert.equal(transpose,false);sent[id]=v;},
    uniform4fv:(id,v)=>{sent[id]=v;},
  };
  let sent;
  const uniforms=new WebGLUniforms(gl,{});
  return ()=>{
    sent={};
    WebGLUniforms.upload(gl,uniforms.seq,shader.uniforms);
    return sent;
  };
}
function fixture(casts=false,joints=false,count=6){
  const scene=new T.Scene(),lens=new T.Frustum();
  const material=new T.MeshStandardMaterial({name:joints?'RobotMatteGraphite':'TeamGlow',vertexColors:joints});
  const parts=Array.from({length:count},(_,i)=>{
    const g=new T.PlaneGeometry(.1,.1);
    if(joints){
      g.deleteAttribute('uv');
      g.setAttribute('color',new T.BufferAttribute(new Uint16Array(16),4,true));
    }
    const m=new T.Mesh(g,material);
    m.position.set(i,0,-2);
    m.castShadow=casts;m.receiveShadow=true;scene.add(m);
    return m;
  });
  function draw(left,right){
    lens.setFromProjectionMatrix(new T.Matrix4().makeOrthographic(left,right,1,-1,.1,10));
    scene.updateMatrixWorld();
  }
  return {scene,lens,parts,draw};
}

for(const joints of [false,true])test('desktop '+(joints?'joint':'hardware')+' batches honour the uniform budget in both passes',()=>{
  const {scene,lens,parts,draw}=fixture(true,joints,99);
  if(joints)parts[0].material.customProgramCacheKey=()=>'rm27-cad-finish';
  const name=joints?'JointBatch':'MobileHardware',pose=joints?'uPose':'uHardware';
  const keys=new Set();
  for(const [budget,capacity,expected] of [[256,32,4],[1024,96,2]]){
    const undo=joints?batchMatchJoints(scene,false,lens,budget):batchMobileHardware(scene,lens,new Set(),true,budget);
    const batches=scene.children.filter(c=>c.name===name);
    assert.equal(batches.length,expected);
    const first=batches[0],last=capacity-1;
    keys.add(first.material.customProgramCacheKey());
    keys.add(first.customDepthMaterial.customProgramCacheKey());
    for(const material of [first.material,first.customDepthMaterial]){
      const shader={...T.ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(shader);
      assert.ok(shader.vertexShader.includes('uniform mat4 '+pose+'['+capacity+']'));
      if(!joints&&material===first.material)assert.ok(shader.vertexShader.includes('uniform vec4 uInk['+capacity*2+']'));
    }
    const lit=recorder(first.material,capacity),depth=recorder(first.customDepthMaterial,capacity);
    draw(-1,.5);
    assert.equal(first.geometry.drawRange.count,6);
    assert.equal(depth()[pose].length,capacity*16);
    first.onBeforeShadow();assert.equal(first.geometry.drawRange.count,capacity*6);
    first.onAfterShadow();assert.equal(first.geometry.drawRange.count,6);
    const attr=first.geometry.attributes[joints?'aJoint':'aPart'];
    assert.equal(attr.getX(last*4),last);
    parts[last].position.y=.25;
    draw(last-.5,last+.5);
    assert.equal(lit()[pose][last*16+13],.25);
    if(!joints)assert.equal(lit().uInk.length,capacity*8);
    draw(-1,100);
    assert.equal(batches.reduce((n,b)=>n+b.geometry.drawRange.count,0),parts.length*6);
    undo();
    assert.ok(parts.every(mesh=>mesh.visible&&mesh.layers.mask===1));
  }
  assert.equal(keys.size,4);
});

test('reused CAD vertex streams retain their active programs, caster split and original picking targets',()=>{
  const {scene,lens,parts,draw}=fixture(false,true);
  for(const [i,mesh] of parts.entries()){
    mesh.geometry.setAttribute('aOcclusion',new T.BufferAttribute(new Int8Array(16),4));
    mesh.material=mesh.material.clone();
    mesh.material.customProgramCacheKey=()=>i<3?'rm27-cad-finish':'rm27-cad-finish-occlusion';
    mesh.castShadow=i===0;
  }
  const undo=batchMatchJoints(scene,false,lens,1024);
  draw(-1,6);
  const batches=scene.children.filter(c=>c.name==='JointBatch');
  assert.equal(batches.length,2);
  assert.notEqual(batches[0].material.customProgramCacheKey(),batches[1].material.customProgramCacheKey());
  assert.deepEqual(batches.map(b=>Math.min(b.geometry.drawRange.count,b.geometry.index.count)),[18,18]);
  batches[0].onBeforeShadow();assert.equal(batches[0].geometry.drawRange.count,6);
  batches[0].onAfterShadow();
  const ray=new T.Raycaster(new T.Vector3(.99,.01,0),new T.Vector3(0,0,-1));
  assert.deepEqual(ray.intersectObject(scene).map(hit=>hit.object),[parts[1]]);
  parts[1].visible=false;draw(-1,6);
  assert.equal(batches[0].geometry.drawRange.count,12);
  assert.equal(ray.intersectObject(scene).length,0);
  undo();
  assert.equal(parts[1].visible,false);
  assert.ok(parts.every(mesh=>mesh.layers.mask===1));
});

test('named link batches retain independent power tints and optical probe visibility',()=>{
  const {scene,lens,parts,draw}=fixture(false,true);
  const a=new T.MeshStandardMaterial({name:'Steel'}),b=a.clone();
  a.customProgramCacheKey=b.customProgramCacheKey=()=>'rm27-part-2-occlusion';
  for(const [i,mesh] of parts.entries()){
    mesh.material=i<3?a:b;
    mesh.geometry.deleteAttribute('color');
    mesh.geometry.setAttribute('aOcclusion',new T.BufferAttribute(new Int8Array(16),4));
  }
  const undo=batchMatchJoints(scene,false,lens,1024);
  draw(-1,6);
  const batches=scene.children.filter(c=>c.name==='JointBatch');
  assert.equal(batches.length,2);
  assert.ok(parts.every(m=>m.visible&&m.layers.mask===0));
  a.color.setScalar(.32);
  assert.equal(batches[0].material.color.r,.32);
  assert.equal(batches[1].material.color.r,1);
  parts[1].position.y=.6;
  draw(-1,1.5);
  assert.equal(recorder(batches[0].material,96)().uPose[16+13],Math.fround(.6));
  assert.equal(batches[1].geometry.drawRange.count,0);
  undo();
  assert.ok(parts.every(mesh=>mesh.visible&&mesh.layers.mask===1));
});

test('one source material keeps separate batches with and without baked occlusion attributes',()=>{
  const {scene,lens,parts,draw}=fixture(false,true);
  parts[0].material.customProgramCacheKey=()=>'rm27-cad-finish';
  for(const mesh of parts.slice(3))mesh.geometry.setAttribute('aOcclusion',new T.BufferAttribute(new Int8Array(16),4));
  const undo=batchMatchJoints(scene,false,lens,1024);
  draw(-1,6);
  const batches=scene.children.filter(c=>c.name==='JointBatch');
  assert.deepEqual(batches.map(b=>b.geometry.hasAttribute('aOcclusion')),[false,true]);
  assert.deepEqual(batches.map(b=>b.geometry.index.count),[18,18]);
  undo();
});

test('hardware uploads only addressed slots and reuses typed views on camera cuts',()=>{
  const {scene,lens,parts,draw}=fixture();
  const restore=batchMobileHardware(scene,lens,new Set());
  const batch=scene.getObjectByName('MobileHardware'),upload=recorder(batch.material);
  draw(-1,2.5);
  const short=upload();
  assert.equal(short.uHardware.byteLength+short.uInk.byteLength,3*(16+8)*4);
  parts[5].position.y=.4;
  draw(4.5,6);
  const far=upload();
  assert.equal(far.uHardware.length,6*16);
  assert.equal(far.uInk.length,6*8);
  assert.equal(far.uHardware[5*16+13],Math.fround(.4));
  draw(-1,2.5);
  assert.equal(upload().uHardware,short.uHardware);
  assert.equal(upload().uInk,short.uInk);
  restore();
});

test('off-camera hardware still supplies the last caster matrix while paint follows the lens',()=>{
  const {scene,lens,parts,draw}=fixture(true);
  const restore=batchMobileHardware(scene,lens,new Set(),true);
  const batch=scene.getObjectByName('MobileHardware'),lit=recorder(batch.material),depth=recorder(batch.customDepthMaterial);
  draw(-1,.5);
  assert.equal(lit().uInk.length,8);
  assert.equal(depth().uHardware[5*16+12],5);
  parts[5].visible=false;draw(-1,.5);
  assert.equal(depth().uHardware.length,5*16);
  parts[5].visible=true;draw(4.5,6);
  assert.equal(lit().uInk.length,6*8);
  assert.equal(depth().uHardware[5*16+12],5);
  restore();
});

test('a joint reappears in the original shader slot with its current transform',()=>{
  const {scene,lens,parts,draw}=fixture(false,true);
  const restore=batchMatchJoints(scene,false,lens);
  const batch=scene.getObjectByName('JointBatch'),upload=recorder(batch.material);
  draw(-1,.5);assert.equal(upload().uPose.length,16);
  draw(7,8);assert.equal(batch.geometry.drawRange.count,0);
  parts[5].position.y=.3;
  draw(4.5,6);assert.equal(upload().uPose[5*16+13],Math.fround(.3));
  assert.equal(batch.geometry.drawRange.count,6);
  restore();
});

test('separate LOD changes avoid uploading a large unchanged middle span, including queued updates',()=>{
  const {scene,lens,parts,draw}=fixture();
  parts[2].geometry=new T.PlaneGeometry(.1,.1,64,64);
  const restore=batchMobileHardware(scene,lens,new Set());
  const batch=scene.getObjectByName('MobileHardware'),index=batch.geometry.index;
  draw(-1,6);
  const gpu=index.array.slice();
  index.clearUpdateRanges();
  for(const id of [0,5,1]){
    const g=parts[id].geometry.clone();
    g.index.array.reverse();
    parts[id].geometry=g;
    if(id!==0)draw(-1,6);
  }
  assert.equal(index.updateRanges.length,2);
  assert.equal(index.updateRanges.reduce((n,r)=>n+r.count,0),18);
  for(const {start,count} of index.updateRanges)gpu.set(index.array.subarray(start,start+count),start);
  assert.deepEqual(gpu,index.array);
  restore();
});
