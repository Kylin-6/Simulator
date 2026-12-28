import * as T from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {build} from './models.mjs'
import rules from '../../config/rules.json' with {type:'json'}
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const results=[]
for(let i=1;i<2;i++){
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
  pair(meshes('VT03'),base,'vt03/chassis')
  pair(meshes('VT03'),meshes('Roll'),'vt03/roll')
  pair(meshes('VT03'),meshes('Dome'),'vt03/dome')
  pair(meshes('Tdt4310Housing'),meshes('Pitch'),'4310/pitch')
  pair(meshes('TdtNeckHarness'),meshes('Pitch'),'neck-harness/pitch')
  pair(meshes('TdtNeckHarness'),meshes('TdtNeck'),'neck-harness/cheek')
  pair(meshes('TdtFeedBalls'),meshes('TdtFeedChain',false),'feed-balls/plates')
  for(const part of ['Pitch','TdtNeckHarness','TdtNeck','TdtGimbalFeed']){
   pair(meshes('TdtFeedChain'),meshes(part),'feed-chain/'+part)
  }
  pair(meshes('TdtPitchLink'),meshes('TdtNeckOuter'),'link/cheek')
  const transmission=meshes('TdtRollTransmission')
  pair(transmission,base,'roll-drive/chassis')
  for(const part of ['RearBay','Dome','TrimYaw','OutputYoke','RollStand','VT03']){
   pair(transmission,meshes(part),'roll-drive/'+part)
  }
  pair(meshes('Roll'),meshes('RearBay'),'roll/shell')
  pair(meshes('Dome'),meshes('RearBay'),'dome/shell')
  pair(meshes('Dome'),base,'dome/chassis')
  pair(meshes('Dome'),meshes('RollStand'),'dome/stand')
  pair(meshes('RollStand'),meshes('RearBay'),'stand/shell')
  pair(meshes('RollStand'),meshes('TrimYaw'),'stand/yaw')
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
  // CourtScene raises the wheel centre by rest length minus loaded suspension length.
  const compression=p.compressionMm??rules.robot_designs['2774'].suspension_static_compression_m*1000
  for(let w=0;w<4;w++)node('Omni'+w).position.y=compression
  root.updateMatrixWorld(true)
  if(p.fold>=.33)assert(Math.abs(node('Pitch').rotation.z+Math.PI/18)<1e-9)
  node('TdtGimbalFeed').children[0].geometry.boundsTree?.refit()
  const roll=node('Roll'),ref=node('MainYaw'),dome=node('Dome')
  assert.equal(roll.position.x+node('TrimYaw').position.x,136)
  assert.deepEqual(dome.position.toArray(),[110,73,129])
  assert.equal(dome.parent,ref)
  assert.equal(node('DomeGuardX').parent.parent,dome)
  assert.equal(node('DomeGuardZ').parent.parent,dome)
  assert.equal(node('DomeMount').parent,dome)
  assert.equal(roll.position.z,0)
  assert.equal(roll.parent,ref)
  assert.equal(node('TrimYaw').parent,roll)
  assert.equal(node('RearBay').parent,ref)
  assert(Math.abs(node('RearBay').matrixWorld.elements[5]-.001)<1e-8)
  if(p.fold===1)assert(new T.Box3().setFromObject(root,true).max.y<.25)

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
    const l=new T.Line3()
    if(u.geometry.boundsTree.bvhcast(v.geometry.boundsTree,rel,{intersectsTriangles(a,b){
       if(a.getArea()<1e-8||b.getArea()<1e-8)return false
       return a.intersectsTriangle(b,l,true)
    }})){
     const key=[label,u.parent.name,u.material.name,v.parent.name,v.material.name].join('/')
     const record=fails.get(key)??{first:p,count:0,point:l.start.applyMatrix4(new T.Matrix4().copy(node('MainYaw').matrixWorld).invert().multiply(u.matrixWorld)).toArray().map(Math.round)}
     if(!record.count&&process.argv.includes('--trace'))console.log(key,record.point)
     record.count++;record.last=p;fails.set(key,record)
    }
   }
  }
 }
 if(process.argv.includes("--trace")){for(const p of [{},{fold:1},{yaw:-Math.PI,pitch:-Math.PI/15},{yaw:-Math.PI*11/12},{special:.36},{special:.45},{special:2.88}])check(p)}else{
 for(let j=0;j<=200;j++)check({fold:j/200})
 for(let j=200;j>=0;j--)check({fold:j/200,spin:Array(4).fill(j*Math.PI/100)})
 for(let j=0;j<=28;j++)check({fold:1,spin:Array(4).fill(j*Math.PI/196)})
 // Reserve another 6 mm of wheel travel during the final approach and at rest.
 for(let j=0;j<=70;j++)check({fold:.65+.35*j/70,compressionMm:24,spin:Array(4).fill(j*Math.PI/56)})
 for(let j=0;j<=28;j++)check({fold:1,compressionMm:24,spin:Array(4).fill(j*Math.PI/196)})
 for(let j=-12;j<=12;j++)check({yaw:j*Math.PI/12})
 if(i===2)for(let j=0;j<=16;j++)check({sight:j/16})
 // The trial's neutral head is 10 degrees down. Check the absolute game stops.
 for(const angle of rules.robot_designs['2774'].pitch_limits_rad){
   const pitch=angle+10*Math.PI/180
   for(let j=-6;j<=6;j++)check({yaw:j*Math.PI/6,pitch})
   for(const yaw of [-Math.PI,0,Math.PI])for(let j=1;j<=16;j++)check({yaw,fold:j/48,pitch})
 }
 if(i===1)for(const yaw of [-Math.PI,Math.PI])for(let j=0;j<=20;j++)check({yaw,fold:j/20})
 for(let j=0;j<=120;j++)check({special:3.6*j/120})
 if(i===2)for(const pitch of [-Math.PI/15,Math.PI*2/15])for(let j=0;j<=16;j++)check({sight:j/16,pitch})
 }
 const limits={}
 for(const n of ['Roof','Hull','Dome','Roll','ElectricalBay','RollStand','TrimYaw','Body']){
   pose()
   const b=new T.Box3().setFromObject(node(n),true)
   limits[n]=[b.min,b.max].map(v=>v.toArray().map(x=>+(x*1000).toFixed(2)))
 }
 if(!process.argv.includes('--trace'))console.log(limits)
 const rec={model:info.key,limits,dims,tests:tests.map(t=>t.label),count,collisions:Object.fromEntries(fails)}
 console.log(info.key,dims,count,Object.keys(rec.collisions).length)
 results.push(rec)
}
if(!process.argv.includes('--trace'))writeFileSync(new URL('td-clearance.json',out),JSON.stringify(results,null,2))
if(results.some(r=>Object.keys(r.collisions).length>0))process.exitCode=1
