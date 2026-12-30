import assert from 'node:assert/strict'
import {Drive} from './trial.mjs'
import rules from '../../config/rules.json' with {type:'json'}
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {createHash} from 'node:crypto'
import revisions from '../../frontend/src/rm26Assets.json' with {type:'json'}
import {Box3,Vector3} from 'three'
import {bindFoldingInfantry} from '../../frontend/src/foldingInfantry.ts'
import {prepareRobotScene} from '../../frontend/src/customModels.ts'

for(const name of ['Taurus3','Taurus3National','Taurus7']){
 const url='/assets/rm27/'+name+'.glb'
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'')
 const robot=prepareRobotScene(scene,url,false)
 const get=k=>{const n=robot.getObjectByName(k);assert(n,name+' '+k);return n}
 const pose=bindFoldingInfantry(robot)
 {
   const drive=new Drive(robot,rules.robot_designs[name==='Taurus7'?2775:2736])
   drive.auto=true
   let clearance=Infinity
   for(let j=0;j<1600&&!drive.done;j++){
     drive.step(1/120)
     if(drive.inside)clearance=Math.min(clearance,.25-drive.box.top)
   }
   assert(drive.done&&drive.fold===0&&Number.isFinite(clearance)&&clearance>0)
   console.log(name,'tunnel clearance mm',clearance*1000)
   drive.reset()
 }
 if(name==='Taurus3National'){
   for(const k of ['FI02','UW01','LeftRoller','RightRoller','NationalYawCartridge','NationalSlipRingBay'])get(k)
   const mount=get('PitchMount'),yaw=get('Turret')
   assert.equal(mount.parent,yaw)
   assert.equal(get('AftBay').parent,yaw)
   for(const key of ['TaurusComputer','UW01'])assert.equal(get(key).parent,get('AftBay'))
   assert.equal(robot.getObjectsByProperty('name','UW01').length,1)
   for(const key of ['FeedBridge','ElevationLink'])assert.equal(get(key).parent,mount,key)
   assert(!robot.getObjectByName('Radar')&&!robot.getObjectByName('SmallYaw'))
   yaw.rotation.y=.7
   pose(0)
   assert(Math.abs(yaw.rotation.y-.7)<1e-6)
   pose(1)
   assert.equal(mount.rotation.y,0)
   const box=new Box3().setFromObject(robot,true)
   console.log(name,'folded mm',box.max.y*1000)
   assert(box.max.y<.25)
   continue
 }
 if(name==='Taurus7'){
   assert.equal(createHash('sha256').update(readFileSync('frontend/public'+url)).digest('hex').slice(0,12),revisions[url])
   assert.equal(get('AftBay').parent,get('Turret'))
   assert.equal(get('Radar').parent,get('Turret'))
   assert.equal(get('SmallYaw').parent,get('Turret'))
   assert.equal(get('UW01').parent,get('AftBay'))
   continue
 }
 for(const key of ['FI02','VT03Inverted','UW01','Launcher3508Motors','LeftRoller','RightRoller','TaurusLiftMotor','TaurusPitchMotor','YawMotorPulley','TaurusFeeder']){
   const node=get(key)
   assert(!new Box3().setFromObject(node,true).isEmpty(),key)
 }
 for(let i=0;i<4;i++){
   const wheel=get('Wheel_'+i),motor=get('TaurusDrive'+i)
   assert.equal(motor.parent,wheel.parent)
   const c=wheel.worldToLocal(motor.getWorldPosition(new Vector3()))
   assert(Math.hypot(c.x,c.y)<1e-6&&c.z<0)
 }
 assert(!robot.getObjectByName('SmallYaw')&&!robot.getObjectByName('Radar'))
 assert.equal(get('UW01').parent,get('UwbTray'))
 assert(Math.abs(get('LeftRoller').position.distanceTo(get('RightRoller').position)-.072)<1e-7)
 assert(Math.abs(get('FI02').position.x-.165)<1e-7)
 const yaw=get('Turret')
 for(const angle of [-1,0,1]){
   yaw.rotation.y=angle
   pose(0)
   assert(Math.abs(get('YawMotorPulley').rotation.z-yaw.rotation.y)<1e-7)
 }
 const pc=get('TaurusComputer')
 assert.equal(pc.parent,get('ElevationLink'))
 assert.equal(pc.parent.parent,get('PitchMount'))
 assert.equal(pc.parent.parent.parent,yaw)
 // Contact is expected only at the CAD bracket on the lower arm.
 yaw.rotation.y=0
 const {MeshBVH}=await import('three-mesh-bvh')
 const trees=[]
 pc.traverse(o=>{if(o.isMesh)trees.push([o,new MeshBVH(o.geometry)])})
 const hits={}
 function check(label,p,a){
   yaw.rotation.y=0
   get('GunPitch').rotation.z=a*Math.PI/180
   pose(p)
   robot.updateMatrixWorld(true)
   const b=new Box3().setFromObject(pc,true)
   robot.traverse(o=>{
     if(!o.isMesh||trees.some(([obj])=>obj===o))return
     if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
     if(!o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(b))return
     o.geometry.boundsTree??=new MeshBVH(o.geometry)
     if(trees.some(([obj,t])=>t.intersectsGeometry(o.geometry,obj.matrixWorld.clone().invert().multiply(o.matrixWorld)))){
       const key=o.parent.name+'/'+o.name
       ;(hits[key]??=new Set()).add(label)
     }
   })
 }
 for(let j=0;j<=60;j++)check(j,j/60,0)
 for(let a=-20;a<=60;a++)check('a'+a,0,a)
 console.log('Computer mesh contacts',Object.keys(hits))
 assert.deepEqual(Object.keys(hits),['ElevationLink/ElevationLink_Frame'])
 const centre=p=>{pose(p);robot.updateMatrixWorld(true);return new Box3().setFromObject(pc,true).getCenter(new Vector3())}
 const high=centre(0),low=centre(1)
 console.log('Computer centre mm',high.toArray().map(v=>v*1000),low.toArray().map(v=>v*1000))
 // STEP 4 case + mounting plates, transformed by the assembly origin.
 assert(low.distanceTo(new Vector3(-.1678,.15810,-.04210))<.0001)
 assert(high.distanceTo(new Vector3(-.053295,.300025,-.0421))<.0001)
 get('GunPitch').rotation.z=0
 pose(1)
 const box=new Box3().setFromObject(robot,true)
 console.log(name,'folded bounds mm',box.min.multiplyScalar(1000).toArray(),box.max.multiplyScalar(1000).toArray())
 assert(box.max.y<250)
}
