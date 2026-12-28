import assert from 'node:assert/strict'
import {MeshBVH} from 'three-mesh-bvh'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {readFileSync} from 'node:fs'
import {prepareRobotScene} from '../frontend/src/customModels.ts'
import {bindFoldingInfantry} from '../frontend/src/foldingInfantry.ts'
import {bindLauncherRollers} from '../frontend/src/robotRig.ts'

// Run with bun scripts/njust_clearance.mjs. Check the assembled game model,
// including the replacement motors, rather than only the exported shells.
const url='/assets/rm27/NJUST.glb'
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'')
const root=prepareRobotScene(scene,url,false),get=n=>root.getObjectByName(n)
const fold=bindFoldingInfantry(root),spin=bindLauncherRollers(root)
const pitch=get('GunPitch'),yaw=get('Turret')
const geometries=new Map()
function meshes(node,exclude){
 const list=[]
 function visit(o){
  if(o===exclude)return
  if(o.isMesh){
   if(!geometries.has(o.geometry)){
    const mm=o.geometry.clone().scale(1000,1000,1000)
    // Rounded edges can have coincident vertices at the radius limit.
    // Zero-area triangles give false positives in the separating-axis test.
    const tri=new T.Triangle(),idx=mm.index?.array??Array.from({length:mm.attributes.position.count},(_,i)=>i),valid=[]
    for(let i=0;i<idx.length;i+=3){
     tri.setFromAttributeAndIndices(mm.attributes.position,idx[i],idx[i+1],idx[i+2])
     if(tri.getArea()>0)valid.push(idx[i],idx[i+1],idx[i+2])
    }
    mm.clearGroups()
    mm.setIndex(valid)
    mm.boundsTree=new MeshBVH(mm)
    geometries.set(o.geometry,mm)
   }
   list.push(o)
  }
  for(const child of o.children)visit(child)
 }
 visit(node)
 assert(list.length)
 return list
}
const moving=meshes(pitch),fixed=meshes(yaw,pitch),base=meshes(get('Chassis'),yaw)
const drive=['DriveLeft','DriveRight','Launcher3508Motors','NjustHubLeft','NjustHubRight'].flatMap(n=>meshes(get(n)))
const housing=meshes(get('WheelHousing')),charge=meshes(get('NjustCharge'))
const links=['SightRear','SightFront'].flatMap(n=>meshes(get(n)))
const sight=meshes(get('Sight')),tube=meshes(get('MuzzleSpeedModule')),vt=meshes(get('VT03'))
const inverse=new T.Matrix4(),rel=new T.Matrix4()
function clear(left,right,pose){
 for(const a of left){
  inverse.copy(a.matrixWorld).invert()
  for(const b of right){
   rel.multiplyMatrices(inverse,b.matrixWorld)
   rel.elements[12]*=1000;rel.elements[13]*=1000;rel.elements[14]*=1000
   if(geometries.get(a.geometry).boundsTree.intersectsGeometry(geometries.get(b.geometry),rel))
    assert.fail([pose,a.parent.name,a.name,a.material.name,b.parent.name,b.name,b.material.name].join(' '))
  }
 }
}
// Looking straight down through both guards must reach the actual tyre.
fold(0)
root.updateMatrixWorld(true)
for(const name of ['DriveLeft','DriveRight']){
 const wheel=get(name)
 const eye=wheel.getWorldPosition(new T.Vector3()).add(new T.Vector3(.016,.08,0))
 const hit=new T.Raycaster(eye,new T.Vector3(0,-1,0)).intersectObject(root,true)[0]
 assert.equal(hit?.object.name,name)
}
const corners=Array.from({length:4},(_,i)=>{
 const wheel=get('Wheel_'+i)
 const fork=get('Fork'+i)
 const arms=['Top','Bottom'].map(end=>get('Bar'+i+end))
 return {wheel,fork,arms,tyre:meshes(wheel),guard:meshes(get('NjustGuard'+i)),links:arms.map(o=>meshes(o)),carrier:meshes(fork,get('WheelBase'+i))}
})
const hull=meshes(get('Chassis'),yaw).filter(o=>o.parent===get('Chassis'))
const armor=Array.from({length:4},(_,i)=>meshes(get('PlateMount'+i))).flat()
const spec=JSON.parse(readFileSync('player/catalog.json'))['drive/models'].models[2734]
for(let i=0;i<=150;i++){
 const t=i/150
 pitch.rotation.z=(i%2?24:-12)*Math.PI/180
 fold(t)
 spin(t*Math.PI*2)
 root.updateMatrixWorld(true)
 if(i===0||i===150){
  const size=new T.Box3().setFromObject(root,true).getSize(new T.Vector3())
  const [length,width]=i===0?spec.stowed_m:spec.extended_m
  assert(Math.abs(size.x-length)<1e-6&&Math.abs(size.z-width)<1e-6)
 }
 for(const {wheel,fork,arms,tyre,guard,links,carrier} of corners){
  for(const [j,arm] of arms.entries()){
   const end=arm.localToWorld(new T.Vector3(.128,0,0))
   const hub=fork.localToWorld(new T.Vector3(0,j===0 ? .020 : -.020,0))
   assert(end.distanceTo(hub)<1e-6,arm.name+" at "+i)
  }
  wheel.rotation.z=t*Math.PI*2
  wheel.updateMatrixWorld(true)
  clear(tyre,carrier,i)
  clear([...tyre,...carrier,...links.flat()],armor,i)
  clear(guard,links.flat(),i)
  clear(links[0],links[1],i)
  clear([...guard,...tyre,...links.flat()],hull,i)
 }
 clear(drive,housing,i)
 clear(drive,charge,i)
 clear([...links,...sight],tube,i)
 clear(links,vt,i)
 clear(sight,housing,i)
 clear([...links,...sight],fixed,i)
}
for(let i=0;i<72;i++){
 yaw.rotation.y=i*Math.PI/36
 pitch.rotation.z=(-12+i%37)*Math.PI/180
 fold(0)
 root.updateMatrixWorld(true)
 clear(moving,fixed,i)
 clear([...moving,...fixed],base,i)
}
console.log('NJUST clearance passed')
