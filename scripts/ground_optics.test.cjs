const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {bindGroundOptics,rideLens}=require('../frontend/src/groundOptics.ts');
const {bindBalancePitch}=require('../frontend/src/balancePitch.ts');
const {bindBalanceFall}=require('../frontend/src/balanceFall.ts');
const {legRig,poseLegs}=require('../frontend/src/robotRig.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {batchRigidMeshes}=require('../frontend/src/rigidMeshes.ts');
const {finishRobot}=require('../frontend/src/robotFinish.ts');
const {tdtOptics,tdtEye}=require('../frontend/src/tdt.ts');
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
  const frame={time:0,arena:{width:28,height:15,terrain:[],floor_slope_deg:0}};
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
test('TDT low sight rides major yaw and steers once while trim and bore move independently',async()=>{
  const d=designs[2774],asset=await load(d.asset),root=new T.Group();
  root.add(asset);
  const get=n=>asset.getObjectByName(n),optic=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
  const turret=get('Turret'),pitch=get('GunPitch'),aim=.48,major=.25;
  assert.ok(turret.getObjectByName('RearBay')&&turret.getObjectByName('Dome'));
  assert.equal(get('TdtSightYaw').parent,turret);
  for(const h of [-6,-3.13,-1,0,.7,3.13,6,12])for(const t of [0,.12,.6,1])for(const p of [...d.pitch_limits_rad,0]){
    root.rotation.y=-h;turret.rotation.y=h-aim;pitch.rotation.z=p;
    fold(t,undefined,undefined,major-aim);optic.steer(h-aim,p);
    const r={heading:h,aim,tdt_major_yaw:major,pitch:p,transform_progress:t,muzzle_reach_m:d.muzzle_reach_m};
    const pose=optic.sample(r,h-aim,p),reference=tdtOptics(r);
    check(pose,get('OpticalCenter'));close(pose.position,reference.eye);
    close(pose.direction,reference.direction);close(pose.muzzle,reference.muzzle);
    assert.equal(get('TdtSightPitch').rotation.z,0);
    close(pose.forward,v(Math.cos(aim),0,Math.sin(aim)));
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
      close(pose.forward,v(1,0,0).applyAxisAngle(v(0,1,0),total).applyQuaternion(asset.quaternion));
    }
  }
});
test('ORIGIN VT03 rides the barrel roof and the pilot sees from its recessed glass',async()=>{
  const d=designs[2735],asset=await load(d.asset),get=n=>asset.getObjectByName(n);
  const head=get('GunPitch'),tx=get('VT03'),eye=get('OpticalCenter'),optic=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
  assert.equal(tx.parent,head);assert.equal(eye.parent,tx);
  close(tx.position,v(.081495,.0195,0));close(eye.position,v(.073602,.0139504,0));
  const chassis=[];asset.traverse(o=>{if(o.isMesh&&!get('Turret').getObjectById(o.id))chassis.push(o)});
  for(const p of [0,.25,.5,.75,1])for(const angle of [0,...d.pitch_limits_rad]){
    for(let i=0;i<24;i++){
      const yaw=i*Math.PI/12;
      get('Turret').rotation.y=yaw;head.rotation.z=angle;fold(p);asset.updateMatrixWorld(true);
      const pose=optic.sample({},yaw,angle);
      check(pose,head,v(.155097,.0334504,0));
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
        const glass=get('GunPitch_Lens');glass.geometry.computeBoundingBox();
        check(pose,glass,glass.geometry.boundingBox.getCenter(v()));
      }
    }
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
    poseHeavyFrame(rig,{time:0,arena:{width:28,height:15,terrain:[]}},null,r,r,1,yaw,pitch,false);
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
test('Legacy hero elevator and engineer arm lenses survive production mesh batching',async()=>{
  for(const id of [101,201]){
    const url='/assets/robot-'+id+'-spec2026v4.glb',source=await load(url);
    const glass=source.getObjectByName(id===101?'VisionGlass':'VtmLens').position.clone();
    const asset=finishRobot(source,url,batchRigidMeshes),optic=bindGroundOptics(asset);
    for(const [i,angles] of attitudes.entries()){
      asset.rotation.set(...angles);
      if(id===101){
        asset.getObjectByName('GunElevator').position.y=-.265*i/4;
        asset.getObjectByName('Turret').rotation.y=i*.22;
        const pitch=asset.getObjectByName('GunPitch');pitch.rotation.z=i*.1;
        check(optic.sample({role:'hero'},0,0),pitch,glass.clone());
      }else{
        const arm=i%2,prefix=arm?'Aux_':'';
        asset.getObjectByName(prefix+'ArmSlew').rotation.y=i*.44;
        check(optic.sample({role:'engineer',unit_pickup:{arm}},0,0),asset.getObjectByName(prefix+'ArmCamera'),glass.clone());
      }
    }
  }
});
