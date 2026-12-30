import assert from 'node:assert/strict'
import {MeshBVH} from 'three-mesh-bvh'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {readFileSync} from 'node:fs'
import {prepareRobotScene} from '../frontend/src/customModels.ts'
import {bindFoldingInfantry} from '../frontend/src/foldingInfantry.ts'
import rules from '../config/rules.json' with {type:'json'}

// Work in millimetres. In a GLB several separate components can share
// one material batch, so mesh-level bounding boxes cannot prove contact.
function geometry(positions){
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.computeBoundingBox()
 g.boundsTree=new MeshBVH(g)
 return g
}
function islands(mesh){
 mesh.updateMatrix()
 const g=mesh.geometry,p=g.attributes.position
 const parent=Array.from({length:p.count},(_,i)=>i)
 const root=i=>parent[i]===i?i:(parent[i]=root(parent[i]))
 const join=(a,b)=>{parent[root(a)]=root(b)}
 const seen=new Map(),point=new T.Vector3()
 for(let i=0;i<p.count;i++){
  const key=point.fromBufferAttribute(p,i).multiplyScalar(1e6).round().toArray().join(',')
  if(seen.has(key))join(i,seen.get(key))
  else seen.set(key,i)
 }
 const ids=g.index?.array??parent.map((_,i)=>i)
 for(let i=0;i<ids.length;i+=3){
  join(ids[i],ids[i+1]);join(ids[i+1],ids[i+2])
 }
 const groups=new Map()
 for(const i of ids){
  const k=root(i)
  if(!groups.has(k))groups.set(k,[])
  groups.get(k).push(...point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrix).multiplyScalar(1000).toArray())
 }
 return Array.from(groups.values(),geometry)
}
function checkCabin(tray){
 const parts=tray.children.filter(o=>o.isMesh&&o.name!=='UW01Cable').flatMap(islands)
 const matrix=new T.Matrix4(),epsilon=.025
 const contacts=parts.map(()=>[])
 for(const [i,a] of parts.entries()){
  const box=a.boundingBox.clone().expandByScalar(epsilon)
  for(let j=0;j<i;j++){
   const b=parts[j]
   if(!box.intersectsBox(b.boundingBox))continue
   const hit=a.boundsTree.intersectsGeometry(b,matrix)||a.boundsTree.closestPointToGeometry(b,matrix,{},null,0,epsilon)
   if(hit===true||hit&&hit.distance<=epsilon){contacts[i].push(j);contacts[j].push(i)}
  }
 }
 const start=parts.findIndex(p=>p.boundingBox.containsPoint(new T.Vector3(-130,7,0)))
 assert(start>=0)
 const connected=new Set([start])
 for(const i of connected)for(const j of contacts[i])connected.add(j)
 console.log('ORIGIN cabin',connected.size,'/',parts.length)
 for(const [i,p] of parts.entries())if(!connected.has(i)){
  const b=p.boundingBox
  console.log('detached',i,b.getCenter(new T.Vector3()).toArray().map(v=>+v.toFixed(2)),b.getSize(new T.Vector3()).toArray().map(v=>+v.toFixed(2)))
 }
 return connected.size===parts.length
}
let passed=true
const panOnly=process.argv.includes('--origin-pan')
for(const slot of panOnly?[2735]:[2735,2734]){
 const {asset:url,pitch_limits_rad:[lo,hi]}=rules.robot_designs[slot]
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'')
 const root=prepareRobotScene(scene,url,false),get=n=>root.getObjectByName(n)
 const fold=bindFoldingInfantry(root)
 if(slot===2735&&!checkCabin(get('OriginElectronics')))passed=false
 const geometries=new Map(),boxes=new Map(),failures=new Set()
 function meshes(o,skip=[]){
  if(skip.includes(o))return []
  if(!o.isMesh)return o.children.flatMap(c=>meshes(c,skip))
  const g=o.geometry
  if(!g.boundingBox)g.computeBoundingBox()
  if(!geometries.has(g)){
   const p=g.attributes.position,ids=g.index?.array??Array.from({length:p.count},(_,i)=>i)
   const vertices=[],tri=new T.Triangle()
   for(let i=0;i<ids.length;i+=3){
    tri.setFromAttributeAndIndices(p,ids[i],ids[i+1],ids[i+2])
    if(tri.getArea()>0)for(const v of [tri.a,tri.b,tri.c])vertices.push(v.x*1000,v.y*1000,v.z*1000)
   }
   geometries.set(g,geometry(vertices))
  }
  boxes.set(o,new T.Box3())
  return [o]
 }
 const pitch=get('GunPitch'),arm=get('PitchCrank'),rounds=get('FeedRounds')
 const fixed=meshes(get('Turret'),[pitch,arm,rounds]),moving=meshes(pitch),link=meshes(arm)
 const hub=meshes(get('YawOutput'))
 const guide=meshes(get('Gooseneck'),[rounds])
 const balls=meshes(rounds),outlet=[...meshes(get('ChassisOutlet')),...meshes(get('FeedSleeve'))]
 const rel=new T.Matrix4(),inverse=new T.Matrix4()
 function clear(left,right,angle){
  for(const a of left){
   inverse.copy(a.matrixWorld).invert()
   for(const b of right){
    if(!boxes.get(a).intersectsBox(boxes.get(b)))continue
    const key=[a.parent.name,a.material.name,b.parent.name,b.material.name].join(' / ')
    if(failures.has(key))continue
    rel.multiplyMatrices(inverse,b.matrixWorld)
    for(const i of [12,13,14])rel.elements[i]*=1000
    // Require an actual triangle pair. Lathed caps contain coincident
    // seam vertices, which can give a false positive in the box shortcut.
    const line=new T.Line3()
    const hit=geometries.get(a.geometry).boundsTree.bvhcast(geometries.get(b.geometry).boundsTree,rel,{intersectsTriangles(t,u){
     return t.getArea()>1e-8&&u.getArea()>1e-8&&t.intersectsTriangle(u,line,true)
    }})
    if(hit){
     const point=line.start.multiplyScalar(.001).applyMatrix4(a.matrixWorld)
     failures.add(key);console.log(slot,angle,key,get('Turret').worldToLocal(point).multiplyScalar(1000).toArray())
    }
   }
  }
 }
 const pan=slot===2735?meshes(get('OriginYawPan')):[]
 const aroundPan=pan.length?[...moving,...link,...guide,...meshes(get('Pitch4310'))]:[]
 let nearest=Infinity,contact
 function measurePan(angle){
  clear(pan,aroundPan,angle)
  for(const a of pan){
   inverse.copy(a.matrixWorld).invert()
   for(const b of aroundPan){
    if(Number.isFinite(nearest)&&!boxes.get(a).clone().expandByScalar(nearest*.001).intersectsBox(boxes.get(b)))continue
    rel.multiplyMatrices(inverse,b.matrixWorld)
    for(const i of [12,13,14])rel.elements[i]*=1000
    const hit=geometries.get(a.geometry).boundsTree.closestPointToGeometry(geometries.get(b.geometry),rel,{}, {},0,nearest)
    if(hit&&hit.distance<nearest){
     nearest=hit.distance
     contact=[angle,a.material.name,b.parent.name,b.material.name]
    }
   }
  }
 }
 const count=Math.round((hi-lo)*360/Math.PI)
 for(let i=0;i<=count;i++){
  pitch.rotation.z=lo+(hi-lo)*i/count
  get('Turret').rotation.y=Math.PI*2*i/count
  fold(0)
  root.updateMatrixWorld(true)
  for(const [o,box] of boxes)box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)
  const angle=+(pitch.rotation.z*180/Math.PI).toFixed(2)
  if(pan.length)measurePan(angle)
  if(panOnly)continue
  clear(moving,fixed,angle);clear(link,fixed,angle);clear(link,moving,angle)
  clear(guide,outlet,angle);clear(guide,hub,angle)
  clear(balls,[...moving,...fixed,...outlet],angle)
  for(let j=1;j<balls.length;j++)assert(balls[j].parent.position.distanceTo(balls[j-1].parent.position)>.0168)
 }
 if(pan.length){
  console.log('OriginYawPan minimum (mm)',nearest,contact)
  assert(Number.isFinite(nearest)&&nearest>0)
 }
 if(failures.size)passed=false
 console.log(slot,count+1,'positions,',failures.size,'intersections')
}
assert(passed)
