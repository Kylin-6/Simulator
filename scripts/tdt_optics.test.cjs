const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {tdtEye,tdtOptics,tdtLockOrigins,bindTdtSightMask,tdtClearRadius}=require('../frontend/src/tdt.ts');
const d=require('../config/rules.json').robot_designs['2774'];
const v=()=>new T.Vector3();
test('TDT radar stays beside the rear bay on a continuous pedestal through roll',async()=>{
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',d.asset));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const turret=scene.getObjectByName('Turret'),dome=scene.getObjectByName('Dome'),mount=scene.getObjectByName('DomeMount');
  assert.equal(dome.parent,turret);assert.equal(mount.parent,dome);
  scene.updateMatrixWorld(true);
  // F009 and the F991/F992 stationary shot, 960 x 540. Camera parameters
  // are fitted to wheels and armour by tdt_fit.py, independently of the dome.
  const glass=dome.localToWorld(v().set(0,.003,0)).multiplyScalar(1000);
  for(const [a,e,distance,cx,focal,observed] of [[1.050,.201,1334.237,472.642,938.447,432],[.569,.249,873.279,446.358,741.654,464.5]]){
    const depth=glass.x*Math.sin(a)+glass.z*Math.cos(a);
    const scale=focal/(distance-depth*Math.cos(e)-glass.y*Math.sin(e));
    const u=cx+scale*(glass.x*Math.cos(a)-glass.z*Math.sin(a));
    assert.ok(Math.abs(u-observed)<9);
  }
  const bounds=node=>new T.Box3().setFromObject(node,true);
  const gap=bounds(dome).min.x-bounds(scene.getObjectByName('Roof')).max.x;
  assert.ok(Math.abs(gap-.001)<1e-7);
  // Sample both seats, then check that the web spans the full distance
  // between them, including the middle where two struts would leave a gap.
  const height=(part,x,y,z,dy)=>new T.Raycaster(v().set(x,y,z).multiplyScalar(.001),v().set(0,dy,0))
    .intersectObjects(part.children.filter(o=>o.isMesh),false)[0].point.y;
  for(let x=78;x<=142;x+=8){
    for(const z of [73,89,99])assert.ok(Math.abs(height(turret,x,170,z,-1)-height(mount,x,120,z,1))<1e-7);
    for(const z of [111,129,151])assert.ok(Math.abs(height(dome,x,170,z,1)-height(mount,x,207,z,-1))<1e-7);
    for(let y=140;y<=188;y+=4){
      const ray=new T.Raycaster(v().set(x,y,210).multiplyScalar(.001),v().set(0,0,-1));
      assert.ok(ray.intersectObject(mount,true).length>0);
    }
  }
  const fold=bindFoldingOmni(scene);
  for(let i=0;i<=48;i++){
    turret.rotation.y=Math.PI;fold(i/48);scene.updateMatrixWorld(true);
    const relative=turret.worldToLocal(dome.getWorldPosition(v()));
    assert.ok(relative.distanceTo(v().set(.110,.073,.129))<1e-7);
  }
});
test('TDT feed connects bay, roll, trim and launcher with eight rounds in the slotted guide',async()=>{
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',d.asset));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const frame=scene.getObjectByName('TdtFeedChain'),balls=scene.getObjectByName('TdtFeedBalls');
  assert.equal(frame.parent,scene.getObjectByName('TrimYaw'));
  assert.equal(balls.parent,frame);assert.equal(balls.children.length,1);
  const surface=balls.children[0],vertices=surface.geometry.getAttribute('position');
  const route=new T.CatmullRomCurve3([[0,17,18],[0,17,36],[-7,18,48],[-17,24,52],
    [-27,38,54],[-32,60,54],[-27,84,54],[-18,96,54],[-12,99,54],[-6,100,52],[-1.6,100,48],[0,100,42]]
    .map(p=>v().set(...p)));
  const centres=Array.from({length:8},(_,i)=>route.getPointAt((i+.5)/8).multiplyScalar(.001));
  const radius=.0084; // 17 mm category in season2027.rs
  const samples=centres.map(()=>0);
  for(let i=0;i<vertices.count;i++){
    const point=v().fromBufferAttribute(vertices,i);
    const j=centres.findIndex(c=>Math.abs(c.distanceTo(point)-radius)<1e-7);
    assert.ok(j>=0);samples[j]++;
  }
  assert.ok(samples.every(n=>n>40));
  for(let i=1;i<centres.length;i++)assert.ok(centres[i].distanceTo(centres[i-1])>2*radius);
  const fold=bindFoldingOmni(scene);
  const get=name=>scene.getObjectByName(name);
  // Check the actual tube rims in the GLB before testing their moving frames.
  for(const [name,r,...ends] of [
    ['TdtBayOutlet',11,[-126,84,0],[-103,52,0]],
    ['TdtRollChute',10,[-64,0,0],[176,76,0]],
    ['TdtFeedThroat',10,[0,0,0],[0,17,18]],
    ['TdtLauncherInlet',10,[0,0,37],[6,10,0]]
  ]){
    const pos=get(name).children.find(m=>m.material.name==='Gunmetal').geometry.attributes.position;
    for(const end of ends){
      const centre=v().set(...end).multiplyScalar(.001);
      let rim=0;
      for(let j=0;j<pos.count;j++){
        if(Math.abs(v().fromBufferAttribute(pos,j).distanceTo(centre)-r*.001)<1e-7)rim++;
      }
      assert.ok(rim>=12,name+' rim '+end);
    }
  }
  const joint=(a,x,b,y,gap=0)=>{
    const point=(name,p)=>get(name).localToWorld(v().set(...p).multiplyScalar(.001));
    assert.ok(Math.abs(point(a,x).distanceTo(point(b,y))-gap*.001)<1e-7,a+' / '+b);
  };
  for(let angle=-10;angle<=35;angle++)for(const pose of [0,.25,.72,1]){
    get('Turret').rotation.y=.4;
    get('GunPitch').rotation.z=angle*Math.PI/180;
    fold(pose,undefined,undefined,.3);scene.updateMatrixWorld(true);
    joint('TdtBayOutlet',[-103,52,0],'TdtRollChute',[-64,0,0],1);
    joint('TdtRollChute',[176,76,0],'TdtFeedThroat',[0,0,0]);
    joint('TdtFeedThroat',[0,17,18],'TdtFeedChain',[0,17,18]);
    joint('TdtFeedChain',[0,100,42],'TdtLauncherInlet',[0,0,37],5);
    joint('TdtLauncherInlet',[6,10,0],'TdtRollerMount0',[0,0,0],17);
  }
  for(const [i,centre] of centres.entries()){
    const axis=route.getTangentAt((i+.5)/8);
    const side=axis.clone().cross(centre.clone().setZ(0).sub(v().set(0,.059,0))).normalize();
    const radial=side.clone().cross(axis);
    for(const k of [-1,1]){
      const rayAt=point=>new T.Raycaster(frame.localToWorld(point.clone().addScaledVector(side,.014*k)),
        side.clone().multiplyScalar(-k).transformDirection(frame.matrixWorld)).intersectObject(frame,true)[0];
      assert.ok(rayAt(centre).object===surface,'slot '+i+' side '+k);
      assert.equal(rayAt(centre.clone().addScaledVector(radial,.009)).object.material.name,'Carbon');
    }
  }
});
test('TDT annotated low lens, physical bore and self-occlusion before the pilot visibility mask',async()=>{
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',d.asset));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  // The marked screenshot used the review rig. The fitted CAD wheels
  // change its framing. Check the actual exported eye against the same rig.
  const {root:review}=require('./tunnel_trio/models.mjs').build(1);
  const eyeOf=root=>root.getObjectByName('OpticalCenter').getWorldPosition(v());
  assert.ok(eyeOf(scene).distanceTo(eyeOf(review))<1e-6);
  const bounds=new T.Box3().setFromObject(review),size=bounds.getSize(v()),center=bounds.getCenter(v());
  const lens=new T.PerspectiveCamera(33,1.6,.05,45);
  lens.position.set(0,1.68,9.35/1.6);lens.lookAt(0,.69,0);lens.setViewOffset(1440,900,0,900*.017,1440,900);
  lens.updateMatrixWorld(true);
  const marked=v().set(.0565,.123+.0625*Math.cos(Math.PI/12)+.006*Math.sin(Math.PI/12),
    -.251+.0625*Math.sin(Math.PI/12)-.006*Math.cos(Math.PI/12));
  assert.ok(tdtEye.distanceTo(v().set(.0565,.207,-.220))<1e-9);
  // The upper plane of Fig. 3-25 bounds the entire yaw sweep. At each
  // vertex the worst horizontal projection is its distance to the yaw axis.
  const normalY=Math.sin(Math.PI/12),normalR=Math.cos(Math.PI/12);
  const upper=.123+.009*normalY-(.251+.009*normalR)+.048/(normalR-normalY*Math.tan(Math.PI/6));
  let margin=Infinity,top=-Infinity;
  scene.getObjectByName('VT03').traverse(o=>{
    if(!o.isMesh)return;
    const pos=o.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      const a=v().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);
      margin=Math.min(margin,a.y-Math.hypot(a.x,a.z)-upper);
      top=Math.max(top,a.y);
    }
  });
  assert.ok(margin>.001, 'VT03 upper sector clearance '+margin);
  assert.ok(top<.248487577, 'VT03 folded height '+top);
  const at=marked.clone().sub(center.setY(bounds.min.y)).multiplyScalar(1.09*1.8/Math.max(...size))
    .applyAxisAngle(v().set(0,1,0),-2.31).add(v().set(0,.006,0)).project(lens);
  assert.ok(Math.hypot((1+at.x)*426-487,(1-at.y)*266-306)<5);
  const turret=scene.getObjectByName('Turret'),pitch=scene.getObjectByName('GunPitch');
  const rollers=pitch.children.filter(o=>o.name.startsWith('TdtRollerMount'));
  assert.equal(rollers.length,3);
  const offsets=rollers.map((mount,i)=>{
    const wheel=mount.getObjectByName('TdtFriction'+i);
    assert.ok(wheel.children.some(o=>o.isMesh));
    return wheel.position.clone().applyQuaternion(mount.quaternion);
  });
  for(const [i,r] of offsets.entries()){
    assert.ok(Math.abs(r.angleTo(offsets[(i+1)%3])-2*Math.PI/3)<1e-6);
  }
  const fold=bindFoldingOmni(scene);
  const link=scene.getObjectByName('TdtPitchLink'),output=scene.getObjectByName('TdtPitchOutput');
  const motor=scene.getObjectByName('Tdt4310'),camera=scene.getObjectByName('VT03');
  assert.equal(link.parent.parent,motor);
  const trim=scene.getObjectByName('TrimYaw');
  assert.equal(scene.getObjectByName('Tdt6020Rotor').parent,trim);
  assert.equal(scene.getObjectByName('Tdt6020Stator').parent,scene.getObjectByName('OutputYoke'));
  const yoke=scene.getObjectByName('OutputYoke'),stator=scene.getObjectByName('Tdt6020Stator');
  const tube=scene.getObjectByName('TdtRollTube'),loom=scene.getObjectByName('TdtRollLoom');
  assert.equal(tube.parent,yoke);
  assert.equal(loom.parent,yoke);
  assert.ok(Math.abs(stator.position.y-.030)<1e-7);
  assert.ok(Math.abs(trim.position.y-stator.position.y-.046)<1e-7);
  assert.ok(Math.abs(trim.position.y+pitch.position.y+.186-d.muzzle_z_m)<1e-7);
  assert.ok(trim.worldToLocal(link.getWorldPosition(v())).z<0);
  const roll=scene.getObjectByName('Roll'),input=scene.getObjectByName('TdtRollInput');
  const driveBody=scene.getObjectByName('TdtRoll4310');
  assert.equal(scene.getObjectByName('TdtRollOutput').parent,roll);
  assert.equal(driveBody.parent.parent,turret);
  assert.equal(scene.getObjectByName('TdtRollBelt').parent,driveBody.parent);
  const axis=v().set(0,0,1).applyQuaternion(driveBody.quaternion);
  assert.ok(axis.distanceTo(v().set(1,0,0))<1e-7);
  const harness=scene.getObjectByName('TdtGimbalFeed');
  assert.equal(harness.children.length,1); // bindTdtLoom deforms the entire bundle together.
  const feed=harness.children[0];
  const positions=feed.geometry.getAttribute('position');
  const rest=positions.clone();
  for(const fine of [.4,-.6,0]){
    turret.rotation.y=0;pitch.rotation.z=0;fold(0,undefined,undefined,fine);
    let fixed=0,moving=0;
    for(let i=0;i<rest.count;i++){
      const p=v().fromBufferAttribute(rest,i);
      if(p.y<.01)fixed++;
      else if(p.y>.082){moving++;p.applyAxisAngle(v().set(0,1,0),fine);}
      else continue;
      assert.ok(p.distanceTo(v().fromBufferAttribute(positions,i))<1e-7);
    }
    assert.ok(fixed&&moving);
  }
  for(let i=0;i<=48;i++){
    turret.rotation.y=0;pitch.rotation.z=d.pitch_limits_rad[1];fold(i/48);
    if(i/48>=.33)assert.ok(Math.abs(pitch.rotation.z-d.pitch_limits_rad[0])<1e-8);
    assert.ok(Math.abs(input.rotation.x-2*roll.rotation.x)<1e-8);
  }
  fold(1);
  scene.updateMatrixWorld(true);
  assert.ok(link.getWorldPosition(v()).y<motor.getWorldPosition(v()).y);
  assert.equal(camera.getObjectByName('OpticalCenter').parent,camera);
  assert.ok(new T.Box3().setFromObject(camera,true).min.y>marked.y);
  assert.ok(Math.abs(d.pitch_limits_rad[0]+10*Math.PI/180)<1e-12);
  for(let i=-10;i<=35;i++){
    turret.rotation.y=0;pitch.rotation.z=i*Math.PI/180;fold(0);
    scene.updateMatrixWorld(true);
    const end=link.localToWorld(v().set(.003,.066,0));
    assert.ok(end.distanceTo(output.localToWorld(link.position.clone()))<1e-7);
    assert.ok(Math.abs(output.rotation.z-pitch.rotation.z)<1e-8);
  }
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
  const detector=new Group(),shell=new MeshStandardMaterial();
  detector.name='MuzzleSpeedModule';
  detector.add(new Mesh(undefined,shell));
  own.add(detector);
  const before=material.onBeforeCompile;
  const uniform={value:0},undo=bindTdtSightMask(own,uniform);
  assert.equal(shell.onBeforeCompile,before);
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
