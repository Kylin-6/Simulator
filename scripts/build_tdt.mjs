// Reproduce the game TDT model and 120 Hz folding envelope from the reviewed rig.
import {writeFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {build,deg,tdtWheel} from './tunnel_trio/models.mjs'
import {tdtEye} from '../frontend/src/tdt.ts'
import rules from '../config/rules.json' with {type:'json'}

const {root,pose,body}=build(1),get=name=>root.getObjectByName(name)
// The reviewed rig takes offsets from -19 degrees. Game limits are absolute.
const [down,up]=rules.robot_designs['2774'].pitch_limits_rad
const heights=[],angles=[down, -19*deg, 0, up].map(pitch=>pitch+19*deg)
for(let i=0;i<=48;i++){
  let top=0
  for(const yaw of (i<16?[-Math.PI,0,Math.PI]:[0]))for(const pitch of (i<16?angles:[0])){
    pose({fold:i/48,yaw,pitch})
    top=Math.max(top,new T.Box3().setFromObject(root,true).max.y)
  }
  heights.push(Math.ceil(top*1e9)/1e9)
}
writeFileSync(new URL('../simulation/src/tdt_envelope.in',import.meta.url),JSON.stringify(heights)+'\n')
pose()
body.name='Chassis'
body.userData.rm27='TDT'
const turret=get('MainYaw')
turret.name='Turret'
get('Pitch').name='GunPitch'
// The annotation fixes the neutral lens position. Carry the offset on
// the large yaw bearing, upstream of roll, fine yaw and gun pitch.
const pan=new T.Group(),tilt=new T.Group(),eye=new T.Group()
pan.name='TdtSightYaw'
tilt.name='TdtSightPitch'
eye.name='OpticalCenter'
pan.position.copy(turret.worldToLocal(tdtEye.clone()))
turret.add(pan)
pan.add(tilt)
tilt.add(eye)
for(let i=0;i<4;i++){
  const wheel=get('Omni'+i),carrier=wheel.parent
  const hub=new T.Group()
  hub.position.y=-tdtWheel.radius
  carrier.add(hub)
  hub.add(wheel)
  wheel.position.y=tdtWheel.radius
  wheel.name='Wheel_'+i
}
// Preserve the STEP face and normal. Game LI01 faces +X; the review mesh faces +Z.
const bar=get('LI01'),windowMesh=bar.children.find(o=>o.material.name==='TeamBlue')
const face=windowMesh.geometry.boundingBox.max.z
bar.translateZ(face)
bar.rotateY(-Math.PI/2)
bar.userData.li01Module=true
bar.clear()
windowMesh.geometry.translate(0,0,-face).rotateY(Math.PI/2)
bar.add(windowMesh)
root.scale.setScalar(1)
root.traverse(o=>{
  o.position.multiplyScalar(.001)
  if(o.isMesh){
    o.geometry.scale(.001,.001,.001)
    if(o.material.name==='TeamBlue')o.material.name='TeamGlow'
  }
})
root.updateMatrixWorld(true)
globalThis.FileReader=class{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}}
const bytes=await new GLTFExporter().parseAsync(root,{binary:true,trs:true})
writeFileSync(new URL('../frontend/public/assets/rm27/TDT.glb',import.meta.url),new Uint8Array(bytes))
console.log(bytes.byteLength,heights[0],heights.at(-1))
