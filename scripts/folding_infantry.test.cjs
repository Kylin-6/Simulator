const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {build}=require('./tunnel_trio/models.mjs');
const {buildOrigin}=require('./tunnel_trio/origin.mjs');
const refs={ORIGIN:buildOrigin,NJUST:()=>build(2)};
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
    const points=id==='ORIGIN'?['LegR_Shank','LegL_Shank','LegR_Thigh_Piston','LegL_Thigh_Strut','Wheel_0','Wheel_1','RightPlate','LeftPlate']:['Sight','SightFront','Fork0','Fork3'];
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
