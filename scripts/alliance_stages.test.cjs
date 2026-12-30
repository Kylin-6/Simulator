const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'))
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {prepareRobotScene}=require('../frontend/src/customModels.ts')
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts')
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts')
const catalog=require('../player/catalog.json')['drive/models']

async function load(url){
 const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url))
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
 return cloneForTeam(prepareRobotScene(scene,url,false),'red')
}
const skins=catalog.builtin_skins.filter(s=>s.base_model===2734)
test('NJUST variants share one slot and all five assemblies carry their referee modules',async()=>{
 assert.deepEqual(skins.map(s=>s.id).sort(),['njust-provincial','njust-regional'])
 for(const {asset} of [...skins,...[2734,2737,2738].map(id=>catalog.models[id])]){
  const root=await load(asset)
  const names=asset===catalog.models[2737].asset||asset===catalog.models[2738].asset
   ?[asset===catalog.models[2737].asset?'Yaw4310':'YawGM6020','Pitch4310','LeftRoller','RightRoller','VT03Inverted']
   :['YawMG4010E','PitchMG4010E','PitchCrank','DriveLeft','DriveRight','VT03']
  for(const key of [...names,'MuzzleSpeedModule','FI02','UW01','OpticalCenter','Launcher3508Motors']){
   assert.equal(root.getObjectsByProperty('name',key).length,1,asset+' '+key)
  }
  const fold=bindFoldingOmni(root)
  fold(1)
  root.updateMatrixWorld(true)
  const box=new T.Box3().setFromObject(root,true)
  assert.ok(box.max.y<=.25&&box.min.y>=-.0002,asset+' '+box.min.y+' '+box.max.y)
 }
},{timeout:60000})
test('NJUST provincial keeps the original wheel assemblies and seats the four separated caps through travel',async()=>{
 const root=await load(skins.find(s=>s.id==='njust-provincial').asset)
 const fold=bindFoldingOmni(root)
 const get=name=>{const o=root.getObjectByName(name);assert.ok(o,name);return o}
 for(const f of [0,.25,.5,.75,1,.5,0]){
  fold(f)
  root.updateMatrixWorld(true)
  for(let i=0;i<4;i++){
   const guard=get('NjustGuard'+i),pad=get('SteeringSeat'+i)
   assert.equal(pad.parent,guard)
   const tyre=get('Wheel_'+i)
   assert.ok(Math.abs(new T.Box3().setFromObject(tyre,true).min.y)<.0002)
   // Probe the centre and four corners of the seat against the original two
   // CAD faces. Sample 0.05 mm inside the machined edges to avoid edge hits.
   const parts=guard.children.filter(n=>n!==pad)
   for(const [x,z] of [[0,0],[-2.95,-.825],[-2.95,.825],[2.95,-.825],[2.95,.825]]){
    const origin=pad.localToWorld(new T.Vector3(x,0,z).multiplyScalar(.001))
    for(const sign of [-1,1]){
     const dir=new T.Vector3(0,sign,0).transformDirection(guard.matrixWorld)
     const ray=new T.Raycaster(origin,dir)
     const face=ray.intersectObjects(parts,true)[0]
     const skin=new T.Raycaster(origin.clone().addScaledVector(dir,.002),dir.clone().negate()).intersectObject(pad,true)[0]
     const label=[f,i,x,z,sign,face?.distance,skin?.distance].join(' ')
     assert.ok(face&&skin,label)
     assert.ok(face.distance>=.0007249&&face.distance<=.0007451,label)
     assert.ok(Math.abs(face.distance+skin.distance-.002)<.0000001,label)
    }
   }
  }
 }
},{timeout:60000})

test('ORIGIN and NJUST use the same national pitch arms and guide meshes',async()=>{
 const [national,origin]=await Promise.all([2734,2735].map(slot=>load(catalog.models[slot].asset)))
 const parts=(root,name)=>{
  const item=root.getObjectByName(name)
  assert.ok(item,name)
  item.updateWorldMatrix(true,true)
  const inverse=root.getObjectByName('Turret').matrixWorld.clone().invert()
  return item.children.filter(m=>m.isMesh&&!(name==='Gooseneck'&&m.material.name==='Steel')).map(m=>({
   frame:inverse.clone().multiply(m.matrixWorld),material:m.material.name,
   p:m.geometry.attributes.position,index:m.geometry.index
  }))
 }
 for(const name of ['PitchCrank','PitchCoupler','PitchOutput','PitchBearings','UpperSlide','LowerSlide',
                     'AccelerationSeat','NjustCharge','Gooseneck','FeedSpacers','FrontSpacers']){
  const a=parts(national,name),b=parts(origin,name)
  assert.ok(a.length>0,name)
  assert.equal(a.length,b.length,name)
  for(let j=0;j<a.length;j++){
   const ref=a[j],copy=b[j]
   assert.equal(ref.material,copy.material,name)
   assert.equal(ref.p.count,copy.p.count,name)
   assert.ok(ref.frame.elements.every((v,i)=>Math.abs(v-copy.frame.elements[i])<1e-7),name+' mount')
   assert.equal(ref.index?.count,copy.index?.count,name)
   if(ref.index)assert.ok(ref.index.array.every((v,i)=>v===copy.index.array[i]),name+' faces')
   const p=new T.Vector3(),q=new T.Vector3()
   let max=0
   for(let i=0;i<ref.p.count;i++){
    p.fromBufferAttribute(ref.p,i)
    q.fromBufferAttribute(copy.p,i)
    // Only the separate rear cover of part 269 moves to accommodate the 4310.
    if(name==='Gooseneck'&&ref.material==='Carbon'&&p.z<-.094)p.z-=.0072
    max=Math.max(max,p.distanceTo(q))
   }
   assert.ok(max<1e-7,name+' '+ref.material+' difference in mm '+max*1000)
  }
 }
},{timeout:60000})
