// Verify the exported lift assembly against the sliding chassis, including the
// recessed tube, optical housings, screw carriage and all four guide runners.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshBVH} from 'three-mesh-bvh'

const rules=JSON.parse(readFileSync(new URL('../../config/rules.json',import.meta.url),'utf8'))
const design=rules.robot_designs[2776]
const bytes=readFileSync(new URL('../../frontend/public'+design.asset,import.meta.url))
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
const get=name=>{const node=scene.getObjectByName(name);assert(node,name);return node}
const table=get('LiftTable'),head=get('GunPitch'),yaw=get('Turret')
const tracks=get('Chassis').userData.foldTracks
assert.deepEqual(tracks.map(([name])=>name),['Chassis','FrontFrame',table.name,'WheelbaseLink','LowerGrille'])
const keys=tracks[2][1]
assert.equal(keys.length,61*7)
scene.updateMatrixWorld(true)
const moving=new Set(),fixed=[],bounds=new Map()
for(const assembly of [table,get('LowerGrille')]){
  assembly.traverse(node=>{if(node.isMesh)moving.add(node)})
}
scene.traverse(node=>{
  if(!node.isMesh)return
  const g=node.geometry
  g.boundsTree??=new MeshBVH(g)
  g.computeBoundingBox()
  bounds.set(node,g.boundingBox.clone().applyMatrix4(node.matrixWorld))
  if(!moving.has(node))fixed.push(node)
})
assert.ok(moving.size&&fixed.length)
// In each wheel's local frame, the entire swept tread is contained in a
// cylinder about Z. Check the front magazine against that cylinder at all
// phases of wheel rotation, including the corners above the front rollers.
for(const name of ['Wheel_2','Wheel_3']){
  const wheel=get(name),inverse=wheel.matrixWorld.clone().invert()
  let radius=0,inner=Infinity
  wheel.traverse(o=>{
    if(!o.isMesh)return
    const matrix=inverse.clone().multiply(o.matrixWorld)
    const vertices=o.geometry.attributes.position,v=new T.Vector3()
    for(let i=0;i<vertices.count;i++){
      v.fromBufferAttribute(vertices,i).applyMatrix4(matrix)
      radius=Math.max(radius,Math.hypot(v.x,v.y))
      inner=Math.min(inner,v.z)
    }
  })
  assert(radius>0&&Number.isFinite(inner))
  get('FrontMagazine').traverse(o=>{
    if(!o.isMesh)return
    const matrix=inverse.clone().multiply(o.matrixWorld)
    const {index,attributes}=o.geometry,box=new T.Box3(),v=new T.Vector3()
    for(let i=0;i<index.count;i+=3){
      box.makeEmpty()
      for(let j=i;j<i+3;j++){
        box.expandByPoint(v.fromBufferAttribute(attributes.position,index.getX(j)).applyMatrix4(matrix))
      }
      const x=Math.max(0,box.min.x,-box.max.x),y=Math.max(0,box.min.y,-box.max.y)
      assert(box.max.z<inner||Math.hypot(x,y)>radius,name+' / '+o.name)
    }
  })
}
// Verify that a rear view reaches actual hardware through both grilles.
for(const [cover,inside,u,v] of [
  ['YawRearHatch','YawElectronics',32.8,-5.68],
  ['PitchRearHatch','PitchElectronics',18,46]
]){
  const panel=get(cover),hardware=get(inside)
  assert.equal(panel.parent,hardware.parent)
  const origin=panel.localToWorld(new T.Vector3(u*.001,v*.001,.008))
  const ray=new T.Raycaster(origin,new T.Vector3(0,0,-1).transformDirection(panel.matrixWorld),0,.05)
  const hit=ray.intersectObjects([panel,hardware],true)[0]
  assert.equal(hit?.object.parent,hardware,cover+' vent should reveal its equipment')
}
// Sweep the pitch cover past the fixed yaw guard, including the twin struts.
const pitchParts=[],yawParts=[],newParts=new Set()
for(const name of ['YawRearHatch','PitchRearHatch','YawElectronics','PitchElectronics']){
  get(name).traverse(o=>{if(o.isMesh)newParts.add(o)})
}
head.traverse(o=>{if(o.isMesh)pitchParts.push(o)})
yaw.traverse(o=>{if(o.isMesh&&!pitchParts.includes(o))yawParts.push(o)})
for(let step=0;step<=36;step++){
  head.rotation.z=T.MathUtils.lerp(...design.pitch_limits_rad,step/36)
  scene.updateMatrixWorld(true)
  for(const a of yawParts)for(const b of pitchParts){
    if(!newParts.has(a)&&!newParts.has(b))continue
    const relative=a.matrixWorld.clone().invert().multiply(b.matrixWorld)
    assert(!a.geometry.boundsTree.intersectsGeometry(b.geometry,relative),
      'rear cover pitch '+step+' / '+a.name+' / '+b.name)
  }
}
head.rotation.z=0
const guards=[],turretMeshes=new Set()
for(const guard of [get('LowerGrille'),get('UpperGrille')]){
  guard.traverse(o=>{if(o.isMesh)guards.push(o)})
}
const withGuards=fixed.concat(guards)
yaw.traverse(o=>{if(o.isMesh)turretMeshes.add(o)})
function check(label){
  scene.updateMatrixWorld(true)
  for(const base of guards)bounds.get(base).copy(base.geometry.boundingBox).applyMatrix4(base.matrixWorld)
  for(const base of fixed)bounds.get(base).copy(base.geometry.boundingBox).applyMatrix4(base.matrixWorld)
  for(const part of moving){
    const box=bounds.get(part).copy(part.geometry.boundingBox).applyMatrix4(part.matrixWorld)
    for(const base of turretMeshes.has(part)?withGuards:fixed){
      if(!box.intersectsBox(bounds.get(base)))continue
      const relative=base.matrixWorld.clone().invert().multiply(part.matrixWorld)
      assert(!base.geometry.boundsTree.intersectsGeometry(part.geometry,relative),
        label+' · '+part.name+' / '+base.name)
    }
  }
}
function fold(index){
  for(const [name,data] of tracks){
    get(name).position.fromArray(data,index*7)
    get(name).quaternion.fromArray(data,index*7+3)
  }
}
const frontParts=[]
get('FrontFrame').traverse(o=>{if(o.isMesh)frontParts.push(o)})
const link=get('WheelbaseLink'),pin=get('FrontLinkPin')
for(let i=0;i<=60;i++){
  fold(i)
  check('fold sample '+i)
  for(const name of ['FrontServiceCover','RightFairing','LeftFairing','LI01'])get(name).traverse(part=>{
    if(!part.isMesh)return
    for(const base of frontParts){
      if(!bounds.get(part).intersectsBox(bounds.get(base)))continue
      const relative=base.matrixWorld.clone().invert().multiply(part.matrixWorld)
      assert(!base.geometry.boundsTree.intersectsGeometry(part.geometry,relative),
        name+' sample '+i+' / '+base.name)
    }
  })
  link.traverse(part=>{
    if(!part.isMesh)return
    for(const base of moving){
      if(part===base||!bounds.get(part).intersectsBox(bounds.get(base)))continue
      const relative=base.matrixWorld.clone().invert().multiply(part.matrixWorld)
      assert(!base.geometry.boundsTree.intersectsGeometry(part.geometry,relative),
        'link sample '+i+' / '+base.name)
    }
  })
  const end=link.localToWorld(new T.Vector3(.17,0,0))
  assert(end.distanceTo(pin.getWorldPosition(new T.Vector3()))<2e-7,'link pin '+i)
}
fold(0)
for(let angle=0;angle<360;angle+=2){
  yaw.rotation.y=T.MathUtils.degToRad(angle)
  for(const pitch of [0,...design.pitch_limits_rad]){
    head.rotation.z=pitch
    check('yaw '+angle+'°, pitch '+T.MathUtils.radToDeg(pitch)+'°')
  }
}
console.log('DreamChaser7 · front wheels clear magazine, 61 lift positions and 540 yaw/pitch combinations clear the chassis')
