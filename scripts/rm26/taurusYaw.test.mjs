import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshBVH} from 'three-mesh-bvh'
import {prepareRobotScene} from '../../frontend/src/customModels.ts'
import {bindFoldingInfantry} from '../../frontend/src/foldingInfantry.ts'
const url='/assets/rm27/Taurus3.glb'
const bytes=readFileSync((process.argv.includes('--dist')?'frontend/dist':'frontend/public')+url)
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
const robot=prepareRobotScene(scene,url,false)
const pose=bindFoldingInfantry(robot)
const yaw=robot.getObjectByName('Turret'),head=robot.getObjectByName('GunPitch')
const fixed=[],moving=[]
robot.traverse(o=>{
  if(!o.isMesh||!o.visible)return
  let root=o
  while(root&&root!==yaw)root=root.parent
  ;(root?moving:fixed).push(o)
  o.geometry.boundsTree??=new MeshBVH(o.geometry)
})
const contacts=new Map(),drivetrain=new Set()
const bounds=o=>o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)
const sideGaps={}
function check(deg,fold=0,pitch=0){
  yaw.rotation.y=deg*Math.PI/180
  head.rotation.z=pitch*Math.PI/180
  pose(fold)
  robot.updateMatrixWorld(true)
  const still=fixed.map(o=>[o,bounds(o)])
  for(const o of moving){
    const box=bounds(o)
    for(const [f,b] of still){
      if(!box.clone().expandByScalar(.02).intersectsBox(b))continue
      const t=f.geometry.boundsTree,inv=f.matrixWorld.clone().invert().multiply(o.matrixWorld)
      const key=o.name+' vs '+f.name
      if(Math.abs(deg)===90&&pitch===0&&fold===0&&f.name==='TaurusCarbon_Frame'&&['FeedBase_Frame','ElevationLink_Frame','TaurusLiftMotor_Frame','FeedSpine_Frame'].includes(o.name)){
        sideGaps[deg+' '+o.name]=t.closestPointToGeometry(o.geometry,inv).distance*1000
      }
      if(!b.intersectsBox(box)||!t.intersectsGeometry(o.geometry,inv))continue
      // The bearing seat, belt and slip ring mate with the output pulley.
      // Report these separately from contacts with the rotating structure.
      if(['YawOutputPulley_Frame','SlipRingOutlet_Frame'].includes(o.name)&&['Chassis_Frame','SlipRing2042_Frame'].includes(f.name)){
        if(o.name==='SlipRingOutlet_Frame')assert(box.min.y>=b.max.y-1e-7,key)
        drivetrain.add(key)
        continue
      }
      if(!contacts.has(key))contacts.set(key,[])
      contacts.get(key).push([deg,fold,pitch])
    }
  }
}
for(const a of [90,-90])check(a)
console.log('Side clearances mm',sideGaps)
for(let i=0;i<=60;i++)check(0,i/60)
for(let a=-180;a<180;a++){
  check(a)
  if(a%5===0){check(a,0,-20);check(a,0,60)}
}
console.log('Drive interfaces',Array.from(drivetrain))
for(const [key,hits] of contacts)console.log(key,hits.length,hits[0],hits.at(-1))
// Preserve the source interference. Never move the pivot to pass this test.
// Only the motor / drive flange pair was confirmed on unmeshed STEP solids.
// Negative pitch is the legacy simulation limit, not a documented CAD stop.
const pair='TaurusLiftMotor_Frame vs YawMotorPulley_Frame'
const levelHits=contacts.get(pair)??[]
assert(levelHits.some(([a,f,p])=>a===90&&!f&&!p))
assert(!levelHits.some(([a])=>a===-90))
for(const [key,hits] of contacts)for(const [angle,fold,pitch] of hits){
  assert.equal(fold,0,'fold contact '+key)
  if(key===pair)continue
  assert.equal(pitch,-20,key+' at yaw '+angle)
  assert(['TaurusCarbon_Frame','LightBarHousing','LightBarMain'].includes(key.split(' vs ')[1]),key)
}
if(process.argv.includes('--strict'))assert.equal(contacts.size,0)
assert.equal(Object.keys(sideGaps).length,8)
assert(Math.min(...Object.values(sideGaps))>9)
