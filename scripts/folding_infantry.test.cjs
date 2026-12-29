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
