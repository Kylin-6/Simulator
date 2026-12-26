import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {Vector3,Box3} from 'three'
import {legRig,poseLegs} from '../../frontend/src/robotRig.ts'

import {originPose,buildOrigin,extension} from './origin.mjs'

const source=readFileSync(new URL('../../frontend/public/assets/rm27/balance.glb',import.meta.url))
const {scene}=await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength),'')
const stock=legRig(scene)
const master=buildOrigin(),ec=name=>master.root.getObjectByName(name)
const reference=name=>scene.getObjectByName(name)
const point=o=>o.getWorldPosition(new Vector3()).multiplyScalar(1000)
const axis=o=>new Vector3(-1,0,0).transformDirection(o.matrixWorld)
const scale=ec('Robot').scale.x/1000
const report={scale,samples:101,axisErrorMm:0,pinErrorMm:0,wheelGroundMm:0,poseError:0,overlapMinMm:Infinity,links:[]}
const pairs=['LegR_Thigh','LegL_Thigh'].map((s,i)=>{
 const tube=ec(s+'_Piston'),shaft=ec(s+'_Strut')
 const knee=ec(i?'LegL_Shank':'LegR_Shank')
 const neighbours=[s,knee.name,...['Rocker','Parallel','Crank','Tie','Strut','Piston'].map(x=>s+'_'+x)]
 assert(neighbours.every(name=>ec(name)&&reference(name)))
 // Use the actual projecting rod end and the cylinder wall from the CAD.
 const rod=new Box3(),barrel=new Box3()
 shaft.traverse(o=>{if(o.isMesh)rod.union(o.geometry.boundingBox)})
 tube.traverse(o=>{if(o.isMesh)barrel.union(o.geometry.boundingBox)})
 return {s,neighbours,tube,shaft,knee,axle:ec('Wheel_'+i),stroke:-(rod.min.x+barrel.min.x)*scale*1000}
})
assert(ec('LI01').parent===ec('Yaw'))
for(let j=0;j<=100;j++){
 const fold=j/100,q=originPose(fold)
 if(j===0)assert(Math.abs(q.swing)<1e-8&&Math.abs(q.x+14)<1e-8&&q.y>80)
 if(j===100)assert(q.x < -235&&Math.abs(q.length-extension)<1e-9)
 master.pose({fold})
 const length=q.length/scale-stock.geometry.cadRadiusDelta
 poseLegs(stock,[length,length],[],q.swing)
 for(const {s,neighbours,tube,shaft,knee,axle,stroke} of pairs){
  for(const name of neighbours){
   const a=ec(name),b=reference(name)
   report.poseError=Math.max(report.poseError,a.position.distanceTo(b.position),1-Math.abs(a.quaternion.dot(b.quaternion)))
  }
  const v=point(tube).sub(point(shaft)),dist=v.length()
  const sleeve=point(knee).addScaledVector(new Vector3(0,-1,0).transformDirection(knee.matrixWorld),48.6*scale)
  const end=point(knee).addScaledVector(new Vector3(0,-1,0).transformDirection(knee.matrixWorld),stock.geometry.lower_m*scale*1000)
  const wheel=point(axle)
  report.wheelGroundMm=Math.max(report.wheelGroundMm,Math.abs(wheel.y-53))
  report.pinErrorMm=Math.max(report.pinErrorMm,sleeve.distanceTo(point(tube)),Math.hypot(end.x-wheel.x,end.y-wheel.y))
  report.axisErrorMm=Math.max(report.axisErrorMm,v.distanceTo(axis(shaft).multiplyScalar(dist)),v.distanceTo(axis(tube).multiplyScalar(-dist)))
  report.overlapMinMm=Math.min(report.overlapMinMm,stroke-dist)
  if(j%25===0)report.links.push({fold,s,spanMm:dist,rodPin:point(shaft).toArray(),tubePin:point(tube).toArray(),wheel:wheel.toArray()})
 }
}
for(const k of ['poseError','pinErrorMm','axisErrorMm','wheelGroundMm'])assert(report[k]<1e-6,k)
assert(report.overlapMinMm>0)
console.log(report.overlapMinMm,report.pinErrorMm,report.links.filter(l=>l.s==="LegR_Thigh").map(l=>l.wheel))
