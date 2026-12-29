const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {bindGroundOptics,groundNear,rideLens}=require('../frontend/src/groundOptics.ts');
const {bindBalancePitch}=require('../frontend/src/balancePitch.ts');
const {bindBalanceFall}=require('../frontend/src/balanceFall.ts');
const {legRig,poseLegs}=require('../frontend/src/robotRig.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {tdtOptics,tdtEye}=require('../frontend/src/tdt.ts');
const {sentryFine,sentryTrack}=require('../frontend/src/sentryYaw.ts');
const {bindHeavyConcept,heavyUnit,poseHeavyFrame}=require('../frontend/src/heavyConcept.ts');
const {robot_designs:designs}=require('../config/rules.json');
const v=(...xyz)=>new T.Vector3(...xyz);
async function load(url){
  const loader=new GLTFLoader();
  loader.register(()=>({name:'geometryOnly',loadTexture:async()=>new T.Texture()}));
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
  const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
  return scene;
}
function close(a,b,msg=''){
  assert.ok(a.distanceTo(b)<1e-6,msg+' '+a.toArray()+' vs '+b.toArray());
}
const attitudes=[[0,0,0],[.4,-.7,-.3],[1.64,.65,.14],[-2.8,-3,1.1],[0,0,0]];
function check(pose,axis,offset=v()){
  const camera=new T.PerspectiveCamera();
  rideLens(camera,pose);
  close(camera.position,axis.localToWorld(offset),axis.name);
  close(camera.getWorldDirection(v()),v(1,0,0).transformDirection(axis.matrixWorld),'forward');
  close(camera.up,v(0,1,0).transformDirection(axis.matrixWorld),'up');
}
test('305 CAD neck and camera stay on the same rigid body across a fall, rise and backwards seek',async()=>{
  const url='/assets/rm27/balance.glb',asset=await load(url),root=new T.Group();
  root.add(asset);bindBalancePitch(asset);
  const get=n=>asset.getObjectByName(n),lens=bindGroundOptics(asset);
  const wheels=[get('Wheel_0'),get('Wheel_1')],legs=legRig(asset);
  const fall=bindBalanceFall(url,asset,legs,wheels);
  assert.ok(fall);assert.equal(get('BalanceNeck').parent,get('Turret'));
  assert.equal(get('Turret_CAD').parent,get('GunPitch'));
  const frame={time:0,court:{width:28,height:15,terrain:[],floor_slope_deg:0}};
  let old;
  for(const [i,angles] of attitudes.entries()){
    const r={alive:true,powered:i===0||i>2,self_righting:i===3,quaternion:[0,0,0,1]};
    root.position.set(1,.01,2);root.rotation.set(...angles);
    const q=root.quaternion.clone();
    get('Turret').rotation.y=i*.26;get('GunPitch').rotation.z=-.25+.16*i;
    poseLegs(legs,[.2,.2],wheels,.05*i);
    frame.time=i===4?0:i*.05;
    fall(root,{frame,previous:null,generation:'test'},r,old??r,1);
    assert.ok(q.angleTo(root.quaternion)<1e-6);
    assert.equal(get('GunPitch').rotation.z,-.25+.16*i);
    assert.ok(asset.position.length()<1e-8);
    check(lens.sample(r,0,0),get('GunPitch_CAD'),v(.123662,.0475504,0));
    old=r;
  }
});
for(const id of [2773,2774])test('Dual yaw follows, reverses and seeks with a stable bore '+id,async()=>{
  const d=designs[id],asset=await load(d.asset),fold=bindFoldingOmni(asset),optic=bindGroundOptics(asset);
  const get=name=>asset.getObjectByName(name),turret=get('Turret'),head=get('GunPitch');
  const minor=get(id===2773?'SmallYaw':'TrimYaw'),limit=id===2773?Math.PI/18:.16;
  const at=seconds=>sentryTrack(id,seconds/5);
  assert.ok(at(.18).fine>.06);
  assert.ok(at(.74).fine>.1&&at(1.4).fine<.01&&at(1.56).fine<-.05);
  const sample=seconds=>{
    const {yaw,fine}=at(seconds);
    turret.rotation.y=yaw;head.rotation.z=.1;
    fold(0,undefined,undefined,fine);optic.steer(yaw,.1);
    assert.ok(Math.abs(minor.rotation.y)<=limit+1e-9);
    assert.ok(Math.abs(turret.rotation.y+minor.rotation.y-yaw)<1e-8);
    const pose=optic.sample(d,yaw,.1);
    close(pose.direction,v(Math.cos(yaw)*Math.cos(.1),Math.sin(.1),-Math.sin(yaw)*Math.cos(.1)));
    return pose.position.clone();
  };
  const saved=sample(1.56);
  for(let i=0;i<=100;i++)sample(i/20);
  close(saved,sample(1.56));
  const frame=(aim,fine)=>({model_slot:id,heading:0,aim,
    ...id===2773?{a234_trim_yaw:fine}:{tdt_major_yaw:(aim-fine+2*Math.PI)%(2*Math.PI)}});
  const a=frame(2*Math.PI-.04,.1),b=frame(.03,-.06);
  assert.ok(Math.abs(sentryFine(a,b,.5)+.02)<1e-8);
  assert.ok(Math.abs(sentryFine(a,b,.2)-sentryFine(b,a,.8))<1e-8);
  turret.rotation.y=.4;head.rotation.z=0;fold(1,undefined,undefined,.12);
  assert.ok(Math.abs(minor.rotation.y+(id===2773?10:13)*Math.PI/180)<1e-8);
});
test('TDT low sight is rigid on major yaw while trim and bore move independently',async()=>{
  const d=designs[2774],asset=await load(d.asset),root=new T.Group();
  root.add(asset);
  const get=n=>asset.getObjectByName(n),optic=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
  const turret=get('Turret'),pitch=get('GunPitch'),aim=.48,major=.25;
  assert.ok(turret.getObjectByName('RearBay')&&turret.getObjectByName('Dome'));
  assert.equal(get('TdtSightYaw').parent,turret);
  const lensOffset=get('VT03').worldToLocal(get('OpticalCenter').getWorldPosition(v()));
  for(const h of [-6,-3.13,-1,0,.7,3.13,6,12])for(const t of [0,.12,.6,1])for(const p of [...d.pitch_limits_rad,0]){
    root.rotation.y=-h;turret.rotation.y=h-aim;pitch.rotation.z=p;
    fold(t,undefined,undefined,major-aim);optic.steer(h-aim,p);
    const r={heading:h,aim,tdt_major_yaw:major,pitch:p,transform_progress:t,muzzle_reach_m:d.muzzle_reach_m};
    const pose=optic.sample(r,h-aim,p),reference=tdtOptics(r);
    check(pose,get('OpticalCenter'));close(pose.position,reference.eye);
    close(pose.direction,reference.direction);close(pose.muzzle,reference.muzzle);
    assert.equal(get('TdtSightPitch').rotation.z,0);
    assert.equal(get('TdtSightYaw').rotation.y,0);
    close(pose.forward,v(1,0,0).transformDirection(turret.matrixWorld));
    check(pose,get('VT03'),lensOffset.clone());
    if(!t){
      // With world yaw held, a full chassis spin must not drag the eye around.
      close(pose.position,tdtEye.clone().applyAxisAngle(v(0,1,0),-major));
      close(v(1,0,0).transformDirection(turret.matrixWorld),v(Math.cos(major),0,Math.sin(major)));
      close(pose.direction,v(Math.cos(aim)*Math.cos(p),Math.sin(p),Math.sin(aim)*Math.cos(p)));
      assert.ok(Math.abs(get('TrimYaw').rotation.y-(major-aim))<1e-8);
    }
  }
});
test('TDT offsets turn about the bearing, including legacy assets and a moving, tilted chassis',async()=>{
  const d=designs[2774],scene=await load(d.asset);
  for(const mode of ['mounted','chassis','missing']){
    const asset=scene.clone(),get=n=>asset.getObjectByName(n),pan=get('TdtSightYaw'),turret=get('Turret');
    if(mode==='chassis')get('Chassis').attach(pan);
    if(mode==='missing')pan.removeFromParent();
    const lens=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
    asset.rotation.set(.1,.32,-.15);
    asset.position.set(-3,.4,1.7);
    const center=turret.getWorldPosition(v()),up=v(0,1,0).applyQuaternion(asset.quaternion);
    const neutral=asset.localToWorld(tdtEye.clone()).sub(center);
    for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2,2*Math.PI]){
      const fine=.19,total=yaw+fine;
      turret.rotation.y=total;get('GunPitch').rotation.z=.14;
      fold(0,undefined,undefined,fine);lens.steer(total,.14);
      const pose=lens.sample({},total,.14);
      close(turret.getWorldPosition(v()),center);
      close(pose.position,neutral.clone().applyAxisAngle(up,yaw).add(center));
      close(pose.forward,v(1,0,0).applyAxisAngle(v(0,1,0),yaw).applyQuaternion(asset.quaternion));
    }
  }
});
test('NJUST camera and simulated sight share the moving VT03 through a tunnel and back',async()=>{
  const d=designs[2734],asset=await load(d.asset),get=n=>asset.getObjectByName(n);
  const pitch=get('GunPitch'),eye=get('OpticalCenter'),fold=bindFoldingOmni(asset),optic=bindGroundOptics(asset);
  assert.equal(eye.parent.name,'VT03');
  assert.equal(eye.parent.parent,get('Sight'));
  assert.equal(get('Sight').parent,pitch);
  const rows=fs.readFileSync(path.join(__dirname,'../simulation/src/njust_eye.in'),'utf8');
  const table=JSON.parse(rows.trim().replace(/,\s*\]$/,']'));
  const count=table.length-1;
  assert.equal(count,get('Chassis').userData.foldTracks.find(([key])=>key==='Sight')[1].length/7-1);
  asset.position.set(1,.01,2);asset.rotation.set(...attitudes[1]);
  for(let i=0;i<=4*count;i++){
    const u=2*count-Math.abs(i-2*count),p=u/(2*count),at=Math.floor(u/2);
    const yaw=.4,pitchAngle=d.pitch_limits_rad[1];
    get('Turret').rotation.y=yaw;pitch.rotation.z=pitchAngle;fold(p);
    const pose=optic.sample({muzzle_reach_m:d.muzzle_reach_m},yaw,pitchAngle);
    const [x,y,z]=table[at].map((a,j)=>u%2?(a+table[at+1][j])/2:a);
    check(pose,eye);check(pose,pitch,v(x,z,y));
    close(pose.forward,pose.direction);
  }
});
test('ORIGIN gas springs stay extended throughout the tunnel track after death',async()=>{
  const d=designs[2735],asset=await load(d.asset),fold=bindFoldingOmni(asset);
  const cad=asset.getObjectByName('Robot'),data=cad.userData.originLeg;
  const hip=(typeof data==='string'?JSON.parse(data):data).hip_height_m;
  for(const progress of [0,.1,.5,1]){
    fold(progress,[d.leg_max_m,d.leg_max_m],0,undefined,true);
    for(const name of ['Wheel_0','Wheel_1']){
      const {x,y}=asset.getObjectByName(name).position;
      assert.ok(Math.abs(Math.hypot(x,hip-y)*cad.scale.x-d.leg_max_m)<1e-6);
    }
  }
});
test('released hips roll out without pushing the chassis above its support rollers',async()=>{
  const court={width:28,height:15,terrain:[],floor_slope_deg:0};
  for(const [model,url] of [[305,designs[305].asset],[305,'/assets/rm27/balance-three.glb'],[2735,designs[2735].asset]]){
    const asset=await load(url),root=new T.Group(),get=n=>asset.getObjectByName(n);
    root.add(asset);
    const wheels=[get('Wheel_0'),get('Wheel_1')],rig=legRig(asset);
    const fall=bindBalanceFall(url,asset,rig,wheels),fold=bindFoldingOmni(asset);
    const r={model_slot:model,alive:false,powered:false,quaternion:[0,0,0,1],grounded:true};
    const legs=[designs[model].leg_max_m,designs[model].leg_max_m];
    assert.ok(fall);
    for(const time of [0,.1,1.5,.1]){
      // An extended knee with an interpolated hip angle must not become a jack.
      root.position.y=model===305?-.1382:-.0894;
      if(model===305)poseLegs(rig,legs,wheels,0);
      else fold(0,legs,0,undefined,true);
      const y=root.position.y;
      fall(root,{frame:{time,court},generation:'release'},r,r,1);
      assert.ok(root.position.y-y<.003,url);
      root.updateMatrixWorld(true);
      for(const wheel of wheels){
        assert.ok(wheel.getWorldPosition(v()).x<-.3,url);
        assert.ok(Math.abs(new T.Box3().setFromObject(wheel,true).min.y)<.001,url);
      }
      const base=get(model===305?'Chassis_CAD':'FrontLeftCaster');
      assert.ok(Math.abs(new T.Box3().setFromObject(base,true).min.y)<.001,url);
    }
  }
});
test('ORIGIN retains the displayed wheel position at power loss mid-fold and accepts free swing',async()=>{
  const d=designs[2735],asset=await load(d.asset),fold=bindFoldingOmni(asset);
  const wheel=asset.getObjectByName('Wheel_0'),old={alive:true,legs:[.125,.125]};
  for(const progress of [.1,.28,.5,1]){
    fold(progress,old.legs);
    const before=wheel.getWorldPosition(v());
    fold(progress,old.legs,0,undefined,true,{old,alpha:0});
    close(wheel.getWorldPosition(v()),before);
    const legs=[d.leg_max_m,d.leg_max_m];
    fold(progress,legs,0,undefined,true);
    const start=wheel.getWorldPosition(v());
    fold(progress,legs,.1,undefined,true);
    assert.ok(Math.abs(start.distanceTo(wheel.getWorldPosition(v()))-2*d.leg_max_m*Math.sin(.05))<1e-6);
  }
});
test('ORIGIN keeps the first visible barrel surface from the reticle to the bottom of the phone view',async()=>{
  const asset=await load(designs[2735].asset),head=asset.getObjectByName('GunPitch');
  const lens=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
  const camera=new T.PerspectiveCamera(64,1280/582,groundNear({role:'infantry',model_slot:2735}),160);
  assert.equal(groundNear({role:'sentry'}),.01);
  assert.equal(groundNear({role:'infantry',model_slot:305}),.1);
  assert.equal(groundNear(),.1);
  for(const p of [0,.5,1,0])for(const angle of [0,...designs[2735].pitch_limits_rad]){
    head.rotation.z=angle;fold(p);asset.updateMatrixWorld(true);
    rideLens(camera,lens.sample({},0,angle));camera.updateMatrixWorld();
    const ray=new T.Raycaster();
    for(const y of [0,-.2,-.5,-.75,-.99]){
      ray.setFromCamera(new T.Vector2(0,y),camera);
      const hit=ray.intersectObject(head)[0];
      if(y===0){assert.equal(hit,undefined);continue;}
      assert.ok(hit);
      const depth=-hit.point.applyMatrix4(camera.matrixWorldInverse).z;
      assert.ok(depth>camera.near&&depth<.1,JSON.stringify({p,angle,y,depth}));
    }
  }
});
test('ORIGIN VT03 rides the roller deck and the pilot sees from its recessed glass',async()=>{
  const d=designs[2735],asset=await load(d.asset),get=n=>asset.getObjectByName(n);
  const head=get('GunPitch'),tx=get('VT03'),eye=get('OpticalCenter'),optic=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
  assert.equal(tx.parent,head);assert.equal(eye.parent,tx);
  close(tx.position,v(-.0283525,.0205,0));close(eye.position,v(.073602,.0139504,0));
  const chassis=[];asset.traverse(o=>{if(o.isMesh&&!get('Turret').getObjectById(o.id))chassis.push(o)});
  for(const p of [0,.25,.5,.75,1])for(const angle of [0,...d.pitch_limits_rad]){
    for(let i=0;i<24;i++){
      const yaw=i*Math.PI/12;
      get('Turret').rotation.y=yaw;head.rotation.z=angle;fold(p);asset.updateMatrixWorld(true);
      const pose=optic.sample({},yaw,angle);
      check(pose,head,v(.0452495,.0344504,0));
      // Probe the glass clear of both the centre coating and the radial seams.
      const from=eye.localToWorld(v(.02,.00465,.001));
      const hit=new T.Raycaster(from,pose.forward.clone().negate(),0,.03).intersectObject(tx)[0];
      assert.ok(hit&&Math.abs(hit.distance-.02)<1e-6,JSON.stringify({p,angle,yaw,distance:hit?.distance}));
      assert.equal(new T.Raycaster(pose.position,pose.forward,.1,1).intersectObjects(chassis,false).length,0);
    }
  }
  const height=new T.Box3().setFromObject(asset,true).max.y;
  assert.ok(height<=d.folded_height_m&&d.folded_height_m-height<1e-6&&height<.25);
});
test('Folded and raised infantry and sentry shots use the lens in the posed rig',async()=>{
  for(const id of [2733,2734,2735,2771,2773]){
    const asset=await load(id===2771?'/assets/rm27/robot-2771-spec2027.glb':designs[id].asset),get=n=>asset.getObjectByName(n);
    const optic=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
    for(const [i,angles] of attitudes.entries()){
      asset.rotation.set(...angles);get('Turret').rotation.y=.4;get('GunPitch').rotation.z=.1;
      fold([0,.35,.75,1,0][i]);
      const pose=optic.sample({},.4,.1);
      if(id===2734||id===2735)check(pose,get('OpticalCenter'));
      if(id===2733)check(pose,get('GunPitch_CAD'),v(.1495245,.0326504,-.00099934));
      if(id===2771)check(pose,get('GunPitch_CAD'),v(.123662,.0475504,0));
      if(id===2773){
        const vt=get('VT03Inverted'),head=get('GunPitch');
        assert.equal(vt.parent,head);
        check(pose,head,v(.190117,.0072496,.0451285));
        vt.updateWorldMatrix(true,false);
        vt.geometry.computeBoundingBox();
        const {min,max}=vt.geometry.boundingBox;
        assert.ok(min.z>get('Bore').position.z);
        assert.ok(Math.abs(max.y-.0212)<1e-6&&Math.abs(min.y+.01635)<1e-6);
        const from=pose.position.clone().addScaledVector(pose.forward,.02);
        const hit=new T.Raycaster(from,pose.forward.clone().negate()).intersectObject(vt)[0];
        assert.ok(hit&&hit.point.distanceTo(pose.position)<.00002);
      }
    }
  }
});
test('heavy steering stops on the sight ray and horizon leveling preserves the lens',async()=>{
  const asset=await load('/assets/robot-heavy-concept.glb'),rig=bindHeavyConcept(asset,heavyUnit());
  const optics=bindGroundOptics(asset),cam=new T.PerspectiveCamera();
  const frame=time=>({time,court:{width:28,height:15,terrain:[]}});
  for(const launcher of ['locked','fitted'])for(const hz of [30,60,120]){
    const r={role:'heavy',alive:true,team:'red',model_slot:2711,x:0,y:0,z:0,arm_mode:'stow',
      launcher,ammo:1,carried_units:0,muzzle_height_m:.64,muzzle_reach_m:.3};
    for(let i=0;i<=hz;i++){
      const t=i/hz,yaw=Math.min(1.5,4.5*t)-1.5*t,pitch=.04*Math.sin(t*12);
      asset.rotation.set(.12*Math.sin(t*10),-1.5*t,0);
      poseHeavyFrame(rig,frame(t),i?frame(t-1/hz):null,r,r,1,yaw,pitch,true);
      const pose=optics.sample(r,yaw,pitch);
      const ray=v(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),-Math.cos(pitch)*Math.sin(yaw)).applyQuaternion(asset.quaternion);
      rideLens(cam,pose,undefined,true);
      close(cam.position,pose.position);
      close(cam.getWorldDirection(v()),ray);
      assert.ok(Math.abs(v(1,0,0).applyQuaternion(cam.quaternion).y)<1e-6);
    }
  }
});
test('H01 returns from the bay to the requested sight without snapping the VT03 or wrist',async()=>{
  const asset=await load('/assets/robot-heavy-concept.glb'),rig=bindHeavyConcept(asset,heavyUnit());
  const optics=bindGroundOptics(asset),end=asset.getObjectByName('HCEndPitch');
  const frame=time=>({time,court:{width:28,height:15,terrain:[]},assemblies:{red:time===0
    ?{stage:'unloading',operation_progress:.5,unload_step:1}:{stage:'idle'}}});
  const job={role:'heavy',alive:true,team:'red',model_slot:2711,x:0,y:0,z:0,arm_mode:'assembly',
    launcher:'locked',ammo:1,carried_units:1,last_raw_zones:['red_assembly']};
  const free={...job,arm_mode:'stow',carried_units:0};
  const angles=()=>[rig.yaw.rotation.y,rig.shoulder.rotation.z,end.rotation.z,
    asset.getObjectByName('HCInputRoll').rotation.x,asset.getObjectByName('HCWristPitch').rotation.z,rig.tool.rotation.x];
  for(const hz of [30,60,120]){
    poseHeavyFrame(rig,frame(0),null,job,job,1,0,0,true);
    let last=angles();
    const aim=last[0]+2.91;
    for(let i=1;i<=hz;i++){
      poseHeavyFrame(rig,frame(i/hz),frame((i-1)/hz),free,i===1?job:free,1,aim,0,true);
      const next=angles();
      for(const [j,a] of next.entries()){
        const d=a-last[j];
        assert.ok(Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))*hz<=.75*Math.PI/.32+1e-6);
      }
      last=next;
      check(optics.sample(free,aim,0),end,v(.113,.063,0));
    }
    close(optics.sample(free,aim,0).forward,v(Math.cos(aim),0,-Math.sin(aim)));
  }
});
test('H01 quick connector carries the lens before and after fitting; 2712 mast moves independently',async()=>{
  const asset=await load('/assets/robot-heavy-concept.glb'),rig=bindHeavyConcept(asset,heavyUnit());
  const quick=bindGroundOptics(asset);
  const mast=await load('/assets/robot-heavy-dual.glb'),optic=bindGroundOptics(mast);
  for(const [i,angles] of attitudes.entries()){
    asset.rotation.set(...angles);mast.rotation.set(...angles);
    const r={role:'heavy',alive:true,team:'red',model_slot:2711,x:0,y:0,z:0,arm_mode:'stow',
      launcher:i<2?'locked':'fitted',ammo:1,carried_units:0,muzzle_height_m:.64,muzzle_reach_m:.3};
    const yaw=.3*i,pitch=.15*i;
    poseHeavyFrame(rig,{time:0,court:{width:28,height:15,terrain:[]}},null,r,r,1,yaw,pitch,false);
    check(quick.sample(r,yaw,pitch),asset.getObjectByName('HCEndPitch'),v(.113,.063,0));
    const arm=mast.getObjectByName('LeftJ1'),waist=mast.getObjectByName('Waist');
    arm.rotation.x=i;waist.rotation.y=-i;
    optic.steer(yaw,pitch);
    const a=optic.sample(r,yaw,pitch);
    check(a,mast.getObjectByName('OpticalCenter'));
    const pos=a.position.clone(),forward=a.forward.clone();
    assert.equal(waist.rotation.y,-i);assert.equal(arm.rotation.x,i);
    arm.rotation.x+=.31;waist.rotation.y-=1;
    const b=optic.sample(r,yaw,pitch);
    close(pos,b.position);close(forward,b.forward);
    assert.equal(mast.getObjectByName('MastYaw').rotation.y,yaw);
    assert.equal(mast.getObjectByName('MastPitch').rotation.z,pitch);
  }
});

