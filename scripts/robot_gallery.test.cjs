const {test}=require('node:test');
const assert=require('node:assert/strict');
const {robotNotes}=require('../frontend/src/player/robotNotes.ts');
const {clipsFor,advance,legMotion}=require('../frontend/src/player/showMotion.ts');
const catalog=require('../player/catalog.json')['drive/models'];
const ids=catalog.seasons['2027'].legal_models;
test('every playable robot has a sourced dossier and individually seekable clips',()=>{
  assert.deepEqual(Object.keys(robotNotes).map(Number),[...ids].sort((a,b)=>a-b));
  for(const id of ids){
    const model=catalog.models[id],clips=clipsFor(model);
    const [name,history,guide,source]=robotNotes[id];
    assert.ok(name&&history&&guide&&source[0]&&new URL(source[1]).protocol==='https:');
    assert.ok(clips.length>1);
    assert.equal(new Set(clips.map(c=>c.label)).size,clips.length);
    const clock={clips,selected:-1,playing:false,speed:1,elapsed:0,report(){}};
    let start=0;
    clips.forEach((clip,index)=>{
      clock.elapsed=start+clip.duration/2;
      advance(clock,1);
      assert.equal(clock.action,clip.label);
      assert.ok(Math.abs(clock.phase-.5)<1e-8);
      const single={...clock,selected:index,elapsed:clip.duration/2};
      advance(single,1);
      assert.ok(Math.abs(single.current-clock.current)<1e-8);
      if(model.leg_type){
        for(let i=0;i<=100;i++){
          const pose=legMotion(model,{...single,phase:i/100});
          assert.ok(Object.values(pose).every(Number.isFinite));
          assert.ok(pose.length>=model.leg_min_m-1e-8&&pose.length<=model.leg_max_m+1e-8);
        }
      }
      start+=clip.duration;
    });
    clock.elapsed=start;advance(clock,1);
    assert.equal(clock.action,clips.at(-1).label);
    clock.playing=true;advance(clock,.02);
    assert.equal(clock.action,clips[0].label);
    assert.ok(Math.abs(clock.elapsed-.02)<1e-8);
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
    if(id===2771||id===2774)assert.equal(count(get('GunPitch')),before);
    const drive=bindLauncherRollers(root);
    const wheels=id===2774?[0,1,2].map(i=>get('TdtFriction'+i))
      :id===2734?[get('DriveLeft'),get('DriveRight')]
      :id===2735?[get('OriginLeftRoller'),get('OriginRightRoller')]
      :[get('LeftRoller'),get('RightRoller')];
    const point=wheel=>wheel.localToWorld(new Vector3());
    if(id!==2774){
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
      if(id!==305)verify(get('Launcher3508Motors'),donor.motors);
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

for(const url of [catalog.models[2712].asset,catalog.builtin_skins.find(s=>s.id==='dogleg-three').asset]){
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
