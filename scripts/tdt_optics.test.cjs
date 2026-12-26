const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {tdtEye,tdtOptics,tdtLockOrigins,bindTdtSightMask,tdtClearRadius}=require('../frontend/src/tdt.ts');
const d=require('../config/rules.json').robot_designs['2774'];
const v=()=>new T.Vector3();
test('TDT annotated low lens, physical bore and self-occlusion before the pilot visibility mask',async()=>{
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',d.asset));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const bounds=new T.Box3().setFromObject(scene),size=bounds.getSize(v()),center=bounds.getCenter(v());
  const lens=new T.PerspectiveCamera(33,1.6,.05,45);
  lens.position.set(0,1.68,9.35/1.6);lens.lookAt(0,.69,0);lens.setViewOffset(1440,900,0,900*.017,1440,900);
  lens.updateMatrixWorld(true);
  const marked=v().set(.0565,.123+.0625*Math.cos(Math.PI/12)+.006*Math.sin(Math.PI/12),
    -.251+.0625*Math.sin(Math.PI/12)-.006*Math.cos(Math.PI/12));
  assert.ok(tdtEye.distanceTo(marked.clone().setY(marked.y+.010))<1e-9);
  const at=marked.sub(center.setY(bounds.min.y)).multiplyScalar(1.09*1.8/Math.max(...size))
    .applyAxisAngle(v().set(0,1,0),-2.31).add(v().set(0,.006,0)).project(lens);
  assert.ok(Math.hypot((1+at.x)*426-487,(1-at.y)*266-306)<5);
  const turret=scene.getObjectByName('Turret'),pitch=scene.getObjectByName('GunPitch');
  const fold=bindFoldingOmni(scene);
  assert.ok(Math.abs(d.pitch_limits_rad[1]-35*Math.PI/180)<1e-12);
  turret.rotation.y=0;pitch.rotation.z=d.pitch_limits_rad[1];fold(0);
  const height=new T.Box3().setFromObject(scene,true).max.y;
  assert.ok(height<=d.extended_m[2]&&d.extended_m[2]-height<1e-6);
  assert.ok(Math.abs(pitch.rotation.z-d.pitch_limits_rad[1])<1e-12);
  const body=new T.Group();body.add(scene);
  assert.equal(tdtLockOrigins({model_slot:2773}),undefined);
  let count=0,maxError=0;
  for(const heading of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    body.rotation.y=-heading;
    for(const yaw of [-2.5,0,.4,2.7])for(const e of [...d.pitch_limits_rad,0])for(const f of [0,.1,.3,.55,.8,1]){
      turret.rotation.y=-yaw;pitch.rotation.z=e;fold(f);body.updateMatrixWorld(true);
      const r={x:1,y:2,z:.1,model_slot:d.slot,heading,aim:yaw+heading,pitch:e,muzzle_reach_m:d.muzzle_reach_m,
        transform_progress:f,quaternion:[0,0,Math.sin(heading/2),Math.cos(heading/2)]};
      const o=tdtOptics(r),p=pitch.localToWorld(v().set(r.muzzle_reach_m,.010,0));
      const axis=v().set(1,0,0).transformDirection(pitch.matrixWorld);
      maxError=Math.max(maxError,p.distanceTo(o.muzzle),axis.distanceTo(o.direction));
      const lens=scene.getObjectByName('OpticalCenter').getWorldPosition(v());
      assert.ok(o.eye.distanceTo(lens)<1e-8);
      const origin=tdtLockOrigins(r);
      assert.ok(v().set(origin.eye[0]-1,origin.eye[2]-.1,origin.eye[1]-2).distanceTo(o.eye)<1e-8);
      count++;
    }
  }
  assert.ok(maxError<1e-6,String(maxError));
  body.rotation.y=0;body.updateMatrixWorld(true);
  const meshes=[];scene.traverse(o=>{if(o.isMesh&&!turret.getObjectById(o.id))meshes.push(o);});
  let blocked=0,tests=0;
  for(const elev of [...d.pitch_limits_rad,0])for(let a=0;a<360;a+=15){
    const t=a*Math.PI/180;
    const {eye}=tdtOptics({heading:0,aim:t,pitch:elev});
    const ray=new T.Raycaster(eye,v().set(Math.cos(t),0,Math.sin(t)),.01,1);
    if(ray.intersectObjects(meshes,false).length)blocked++;
    tests++;
  }
  assert.equal(blocked,0);
  console.log({count,maxError,blocked,tests});
});
test('local TDT material mask is reversible, per instance and narrower than the view to the front wheel',()=>{
  const {Group,Mesh,MeshStandardMaterial}=T;
  const own=new Group(),material=new MeshStandardMaterial(),other=material.clone();
  own.add(new Mesh(undefined,material),new Mesh(undefined,material));
  const before=material.onBeforeCompile;
  const uniform={value:0},undo=bindTdtSightMask(own,uniform);
  const shader={fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
  material.onBeforeCompile(shader,{});
  assert.equal(other.onBeforeCompile,before);
  assert.equal(shader.uniforms.tdtClear,uniform);
  assert.equal(shader.fragmentShader.split('uniform float tdtClear;').length,2);
  assert.ok(shader.fragmentShader.includes('if(rim<=threshold)discard;'));
  uniform.value=tdtClearRadius;
  assert.ok(2*tdtClearRadius<(tdtEye.y-2*d.wheel_radius_m)/(.216-tdtEye.x));
  undo();
  assert.equal(material.onBeforeCompile,before);
});
