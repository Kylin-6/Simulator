const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {bindFoldSuspension,wheelChannels}=require('../frontend/src/robotRig.ts');
const {robot_designs}=require('../config/rules.json');
const {build}=require('./tunnel_trio/models.mjs');
const {buildOrigin}=require('./tunnel_trio/origin.mjs');
const refs={ORIGIN:buildOrigin,NJUST:()=>build(2)};
test('sampled four-wheel rigs follow each suspension stroke without accumulating offsets',async()=>{
 for(const model of [2734,2736,2737,2738,2775,2776]){
  const d=robot_designs[model],url=d.asset,data=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
  const asset=cloneForTeam(prepareRobotScene(scene,url,false),'red'),fold=bindFoldingOmni(asset);
  const wheels=[0,1,2,3].map(i=>asset.getObjectByName('Wheel_'+i));
  const apply=bindFoldSuspension(asset,wheels),channels=wheelChannels(asset,wheels);
  for(const p of [0,.5,1,.5,0]){
   for(const rise of [[.018,.018,.018,.018],[.004,.012,-.008,.021]]){
    fold(p);
    apply(d.suspension_rest_m,k=>d.suspension_rest_m-rise[k]);
    asset.position.y=-.018;
    asset.updateMatrixWorld(true);
    wheels.forEach((wheel,i)=>{
      const height=new T.Box3().setFromObject(wheel,true).min.y;
      const expected=rise[channels[i].channel]-.018;
      assert(Math.abs(height-expected)<.0002,model+' fold '+p+' wheel '+i+' bottom '+height+' vs '+expected);
    });
   }
  }
 }
},{timeout:60000});
test('ORIGIN keeps both rendered tyres on their own tread while preserving jump clearance',async()=>{
 const url='/assets/rm27/ORIGIN.glb',data=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
 const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
 const asset=cloneForTeam(prepareRobotScene(scene,url,false),'red'),fold=bindFoldingOmni(asset);
 const wheels=[1,0].map(i=>asset.getObjectByName('Wheel_'+i));
 const position=new T.Vector3(),rotation=new T.Quaternion();
 const court={width:28,height:15,floor_slope_deg:0,terrain:[]};
 const loaded={wheel_loads_n:[110,110]},airborne={wheel_loads_n:[0,0]};
 const check=(p,lengths,old,now,expected)=>{
   fold(p,lengths,0,undefined,false,{court,position,rotation,old,now});
   asset.position.copy(position);asset.quaternion.copy(rotation);asset.updateMatrixWorld(true);
   for(const [i,wheel] of wheels.entries()){
     const low=new T.Box3().setFromObject(wheel,true).min.y;
     assert(Math.abs(low-expected[i])<.0002,`wheel ${i} fold ${p} low ${low} vs ${expected[i]}`);
   }
 };
 // The gallery has no terrain sampler. Check actual tyre vertices against
 // the display floor, including the full stroke and the tunnel transition.
 const {legMotion}=require('../frontend/src/player/showMotion.ts');
 const model=require('../player/catalog.json')['drive/models'].models[2735];
 for(const action of ['', '轮腿伸缩','普通跳','大跳','过洞收展']){
   for(let i=0;i<=100;i++){
     const phase=i/100,{length,hip,lift}=legMotion(model,{action,phase});
     fold(action==='过洞收展'?phase:0,[length,length],hip);
     asset.position.y=lift;
     asset.updateMatrixWorld(true);
     for(const wheel of wheels){
       const low=new T.Box3().setFromObject(wheel,true).min.y;
       const flying=action.endsWith('跳')&&phase>.34&&phase<.66;
       assert(flying?low>0:Math.abs(low)<.0002,`${action} phase ${phase} low ${low}`);
     }
   }
 }
 // Frame zero can still carry the free spring length on one or both sides.
 const free=model.leg_nominal_m;
 check(0,[free,free],airborne,airborne,[0,0]);
 check(0,[free,.125],airborne,loaded,[0,0]);
 position.y=.25;
 check(0,[free,free],airborne,airborne,[.18,.18]);
 // Between two compressed samples a linear leg can overshoot a cubic body.
 position.y=.012;
 check(0,[.148,.131],loaded,loaded,[0,0]);
 position.y=.24;
 check(0,[.13,.13],airborne,airborne,[.235,.235]);
 position.y=-.003;
 for(const p of [.1,.25,.5,.75,1])check(p,[.125,.125],loaded,loaded,[0,0]);
 position.y=0;
 court.terrain.push({x:13,y:7.29,w:2,h:.18,kind:'step',elevation:.009});
 check(0,[.125,.125],loaded,loaded,[.009,0]);
 // A vertical face higher than the axle is not a supporting floor.
 court.terrain[0].elevation=.2;
 check(0,[.125,.125],loaded,loaded,[0,0]);
});
for(const [id,make] of Object.entries(refs))test(id+' fold and return to balance',async()=>{
 const url='/assets/rm27/'+id+'.glb',data=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
 const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
 const ref=make(),source=prepareRobotScene(scene,url,false);
 for(const team of ['red','blue']){
  const asset=cloneForTeam(source,team),fold=bindFoldingOmni(asset);
  const node=n=>asset.getObjectByName(n);
  const world=o=>o.getWorldPosition(new T.Vector3());
  assert(node('OpticalCenter')&&node('LightBarMain'));
  for(let j=0;j<=300;j++){
    const p=1-Math.abs(j-150)/150;
    const a=Math.sin(j*.12),e=.11*Math.cos(j*.2);
    node('Turret').rotation.y=a;node('GunPitch').rotation.z=e;
    fold(p);asset.updateMatrixWorld(true);
    ref.pose({yaw:a,pitch:e,fold:p});
    // The trial joystick adds a neutral elevation. The game supplies absolute pitch.
    ref.root.getObjectByName('Pitch').rotation.z=e*(1-p);
    ref.root.updateMatrixWorld(true);
    const points=id==='ORIGIN'?['LegR_Shank','LegL_Shank','LegR_Thigh_Piston','LegL_Thigh_Strut','Wheel_0','Wheel_1','RightPlate','LeftPlate']:['Sight','OpticFrame','Fork0','Fork3'];
    for(const name of points){
      const diff=world(node(name)).distanceTo(world(ref.root.getObjectByName(name)));
      assert(diff<.00001,name+' '+p+' '+diff);
    }
    if(j%30===0){
      for(const side of [-.11,0,.11]){
        const light=node('LightBarMain'),dir=new T.Vector3(1,0,0).transformDirection(light.matrixWorld);
        const from=light.localToWorld(new T.Vector3(0,0,side)).addScaledVector(dir,.5);
        const hit=new T.Raycaster(from,dir.negate(),0,.501).intersectObject(asset,true)[0];
        // The exposed leg crosses the end of the side light at low stance.
        // It must remain physically separated from the lens.
        if(hit?.object.name!==light.name){
          assert.equal(id,'ORIGIN');
          assert(hit?.object.parent.name.startsWith('LegR_'));
          assert(hit.distance<.5);
        }
      }
    }
    if(p===1)assert(new T.Box3().setFromObject(asset,true).max.y<.25)
  }
 }
})

