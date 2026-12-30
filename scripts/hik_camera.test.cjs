const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'))
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {camera,glass}=require('./tunnel_trio/parts.mjs')

test('8 mm HIK camera keeps the CAD barrel, four walls and both end caps',()=>{
 const rig=camera(new T.Group(),0,0,0)
 rig.updateMatrixWorld(true)
 const hit=(o,d)=>new T.Raycaster(new T.Vector3(...o),new T.Vector3(...d)).intersectObject(rig)[0]
 for(const [y,z] of [[0,1],[0,-1],[1,0],[-1,0]]){
  for(const x of [-63,-28,-8]){
   const p=hit([x,y*25,z*25],[0,-y,-z])
   assert.ok(Math.abs(p.distance-6)<.001)
  }
  const barrel=hit([-28,y*17.4,z*17.4],[0,-y,-z])
  assert.ok(Math.abs(barrel.distance-.4)<.001)
 }
 assert.ok(Math.abs(hit([10,16,0],[-1,0,0]).point.x-4)<.001)
 assert.ok(Math.abs(hit([-100,0,0],[1,0,0]).point.x+85)<.001)
 assert.equal(hit([10,8,0],[-1,0,0]).object.material,glass)
})

for(const [model,node,x,y,z] of [
 ...['Taurus3','Taurus7','TCR4','TCR4Leg','DreamChaser7'].map(key=>[key,'AimCamera',0,0,0]),
 ['ORIGIN','OriginAimLens',0,0,0],['TDT','GunPitch',155,-29,0],['NJUST','OpticFrame',31,-1,0]
])test(model+' has a recessed HIK lens and clear forward aperture',async()=>{
 const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public/assets/rm27',model+'.glb'))
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
 scene.updateMatrixWorld(true)
 const base=scene.getObjectByName(node)
 const forward=new T.Vector3(1,0,0).transformDirection(base.matrixWorld)
 for(const [dy,dz] of [[0,0],[8,0],[-8,0],[0,8],[0,-8]]){
  const origin=base.localToWorld(new T.Vector3(x+1,y+dy,z+dz).multiplyScalar(.001))
  const hits=new T.Raycaster(origin,forward,0,.15).intersectObject(scene)
  assert.equal(hits.length,0,model+' '+hits[0]?.object.name)
  const lens=new T.Raycaster(origin,forward.clone().negate(),0,.001).intersectObject(scene)[0]
  assert.ok(lens&&lens.distance<.0009)
 }
})
test('ORIGIN HIK shell shares the stepped bridge beside VT03',async()=>{
 const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public/assets/rm27/ORIGIN.glb'))
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
 const receiver=scene.getObjectByName('OriginReceiver')
 assert.equal(receiver.parent.name,'GunPitch')
 const box=name=>{
  const item=scene.getObjectByName(name)
  assert.ok(item.parent===receiver,name)
  return new T.Box3().setFromObject(item.clone(),true)
 }
 const cam=box('OriginAimCamera'),vt=box('VT03'),roller=box('OriginLeftRoller')
 assert.ok(Math.abs(vt.min.z-cam.max.z-.000788)<1e-6)
 assert.ok(cam.min.y>roller.max.y)
 assert.ok(Math.abs(vt.max.y-cam.max.y)<.003)
})
