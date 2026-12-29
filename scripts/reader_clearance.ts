import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {prepareRobotScene} from '../frontend/src/customModels'
import {bindFoldingOmni} from '../frontend/src/foldingOmni'
import {bindStockArm,poseStockArm} from '../frontend/src/stockMotion'
import rules from '../config/rules.json'
import {reader} from '../frontend/src/robotSignals'
import c from '../player/catalog.json'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const catalog=c['drive/models']
const stock=[rules.robot_designs[2711],rules.robot_designs[2712]]
const urls=new Set([...Object.values(catalog.models).filter(m=>m.role!=='aerial'),...catalog.builtin_skins,...Object.values(rules.robot_designs).filter(m=>m.role!=='aerial')].map(m=>m.asset))
for(const url of urls){
 if(process.argv.length>2&&!process.argv.slice(2).includes(url))continue
 const asset=prepareRobotScene((await new GLTFLoader().parseAsync(Uint8Array.from(fs.readFileSync('frontend/public'+url)).buffer,'')).scene,url,false)
 const body=asset.getObjectByName('Chassis')
 const model=stock.find(m=>m.asset===url)
 if(model)for(const prefix of ['','Aux_']){
  const arm=bindStockArm(asset,prefix)
  if(!arm)continue
  const hardware=prefix?model.arm2:model.arm
  poseStockArm(arm,hardware,hardware.stowed)
 }
 assert(body,url)
 if(url==='/assets/robot-heavy-dual.glb')for(const name of ['RightUnit','LeftUnit'])asset.getObjectByName(name)!.visible=false
 const mount=body.getObjectByName('FI02')
 assert(mount&&mount.parent===body,url)
 const shell=mount.getObjectByName('FI02Housing'),lens=mount.getObjectByName('FI02Windows')
 assert(shell instanceof T.Mesh&&lens instanceof T.Mesh,url)
 const fold=bindFoldingOmni(asset)
 const top=reader.h/2
 // Measure the four standoffs in the shipped mesh, including H01's sloping seat.
 const vertices=Array.from({length:shell.geometry.attributes.position.count},(_,i)=>new T.Vector3().fromBufferAttribute(shell.geometry.attributes.position,i))
 const cap=vertices.filter(p=>p.y>top+.000001)
 const feet=[-1,1].flatMap(s=>[-1,1].map(t=>{
  const corners=cap.filter(p=>p.x*s>0&&p.z*t>0)
  const bounds=new T.Box3().setFromPoints(corners),{min,max}=bounds
  const left=corners.find(p=>p.x===min.x)!.y,right=corners.find(p=>p.x===max.x)!.y
  assert(max.x>min.x&&max.z>min.z)
  for(const p of corners)assert(vertices.some(q=>Math.abs(q.y-top)<1e-7&&q.x===p.x&&q.z===p.z),url)
  return {x:(min.x+max.x)/2,z:(min.z+max.z)/2,w:(max.x-min.x)/2,d:(max.z-min.z)/2,left,right}
 }))
 const boxes=[new T.Box3(new T.Vector3(-reader.x,-top,-reader.z),new T.Vector3(reader.x,top,reader.z)),
 ...feet.map(({x,z,w,d,left,right})=>new T.Box3(new T.Vector3(x-w,top,z-d),new T.Vector3(x+w,(left+right)/2-.000001,z+d)))]
 const errors=new Set<string>()
 for(let step=0;step<=10;step++){
  const yaw=asset.getObjectByName('Turret'),pitch=asset.getObjectByName('GunPitch')
  if(yaw)yaw.rotation.y=step*.61
  if(pitch)pitch.rotation.z=.15*Math.sin(step)
  fold(step/10)
  asset.updateMatrixWorld(true)
  const inv=mount.matrixWorld.clone().invert()
  const contacts=new Set<number>()
  asset.traverseVisible(o=>{
   if(!(o instanceof T.Mesh)||o===shell||o===lens)return
   const g=o.geometry,p=g.attributes.position,i=g.index,t=new T.Triangle(),mat=inv.clone().multiply(o.matrixWorld)
   if(!g.boundingBox)g.computeBoundingBox()
   const bounds=g.boundingBox.clone().applyMatrix4(mat)
   if(bounds.min.y>top+.08||bounds.max.y<top-reader.h||bounds.min.x>reader.x||bounds.max.x< -reader.x||bounds.min.z>reader.z||bounds.max.z< -reader.z)return
   for(let k=0;k<(i?.count??p.count);k+=3){
    t.setFromAttributeAndIndices(p,i?i.getX(k):k,i?i.getX(k+1):k+1,i?i.getX(k+2):k+2)
    t.a.applyMatrix4(mat);t.b.applyMatrix4(mat);t.c.applyMatrix4(mat)
    if(Math.min(t.a.y,t.b.y,t.c.y)>top+.08||Math.max(t.a.y,t.b.y,t.c.y)<-top||
       Math.min(t.a.x,t.b.x,t.c.x)>reader.x||Math.max(t.a.x,t.b.x,t.c.x)<-reader.x||
       Math.min(t.a.z,t.b.z,t.c.z)>reader.z||Math.max(t.a.z,t.b.z,t.c.z)<-reader.z)continue
    for(let j=0;j<boxes.length;j++){
     const box=boxes[j]
     const foot=feet[j-1]
     const probe=foot&&foot.left!==foot.right?t.clone():t
     if(probe!==t)for(const v of [probe.a,probe.b,probe.c])v.y-=(v.x-foot.x)*(foot.right-foot.left)/(2*foot.w)
     if(box.intersectsTriangle(probe))errors.add('collision '+j+' '+o.name)
     if(j&&!contacts.has(j)){
      box.max.y+=.000005
      if(box.intersectsTriangle(probe))contacts.add(j)
      box.max.y-=.000005
     }
    }
   }
  })
  if(contacts.size!==4)errors.add('contacts '+[...contacts].sort())
 }
 console.log(url,...errors)
 if(errors.size)process.exitCode=1
}