test('sentry cockpit retains the rig and follows the optical frame through death and inversion',async()=>{
  for(const id of [2771,2773,2774,2775,2776]){
    const d=designs[id],asset=await load(d.asset),root=new T.Group();
    root.add(asset);
    const lens=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
    const cam=new T.PerspectiveCamera(64,16/9,.01,160);
    const glass=asset.getObjectByName('VisionGlass');
    lens.cockpit(true);
    if(id===2771)assert.equal(glass.visible,false);
    fold(.6,undefined,undefined,0);lens.steer(0,0);
    rideLens(cam,lens.sample({...d,alive:true},0,0));
    const origin=cam.position.clone(),forward=cam.getWorldDirection(v()),up=cam.up.clone();
    for(const angle of [-.4,-Math.PI/2,-Math.PI,-2*Math.PI]){
      root.position.set(angle,.3,1);
      root.rotation.set(.23,.47,angle);
      rideLens(cam,lens.sample({...d,alive:false},0,0));
      close(cam.position,root.localToWorld(origin.clone()));
      close(cam.getWorldDirection(v()),forward.clone().applyQuaternion(root.quaternion));
      close(cam.up,up.clone().applyQuaternion(root.quaternion));
      for(const name of ['Chassis','Turret','GunPitch'])assert.ok(asset.getObjectByName(name).visible);
    }
    lens.cockpit(false);
    if(id===2771)assert.equal(glass.visible,true);
  }
});
