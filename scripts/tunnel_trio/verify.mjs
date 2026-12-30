import {readFileSync,writeFileSync} from 'node:fs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as T from 'three'
import assert from 'node:assert/strict'
import {build,data} from './models.mjs'
import {Trial,measure,contact,clipPose,course,specials} from './trial.mjs'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const report={}
for(const {index:i,key} of data){
 const rig=build(i),samples=[]
 let maxGroundError=0
 for(let j=0;j<=100;j++){
  rig.pose({fold:j/100})
  const b=measure(rig.root)
  assert(Number.isFinite(b.top))
  maxGroundError=Math.max(maxGroundError,Math.abs(b.min))
  samples.push({fold:j,top:b.top*1000,width:(b.right-b.left)*1000})
 }
 assert(samples[0].top>250&&samples[100].top<250)
 assert(maxGroundError<.0006)
 assert(i!==2||samples[100].width>samples[0].width)
 const positions=[]
 const pos=name=>rig.root.getObjectByName(name).getWorldPosition(new T.Vector3()).multiplyScalar(1000).toArray()
 if(i===1){
  const shell=rig.root.getObjectByName('MainYaw')
  assert.equal(rig.root.getObjectByName('TrimYaw').parent.name,'Roll')
  for(let j=0;j<=12;j++){
   rig.pose({fold:j/12})
   const roll=rig.root.getObjectByName('Roll'),head=rig.root.getObjectByName('Pitch')
   const tip=head.localToWorld(new T.Vector3(159,10,0)).multiplyScalar(1000)
   assert(shell.quaternion.angleTo(new T.Quaternion())<1e-6)
   assert(head.rotation.z<0)
   positions.push({frame:979+j,rollDeg:roll.rotation.x*180/Math.PI,pitchCenterMm:pos('Pitch'),tipMm:tip.toArray()})
  }
  assert(positions.at(-1).pitchCenterMm[2]<positions[0].pitchCenterMm[2])
  assert(positions.at(-1).tipMm[1]<positions[0].tipMm[1])
 }else if(i===2){
  for(const pitch of rig.info.pitchLimits){
   rig.pose({pitch})
   const scope=rig.root.getObjectByName('Sight')
   assert.equal(scope.parent,rig.root.getObjectByName('Pitch'))
   positions.push({pitch,centerMm:pos('Sight')})
  }
  assert(positions[1].centerMm[1]>positions[0].centerMm[1])
  assert.equal(positions[0].centerMm[2],positions[1].centerMm[2])
 }else{
  rig.pose()
  const strip=rig.root.getObjectByName('LI01').children.find(o=>o.material?.name==='TeamBlue')
  const size=strip.geometry.boundingBox.getSize(new T.Vector3())
  assert(size.x>size.z)
  positions.push({stripSizeMm:size.toArray()})
 }
 const entry=new Trial(rig,true)
 for(let j=0;j<118;j++)entry.tick(1/60,{KeyW:true})
 assert.equal(entry.blocked,'height')
 entry.toggle()
 for(let j=0;j<120;j++){
  entry.tick(1/60,{KeyW:true})
  assert(!contact(entry.x,entry.z,entry.box))
 }
 assert(entry.inside&&entry.fold===1)
 entry.toggle();assert(entry.target===1)
 for(let j=0;j<150;j++)entry.tick(1/60,{KeyW:true})
 assert(entry.complete)
 const glb=readFileSync(new URL(key+'.glb',out))
 const {scene,animations}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'')
 const mixer=new T.AnimationMixer(scene)
 let maxGlbDiff=0
 for(const clip of animations){
  const action=mixer.clipAction(clip)
  action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play()
  for(let j=0;j<=24;j++){
   const at=j*clip.duration/24
   mixer.setTime(at);scene.updateMatrixWorld(true)
   rig.pose(clipPose(i,clip.name,at))
   const a=measure(scene),b=measure(rig.root)
   for(const k of ['min','top','left','right','front','back'])maxGlbDiff=Math.max(maxGlbDiff,Math.abs(a[k]-b[k]))
   assert(a.min>=-.001,clip.name+' '+a.min)
  }
  action.stop()
 }
 assert(maxGlbDiff<.002,key+' '+maxGlbDiff)
 const t=new Trial(rig,true);t.auto=true
 let lowestMargin=1,steps=0
 while(!t.complete&&steps<420){
  t.tick(1/60);steps++
  assert(!contact(t.x,t.z,t.box))
  if(t.inside)lowestMargin=Math.min(lowestMargin,course.ceiling-t.box.top)
 }
 assert(t.complete&&t.fold===0&&lowestMargin>=0)
 const wall=new Trial(rig,true);wall.fold=wall.target=1;wall.x=2;wall.apply()
 const limit=course.half-wall.box.right
 assert.equal(contact(2,limit+.001,wall.box),'wall')
 assert.equal(contact(2,limit-.001,wall.box),'')
 if(i){
  for(let j=0;j<60;j++)wall.tick(1/60,{KeyD:true})
  assert.equal(wall.blocked,'wall');assert(wall.z>0&&wall.z+wall.box.right<=course.half)
 }
 const info={key,maxGlbDiffMm:maxGlbDiff*1000,maxGroundErrorMm:maxGroundError*1000,animations:animations.map(c=>c.name),firstClearPercent:samples.find(s=>s.top<=250).fold,
  autoTime:t.clock,autoMarginMm:lowestMargin*1000,standing:samples[0],lowered:samples.at(-1),sideBlocked:true}
 console.log(info);report[key]={...info,samples,positions,stopAtEntranceThenLower:true}
}
writeFileSync(new URL('checks.json',out),JSON.stringify(report,null,2))
