import * as T from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {build} from './models.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const results=[]
for(let i=0;i<3;i++){
 const {root,pose,info}=build(i)
 const node=name=>root.getObjectByName(name)
 const meshes=(name,recursive=true)=>{
  const items=[]
  node(name).traverse(o=>{if(o.isMesh&&(recursive||o.parent===node(name)))items.push(o)})
  return items
 }
 const lamp=meshes('LI01')
 const sizes=new T.Box3()
 lamp.forEach(o=>sizes.union(o.geometry.boundingBox))
 const dims=sizes.getSize(new T.Vector3()).toArray()
 const tests=[],fails=new Map()
 function pair(a,b,label){tests.push({a,b,label})}
 const bod=meshes('Body',false)
 const base=bod.concat(i===0 ? ['LeftThigh','RightThigh','LeftPlate','RightPlate'].flatMap(name=>meshes(name))
  : [0,1,2,3].flatMap(j=>meshes((i===1?'TdtCorner':'Shoulder')+j)))
 pair(lamp,base,'lamp/chassis')
 pair(lamp,meshes('Pitch'),'lamp/pitch')
 if(i===1){
  pair(meshes('Roll'),meshes('RearBay'),'roll/shell')
  pair(meshes('Dome'),meshes('RearBay'),'dome/shell')
  pair(meshes('Dome'),meshes('Roll'),'dome/roll')
  pair(meshes('Roll'),base,'roll/chassis')
  pair(meshes('Roll'),lamp,'roll/lamp')
  pair(meshes('RearBay'),base,'bay/chassis')
 }else if(i===2){
  pair(meshes('Pitch'),meshes('OpticFrame'),'pitch/optic')
  pair(meshes('Sight'),meshes('OpticFrame'),'sight/optics')
  pair(meshes('Sight'),meshes('HeadFrame',false),'sight/support')
  pair(meshes('Sight'),meshes('RearElectronics'),'sight/rear')
  for(const name of ['DriveLeft','DriveRight','Shroud'])pair(meshes('Sight'),meshes(name),'sight/'+name)
  pair(meshes('Sight'),meshes('Pitch',false),'sight/casting')
  pair(lamp,meshes('RearElectronics'),'lamp/rear')
  pair(meshes('Pitch'),base,'pitch/chassis')
  pair(meshes('Sight'),base,'sight/chassis')
  const links=['SightRear','SightFront'].flatMap(name=>meshes(name))
  pair(links,meshes('Pitch',false),'links/casting')
  pair(links,meshes('DriveLeft'),'links/drive')
  pair(links,meshes('HeadFrame',false),'links/frame')
  pair(links,base,'links/chassis')
 }
 let count=0
 function check(p){
  pose(p);count++
  assert.equal(root.getObjectsByProperty('name','LI01').length,1)
  for(const m of lamp)for(const k of m.getWorldScale(new T.Vector3()).toArray())assert(Math.abs(k-.001)<1e-9)
  const frame=node(i===1?'MainYaw':'Yaw')
  const mount=frame.matrixWorld.clone().invert().multiply(node('LI01').matrixWorld)
  const normal=new T.Vector3(0,0,1).transformDirection(mount)
  assert(i===0?normal.z>.95&&mount.elements[14]>0:i===2?normal.z<-.9&&mount.elements[14]<0:normal.x<-.9&&mount.elements[12]<0)
  assert(Math.abs(dims[0]-285)<1e-5)
  for(const {a,b,label} of tests){
   for(const u of a)for(const v of b){
    const rel=new T.Matrix4().copy(u.matrixWorld).invert().multiply(v.matrixWorld)
    if(!v.geometry.boundingBox.clone().applyMatrix4(rel).intersectsBox(u.geometry.boundingBox))continue
    for(const geo of [u.geometry,v.geometry])geo.boundsTree??=new MeshBVH(geo)
    if(u.geometry.boundsTree.intersectsGeometry(v.geometry,rel)){
     const key=[label,u.parent.name,u.material.name,v.parent.name,v.material.name].join('/')
     const record=fails.get(key)??{first:p,count:0}
     record.count++;record.last=p;fails.set(key,record)
    }
   }
  }
 }
 for(let j=0;j<=40;j++)check({fold:j/40})
 for(let j=-12;j<=12;j++)check({yaw:j*Math.PI/12})
 if(i===2)for(let j=0;j<=16;j++)check({sight:j/16})
 for(const pitch of [-Math.PI/15,Math.PI*2/15])for(let j=-6;j<=6;j++)check({yaw:j*Math.PI/6,pitch})
 if(i===1)for(const yaw of [-Math.PI,Math.PI])for(let j=0;j<=20;j++)check({yaw,fold:j/20})
 for(let j=0;j<=40;j++)check({special:[1.06,3.6,3][i]*j/40})
 if(i===2)for(const pitch of [-Math.PI/15,Math.PI*2/15])for(let j=0;j<=16;j++)check({sight:j/16,pitch})
 const rec={model:info.key,dims,tests:tests.map(t=>t.label),count,collisions:Object.fromEntries(fails)}
 console.log(info.key,dims,count,JSON.stringify(rec.collisions).slice(0,2400))
 results.push(rec)
}
writeFileSync(new URL('clearance.json',out),JSON.stringify(results,null,2))
if(results.some(r=>Object.keys(r.collisions).length>0))process.exitCode=1
