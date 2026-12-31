// Uses the existing URDF imports exported by test_private_rig.cjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group,Texture,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {bindGroundOptics} from '../frontend/src/groundOptics';
import {chassisLighting,LED_COLORS} from '../frontend/src/teamMaterials';
import {robotStrips} from '../frontend/src/robotStrips';
import {armorLights} from '../frontend/src/armorLights';
import {bindFoldingInfantry} from '../frontend/src/foldingInfantry';
import {bindFoldingOmni} from '../frontend/src/foldingOmni';
import {bindPrivateOptics,calibrated,localPose,mountLayout,matchesMounts,reparent} from '../frontend/src/player/privateOptics';
import {buildRig,validate,encode,decode} from '../frontend/src/player/privateRig';
import catalog from '../player/catalog.json';
const designs=catalog['drive/models'].models;

for(const id of [2774,2733,305,2771,2773,2734] as const){
  const data=JSON.parse(readFileSync('build/private-'+id+'/ARTINX-'+id+'.soulrig','utf8'));
  const rig=validate(calibrated({...data,baseModel:id}));
  const layout=mountLayout(rig);
  assert(layout?.aim&&layout.vt03&&layout.speed);
  const packed=await encode(rig);
  assert(matchesMounts(mountLayout(await decode(packed)),layout));
  const loader=new GLTFLoader();
  loader.register(()=>({name:'geometryOnly',loadTexture:async()=>new Texture()}));
  const {scene}=await loader.parseAsync(Uint8Array.from(readFileSync('frontend/public'+designs[id].asset)).buffer,'');
  const root=new Group(),obj=buildRig(rig,scene);
  root.add(scene,obj.root);
  const stock=bindGroundOptics(scene),apply=bindPrivateOptics(rig,obj)!;
  const fold=id===2734?bindFoldingInfantry(scene):bindFoldingOmni(scene);
  if(id===2734){
    for(const team of ['red','blue'] as const){
      const car=buildRig(rig,scene,team);
      const lights=robotStrips(car.root,designs[id].asset,armorLights(car.root));
      assert.equal(lights.plates.filter(Boolean).length,4);
      const power=chassisLighting(car.root).power;
      const main=car.root.getObjectByName('LightBarMain')!;
      assert(main&&car.root.getObjectByName('LightBarAux'));
      power(true,50,100);
      assert.equal(main.userData.li01Level.value,.5);
      for(const mesh of lights.plates){
        assert.equal('#'+(mesh.material as any).emissive.getHexString(),LED_COLORS[team]);
      }
      power(false);
      assert.equal(main.userData.li01Level.value,0);
      for(const mesh of lights.plates)assert.equal((mesh.material as any).emissiveIntensity,0);
      car.dispose();
    }
  }
  let worst=0;
  const close=(a:Vector3,b:Vector3)=>{
    worst=Math.max(worst,a.distanceTo(b));
    assert(a.distanceTo(b)<1e-6,id+' '+a.toArray()+' vs '+b.toArray());
  };
  for(const yaw of [0,.4,-1.8])for(const pitch of [0,-.12,.28])for(const t of [0,.2,.5,1]){
    root.rotation.set(.12,.34,.09);
    scene.getObjectByName('Turret')!.rotation.y=yaw;
    scene.getObjectByName('GunPitch')!.rotation.z=pitch;
    fold(t,undefined,undefined,.1);
    obj.update(0);
    const pose=stock.sample(designs[id] as any,yaw,pitch);
    const aim=pose.vision.clone(),vt03=pose.position.clone(),forward=pose.forward.clone();
    const speed=scene.getObjectByName('MuzzleSpeedModule')!;
    const exit=speed.localToWorld(new Vector3(rig.exitOffset??0,0,0));
    const direction=new Vector3(1,0,0).transformDirection(speed.matrixWorld);
    apply(pose);
    close(pose.position,vt03);close(pose.vision,aim);close(pose.forward,forward);
    close(pose.muzzle,exit);close(pose.direction,direction);
  }
  const angles=rig.links.map(l=>l.joint.kind==='fixed'?0:.21);
  const mount=rig.mounts!.speed!;
  const at=localPose(rig,mount,angles),moved=localPose(rig,reparent(rig,mount,0,angles),angles);
  close(at.center,moved.center);close(at.forward,moved.forward);close(at.up,moved.up);
  const broken=structuredClone(rig);broken.mounts!.speed!.normal=[0,0,0];
  assert.throws(()=>validate(broken),/正交/);
  const unsupported=structuredClone(rig);
  unsupported.links.find(l=>l.joint.name==='GunPitch')!.joint.source='KeyU';
  assert.throws(()=>mountLayout(unsupported),/挂点/);
  const changed=structuredClone(rig);
  changed.mounts!.speed!.xyz[0]+=.002;
  assert(!matchesMounts(mountLayout(changed),layout));
  obj.dispose();
  console.log(id,'36 poses, 3 modules, largest error',worst,'payload',packed.length);
}
