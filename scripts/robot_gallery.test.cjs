const {test}=require('node:test');
const assert=require('node:assert/strict');
const {robotNotes}=require('../frontend/src/player/robotNotes.ts');
const {clipsFor,createPose,samplePose,shortcuts,travel,legMotion}=require('../frontend/src/player/showMotion.ts');
const catalog=require('../player/catalog.json')['drive/models'];
const ids=catalog.seasons['2027'].legal_models;
test('hangar lights keep turning between cues and respect reduced motion',()=>{
  const cue=require('../frontend/src/player/hangarLightCue.ts').lightCue();
  for(let i=0;i<90;i++)cue.advance(.02,0,0,false);
  const turn=cue.turn;
  for(let i=0;i<1500;i++)cue.advance(.02,0,0,false);
  assert.ok(cue.running&&cue.energy===0&&cue.turn>turn);
  cue.advance(.02,1,0,false);
  assert.ok(cue.running&&cue.energy>0);
  cue.advance(.02,1,.5,false);
  assert.equal(cue.lift,1);
  cue.advance(.02,1,0,false);
  assert.ok(cue.seat<.05&&cue.lift===0);
  cue.advance(.02,1,1,true);
  assert.ok(!cue.running&&cue.energy===0);
});
test('ore operations finish once, remain inspectable and allow direct control',()=>{
  const {oreSteps}=require('../frontend/src/player/showMotion.ts');
  for(const [id,labels] of [[2711,['取矿','兑矿']],[2712,['双臂取矿','四级兑矿']]]){
    const clips=clipsFor(catalog.models[id]);
    assert.deepEqual(clips.slice(0,2).map(c=>c.label),labels);
    for(const clip of clips.slice(0,2)){
      const pose=createPose();
      pose.play(clip);
      for(let i=0;i<45;i++)pose.update(1/60);
      const hold=pose.position;
      pose.set(clip,hold,false);
      assert.equal(pose.update(.05),false);
      assert.equal(pose.position,hold);
      pose.play(clip);
      for(let i=0;i<700;i++)pose.update(1/60);
      assert.equal(pose.position,1);
      assert.equal(pose.update(.05),false);
      assert.equal(oreSteps[clip.label].at(-1)[1],clip.duration);
      pose.play(clip);assert.equal(pose.position,0);
    }
  }
});
for(const id of [305,2771])test('head exchange keeps the chassis and returns to the same pitch datum '+id,async()=>{
  const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
  const {prepareRobotScene}=require('../frontend/src/customModels.ts');
  const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
  const {bindHeadSwap}=require('../frontend/src/player/headSwap.ts');
  const {installFeedLight}=require('../frontend/src/feedLight.ts');
  const {gimbals}=require('../frontend/src/player/formation.ts');
  assert.equal(gimbals[2735],undefined);
  async function load(asset){
    const data=require('node:fs').readFileSync(require('node:path').join(__dirname,'../frontend/public',asset));
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
    return cloneForTeam(prepareRobotScene(scene,asset,false),'blue');
  }
  const robot=await load(gimbals[id].base),alternate=await load(gimbals[id].alternate);
  installFeedLight(robot);
  const a=robot.getObjectByName('GunPitch'),b=alternate.getObjectByName('GunPitch');
  const wheel=robot.getObjectByName('Wheel_0'),rest=wheel.position.clone(),pivot=a.position.clone();
  const swap=bindHeadSwap(robot,alternate,false);
  swap.attach();
  a.rotation.z=.2;
  let separated=false,last=a.position.clone();
  for(let i=0;i<120;i++){
    const moving=swap.update(true,.016,false,i*.21);
    assert.ok(wheel.position.equals(rest));
    assert.ok(a.position.distanceTo(last)<.015);
    if(a.visible&&b.visible&&Math.abs(a.position.z-b.position.z)>.25)separated=true;
    assert.ok(a.visible||b.visible);
    last.copy(a.position);
    if(!moving)break;
  }
  assert.ok(separated&&!a.visible&&b.visible);
  assert.equal(a.parent,null);
  assert.ok(b.parent&&swap.muzzle);
  assert.ok(b.position.equals(pivot)&&b.quaternion.equals(a.quaternion));
  assert.equal(b.getObjectByName('GunPitch_CAD').userData.friction_wheels,3);
  assert.ok(b.getObjectByName('FeedFluorescence').visible);
  for(let i=0;i<30;i++)swap.update(false,.016,false,0);
  const mid=b.position.clone();
  swap.update(true,.016,false,0);
  assert.ok(mid.distanceTo(b.position)<.015);
  assert.equal(swap.update(false,0,true,0),false);
  assert.ok(a.visible&&!b.visible&&a.position.equals(pivot));
  assert.equal(b.parent,null);
  swap.detach();
  assert.equal(b.parent,null);
});
test('every playable robot has a sourced dossier and independently adjustable mechanisms',()=>{
  assert.deepEqual(Object.keys(robotNotes).map(Number),[...ids].sort((a,b)=>a-b));
  for(const id of ids){
    const model=catalog.models[id],clips=clipsFor(model);
    const [name,history,guide,source]=robotNotes[id];
    assert.ok(name&&history&&guide&&source[0]&&new URL(source[1]).protocol==='https:');
    assert.ok(clips.length>1);
    assert.equal(new Set(clips.map(c=>c.label)).size,clips.length);
    const pose=createPose(),clock={};
    assert.equal(shortcuts(clips).length,3);
    assert.equal(pose.clock.action,'');
    clips.forEach(clip=>{
      samplePose(clock,clip,.5);
      assert.equal(clock.action,clip.label);
      assert.equal(clock.phase,.5);
      assert.equal(clock.current,clip.at+clip.duration/2);
      const range=travel(clip);
      pose.set(clip,range.stop,true);
      for(let j=0;j<90;j++)pose.update(.02);
      const stopped={...pose.clock};
      assert.equal(pose.update(5),false);
      assert.deepEqual(pose.clock,stopped);
      pose.set(clip,range.min,false);
      pose.set(clip,range.stop,false);
      assert.deepEqual(pose.clock,stopped);
      for(let i=0;i<=100;i++){
        pose.set(clip,range.min+(1-range.min)*i/100,false);
        assert.ok(pose.clock.phase>=0&&pose.clock.phase<1);
        if(model.leg_type){
          const frame=legMotion(model,pose.clock);
          assert.ok(Object.values(frame).every(Number.isFinite));
          assert.ok(frame.length>=model.leg_min_m-1e-8&&frame.length<=model.leg_max_m+1e-8);
        }
      }
    });
    pose.set(undefined,0,false);
    assert.deepEqual(pose.clock,{current:0,action:'',phase:0});
  }
});