for(const slot of [2734,2735])test(slot+' fixed pitch motor, four-bar and gooseneck stay coupled',async()=>{
 const d=robot_designs[slot],url=d.asset;
 const hardware=require('../player/catalog.json')['drive/models'].models[slot];
 assert.deepEqual(d.pitch_limits_rad,hardware.pitch_limits_rad);
 const [lo,hi]=d.pitch_limits_rad;
 if(slot===2735){
  const trial=buildOrigin();
  assert.deepEqual([lo,hi],[-9.5*Math.PI/180,35*Math.PI/180]);
  for(const limit of [lo,hi]){
   trial.pose({pitch:limit*2});
   assert.equal(trial.root.getObjectByName('Pitch').rotation.z,limit);
  }
 }
 const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
 const asset=cloneForTeam(prepareRobotScene(scene,url,false),'red'),fold=bindFoldingOmni(asset);
 const get=n=>asset.getObjectByName(n),yaw=get('Turret'),pitch=get('GunPitch');
 const guide=get('Gooseneck'),rod=get('PitchCoupler'),crank=get('PitchCrank'),shaft=get('PitchOutput');
 const motor=get(slot===2735?'Pitch4310':'PitchMG4010E'),housing=motor.quaternion.clone();
 if(slot===2734){
  assert.equal(motor.userData.model,'MG4010E-i10');
  const drive=get('YawMG4010E')
  assert.equal(drive.userData.model,motor.userData.model)
  assert(Math.abs(drive.position.x+.1125)<1e-8)
  assert.equal(motor.parent,yaw)
  assert(Math.abs(pitch.position.distanceTo(crank.position)-.040)<1e-7)
  assert(Math.abs(rod.position.length()-.020)<1e-7)
  assert.equal(get('FeedSleeve').parent,get('Chassis'))
  assert.equal(get('FeedRound0').parent,pitch)
  assert.deepEqual([lo,hi],[-9.5*Math.PI/180,35*Math.PI/180]);
 }
 const yawMotor=get(slot===2735?'Yaw4310':'YawMG4010E');
 assert(yawMotor.position.x<0&&yawMotor.position.z===0);
 assert.equal(guide.parent,yaw);
 assert.equal(rod.parent,crank);
 const rounds=get('FeedRounds').children;
 assert.equal(rounds.length,10);
 assert.equal(get('FeedSpacers').parent,guide);
 assert.equal(get('FrontSpacers').parent,get('FeedSpacers'));
 assert.equal(get('FeedRound0').parent,pitch);
 assert(Math.abs(pitch.position.distanceTo(crank.position)-.040)<1e-7)
 assert(Math.abs(rod.position.length()-.020)<1e-7)
 assert.equal(get('UpperSlide').parent,pitch)
 assert.equal(get('LowerSlide').parent,pitch)
 if(slot===2735){
  const pan=get('OriginYawPan')
  const sheet=pan.children.find(o=>o.material.name==='Carbon')
  const p=sheet.geometry.attributes.position
  let count=0
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    assert(x<=.062001)
    if(x>.025){
      const r=Math.hypot(x,z)
      assert(r<=.062001)
      if(Math.abs(r-.062)<.000001)count++
    }
  }
  assert(count>40)
  assert.equal(get('OriginReceiver').parent,pitch)
  assert(Math.abs(get('OriginReceiver').position.x-.058)<1e-7)
 }
 assert(!get('HeadStatus'));
 const end=pitch.position.clone().sub(crank.position);
 end.z=0;
 const inputPin=rod.position.clone();
 assert.equal(get('PitchOutput').parent,pitch);
 assert.equal(motor.parent,yaw);
 assert.equal(yawMotor.parent,get('Chassis'));
 assert.equal(get('YawOutput').parent,yaw);
 if(slot===2735){
  assert.equal(get('UW01Level').position.z,0);
  assert(get('UW01Level').position.x<-.174);
  // The solid extension ahead of the four slots screens the feed from
  // the camera side, even when the pitch linkage is at either stop.
  for(const angle of [lo,0,hi]){
   pitch.rotation.z=angle;
   fold(0);
   asset.updateMatrixWorld(true);
   const dir=new T.Vector3(0,0,1).transformDirection(yaw.matrixWorld);
   for(const x of [-.012,0,.006])for(const y of [.016,.035,.060]){
    const eye=get('OriginShell').localToWorld(new T.Vector3(x,y,-.18));
    const hit=new T.Raycaster(eye,dir).intersectObject(yaw,true)[0];
    assert.equal(hit?.object.parent.name,'OriginElectronics');
    assert(yaw.worldToLocal(hit.point).z<-.093);
   }
  }
 }
 for(let j=0;j<=72;j++){
  yaw.rotation.y=j*Math.PI/12;
  pitch.rotation.z=lo+(hi-lo)*j/72;
  fold(j%2===0?0:j/72);
  asset.updateMatrixWorld(true);
  assert(Math.abs(get('YawMotorPulley').rotation.z-yaw.rotation.y)<1e-6);
  assert(motor.quaternion.angleTo(housing)<1e-6);
  assert(shaft.localToWorld(inputPin.clone()).distanceTo(rod.localToWorld(end.clone()))<1e-6);
  const pin=guide.worldToLocal(get('LauncherInlet').getWorldPosition(new T.Vector3()));
  {
   // The national assembly pivots at the exit, only the last ball pitches.
   const mouth=guide.worldToLocal(get('FeedRound0').getWorldPosition(new T.Vector3()))
   assert(pin.distanceTo(mouth)<1e-7)
   const points=[mouth,...rounds.map(ball=>ball.position)]
   for(let i=1;i<points.length;i++){
    const gap=points[i-1].distanceTo(points[i])
    assert(gap>=.0168&&gap<.018, 'centres '+gap)
   }
  }
  const bottom=guide.localToWorld(new T.Vector3(0,-.014,0));
  assert(bottom.distanceTo(get('ChassisOutlet').localToWorld(new T.Vector3(0,-.014,0)))<1e-6);
 }
});
