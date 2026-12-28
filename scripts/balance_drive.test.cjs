const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {bindLauncherRollers}=require('../frontend/src/robotRig.ts')
const {chainPath}=require('./balance_drive.mjs')

for(const name of ['balance','ORIGIN'])test(name+' front and rear 19T drives on both sides',async()=>{
 const bytes=readFileSync('frontend/public/assets/rm27/'+name+'.glb')
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
 const origin=name==='ORIGIN'
 for(const side of [-1,1])for(const dir of [-1,1]){
  const x=dir*(origin?94.74:95),y=-35
  const loop=chainPath(x,y)
  for(const [i,[u,v]] of loop.entries()){
   const [a,b]=loop[(i+1)%loop.length]
   assert.ok(Math.abs(Math.hypot(a-u,b-v)-12.7)<.2)
  }
  const group=scene.getObjectByName(origin?(side>0?'RightHipDrive':'LeftHipDrive'):'Chassis_CAD')
  const scale=origin?60000/53:1000
  const tips=new Set()
  group.traverse(o=>{
   if(!o.isMesh)return
   const p=o.geometry.attributes.position
   for(let i=0;i<p.count;i++){
    const dx=p.getX(i)*scale-x,dy=p.getY(i)*scale-(origin?0:300)-y
    if(Math.abs(p.getZ(i)*scale*side-(181.3-(dir>0?16.5:6)))>3)continue
    if(Math.abs(Math.hypot(dx,dy)-41.58)<.002)tips.add(Math.round(Math.atan2(dy,dx)*1000))
   }
  })
  assert.equal(tips.size,2*19)
 }
})

test('ORIGIN independent left aim lens and counter-rotating rollers stay on pitch',async()=>{
 const bytes=readFileSync('frontend/public/assets/rm27/ORIGIN.glb')
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
 const get=name=>scene.getObjectByName(name),pitch=get('GunPitch')
 const tx=get('VT03'),cam=get('OriginAimCamera'),l=get('OriginLeftRoller'),r=get('OriginRightRoller')
 for(const part of [tx,cam,l,r])assert.equal(part.parent,pitch)
 for(const center of [tx.position.x+.078505/2,cam.position.x]){
  assert.ok(Math.abs(center-l.position.x-.0109)<1e-6)
  assert.ok(Math.abs(center-r.position.x-.0109)<1e-6)
 }
 assert.ok(cam.position.z<tx.position.z&&tx.position.y>0)
 assert.ok(l.position.z<0&&r.position.z>0&&l.position.x<get('MuzzleSpeedModule').position.x)
 const edges=[]
 cam.traverse(o=>{
  if(!o.isMesh)return
  o.geometry.computeBoundingBox()
  edges.push(o.geometry.boundingBox.min.x,o.geometry.boundingBox.max.x)
 })
 const center=cam.position.x+(Math.min(...edges)+Math.max(...edges))/2
 assert.ok(center>=.01&&center<=.02)
 const spin=bindLauncherRollers(scene)
 for(const a of [0,.72,1.8,0]){spin(a);assert.equal(l.rotation.y,a);assert.equal(r.rotation.y,-a)}
})