for(const id of [305,2733,2734,2735,2736,2737,2738,2771,2773,2774,2775,2776])test('prepared drives keep shaft centres during rotation '+id,async()=>{
  const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
  const {prepareRobotScene}=require('../frontend/src/customModels.ts');
  const {bindLauncherRollers}=require('../frontend/src/robotRig.ts');
  const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
  const {Vector3}=require('three');
  const count=root=>{
    let total=0;
    root.traverse(n=>{if(n.isMesh)total+=n.geometry.index?.count??n.geometry.attributes.position.count;});
    return total;
  };

    const url=catalog.models[id].asset;
    const data=require('node:fs').readFileSync(require('node:path').join(__dirname,'../frontend/public',url));
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
    const before=count(scene.getObjectByName('GunPitch'));
    const root=prepareRobotScene(scene,url,false);
    const get=name=>{const node=root.getObjectByName(name);assert.ok(node,id+' '+name);return node;};
    if(id===2774)assert.equal(count(get('GunPitch')),before);
    const drive=bindLauncherRollers(root);
    const wheels=id===2774?[0,1,2].map(i=>get('TdtFriction'+i))
      :id===2734?[get('DriveLeft'),get('DriveRight')]
      :id===2735?[get('OriginLeftRoller'),get('OriginRightRoller')]
      :[get('LeftRoller'),get('RightRoller')];
    const point=wheel=>wheel.localToWorld(new Vector3());
    if((id===2736||id===2775)&&root.getObjectByName('TaurusCameraPlate')){
      const parts=require('./rm26/taurusCad.json');
      const indices=(...ids)=>ids.reduce((n,id)=>n+Buffer.from(parts['head_'+id][2],'base64').length/2,0);
      for(const [i,wheel] of wheels.entries()){
        assert.ok(wheel.position.distanceTo(new Vector3(.066,0,i?.036:-.036))<1e-8);
        assert.equal(wheel.parent,get('GunPitch'));
        assert.equal(count(wheel),i?indices(42,43):indices(44,45));
      }
      assert.equal(count(get('Launcher3508Motors')),indices(41,110,92,93));
    }else if(id!==2774){
      const donor=require('../frontend/src/launcher3508.json');
      const verify=(mesh,ref)=>{
        for(const key of ['position','normal','color','index']){
          const a=(key==='index'?mesh.geometry.index:mesh.geometry.attributes[key]).array;
          assert.equal(Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64')===ref[key],true,id+' '+key);
        }
        for(const [k,v] of Object.entries(ref.material))assert.equal(mesh.material[k],v);
      };
      verify(wheels[0],donor.left);
      verify(wheels[1],donor.right);
      assert.ok(Math.abs(wheels[0].position.distanceTo(wheels[1].position)-.0735)<1e-8);
      const motor=get('Launcher3508Motors');
      verify(motor,donor.motors);
      if(id===305||id===2771){
        // Replace exactly the two stock wheel solids and both end covers.
        const original=2*912+1632;
        assert.equal(count(get('GunPitch')),before-original+count(motor)+count(wheels[0])+count(wheels[1]));
      }
      for(const wheel of wheels){
        const p=wheel.geometry.attributes.position;
        const y=[],ring=[];
        for(let i=0;i<p.count;i++){
          const r=Math.hypot(p.getX(i),p.getZ(i));
          y.push(p.getY(i));
          if(r>.022)ring.push([r,p.getY(i)]);
        }
        assert.ok(Math.abs(Math.min(...y)+.0115)<.0005&&Math.abs(Math.max(...y)-.0319)<.0005);
        assert.ok(ring.length>0&&ring.every(([r,v])=>Math.abs(Math.abs(v)-.0105)<1e-7&&
          Math.min(Math.abs(r-.030),Math.abs(r-.023))<1e-7));
      }
    }
    const centres=wheels.map(point);
    for(const angle of [1.7,5,.2,0]){
      drive(angle);
      wheels.forEach((w,i)=>{
        assert.ok(point(w,i).distanceTo(centres[i])<1e-7);
        assert.equal(id===2774?w.rotation.z:w.rotation.y,angle*(id!==2774&&i?-1:1));
      });
    }
    if(id===2776){
      const fold=bindFoldingOmni(root),table=get('LiftTable'),top=table.position.y;
      for(const p of [1,.4,0]){
        fold(p);
        for(const name of ['LiftScrew','RearLiftScrew'])
          assert.ok(Math.abs(get(name).rotation.y/(2*Math.PI)-(table.position.y-top)*56/.132)<1e-6);
      }
    }
});

test('heavy arm clips isolate each shaft and retain both driven ratios',async()=>{
  const {bindHeavyConcept,previewHeavy,heavyUnit,demoCore}=require('../frontend/src/heavyConcept.ts');
  const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
  const bytes=require('node:fs').readFileSync(require('node:path').join(__dirname,'../frontend/public',catalog.models[2711].asset));
  const root=(await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')).scene;
  const rig=bindHeavyConcept(root,heavyUnit()),core=demoCore();
  const node=name=>root.getObjectByName(name);
  const state=()=>[rig.yaw.rotation.y,rig.shoulder.rotation.z,node('HCEndPitch').rotation.z,node('HCInputRoll').rotation.x,node('HCWristPitch').rotation.z,rig.tool.rotation.x,rig.jaws[0].position.y];
  for(let i=0;i<7;i++){
    previewHeavy(rig,0,true,core,undefined,i,0);
    const initial=state();
    previewHeavy(rig,0,true,core,undefined,i,1);
    state().forEach((v,j)=>assert.equal(Math.abs(v-initial[j])>1e-6,i===j,'axis '+i+' joint '+j));
    assert.equal(node('HCPinion').rotation.z,-state()[2]*30/17);
    assert.equal(node('HCPulley').rotation.x,-2*state()[5]);
  }
  core.dispose();
});

for(const url of [catalog.models[2712].asset,catalog.builtin_skins.find(s=>s.id==='balance-three').asset,catalog.builtin_skins.find(s=>s.id==='dogleg-three').asset]){
  test('all three roller shafts return to the exported pose '+url,async()=>{
    const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
    const {prepareRobotScene}=require('../frontend/src/customModels.ts');
    const {bindLauncherRollers}=require('../frontend/src/robotRig.ts');
    const bytes=require('node:fs').readFileSync(require('node:path').join(__dirname,'../frontend/public',url));
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
    const root=prepareRobotScene(scene,url,false);
    const shafts=[0,1,2].map(i=>root.getObjectByName((url===catalog.models[2712].asset?'HCSpin':'DoglegRoller')+i));
    const rest=shafts.map(o=>o.quaternion.clone());
    const drive=bindLauncherRollers(root);
    drive(1.2);
    shafts.forEach((o,i)=>assert.ok(Math.abs(rest[i].angleTo(o.quaternion)-1.2)<1e-5));
    drive(0);
    shafts.forEach((o,i)=>assert.ok(o.quaternion.equals(rest[i])));
  });
}

const feedModels=ids.map(id=>catalog.models[id]);
feedModels.push({role:'sentry',asset:catalog.builtin_skins.find(s=>s.id==='dogleg-three').asset});
for(const {asset,role} of feedModels)test('17 mm fluorescence follows the pitch axis '+asset,async()=>{
  const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
  const {prepareRobotScene}=require('../frontend/src/customModels.ts');
  const {installFeedLight}=require('../frontend/src/feedLight.ts');
  const {Vector3}=require('three');
  const bytes=require('node:fs').readFileSync(require('node:path').join(__dirname,'../frontend/public',asset));
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const root=prepareRobotScene(scene,asset,false);
  const light=installFeedLight(root);
  if(role!=='infantry'&&role!=='sentry'){assert.equal(light,undefined,asset);return;}
  assert.ok(light,asset);
  const pitch=root.getObjectByName('GunPitch'),muzzle=pitch.getObjectByName('MuzzleSpeedModule');
  const omni=asset===catalog.models[2733].asset;
  assert.equal(light.parent,omni?pitch.getObjectByName('GunPitch_CAD'):pitch);
  const fold=omni?require('../frontend/src/rmCad.ts').bindFoldingOmni(root):undefined;
  assert.ok(light.material.depthTest&&!light.material.depthWrite);
  light.geometry.computeBoundingBox();
  for(const angle of [-.4,0,.65]){
    pitch.rotation.z=angle;
    fold?.(Math.abs(angle));
    const end=light.localToWorld(new Vector3(light.geometry.boundingBox.max.x,0,0));
    assert.ok(end.distanceTo(muzzle.getWorldPosition(new Vector3()))<.001,asset);
    const centre=light.worldToLocal(muzzle.getWorldPosition(new Vector3()));
    assert.ok(centre.x>.09&&Math.hypot(centre.y,centre.z)<1e-6,asset);
  }
});
test('both drag axes orbit a fixed point, including at each pole and at 3x',()=>{
  const {createStage,orbitCamera}=require('../frontend/src/player/hangarView.ts');
  const {Vector3,PerspectiveCamera}=require('three');
  for(const air of [true,false])for(const zoom of [1,3]){
    const stage=createStage(air),camera=new PerspectiveCamera(33,1,.05,45);
    camera.zoom=zoom;camera.updateProjectionMatrix();
    const pivot=new Vector3(.18,.7,-.23);
    for(const [dx,dy] of [[0,90],[80,0],[10,4000],[0,-4000],[0,9000]]){
      const {pitch,yaw}=stage;
      stage.orbit(dx,dy,410);
      if(dx)assert.notEqual(stage.yaw,yaw);
      if(dy)assert.notEqual(stage.pitch,pitch);
      orbitCamera(camera,pivot,4,stage.yaw,stage.pitch);
      camera.updateMatrixWorld();
      assert.ok(Math.abs(camera.position.distanceTo(pivot)-4)<1e-8);
      const projected=pivot.clone().project(camera);
      assert.ok(Math.hypot(projected.x,projected.y)<1e-8);
      assert.ok(Math.abs(stage.pitch)<Math.PI/2);
    }
  }
});
