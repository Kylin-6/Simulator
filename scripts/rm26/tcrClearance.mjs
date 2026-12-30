// node scripts/rm26/tcrClearance.mjs [--yaw]
// Measured in the game meshes, before the millimetre-to-metre export.
import assert from 'node:assert/strict'
import * as T from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {carbon} from '../tunnel_trio/parts.mjs'
import {build,vehicles} from './vehicles.mjs'

function meshes(node,...except){
  const items=[]
  function visit(o){
    if(except.includes(o))return
    if(o.isMesh)items.push(o)
    else o.children.forEach(visit)
  }
  visit(node)
  return items
}
function update(o){
  const g=o.geometry
  if(!g.boundingBox)g.computeBoundingBox()
  o.box??=new T.Box3()
  o.box.copy(g.boundingBox).applyMatrix4(o.matrixWorld)
}
function separationSq(a,b){
  const dx=Math.max(0,a.min.x-b.max.x,b.min.x-a.max.x)
  const dy=Math.max(0,a.min.y-b.max.y,b.min.y-a.max.y)
  const dz=Math.max(0,a.min.z-b.max.z,b.min.z-a.max.z)
  return dx*dx+dy*dy+dz*dz
}
function triangleBounds(t,box){
  box.min.copy(t.a).min(t.b).min(t.c)
  box.max.copy(t.a).max(t.b).max(t.c)
}
const tree=g=>g.boundsTree??=new MeshBVH(g,{maxLeafTris:5})
const boxA=new T.Box3(),boxB=new T.Box3()
// At a horizontal face a triangle can touch its plane at just one vertex.
// An intersection of the extended planes can lie well outside both triangles.
// Only override a zero if a separating axis proves the projections disjoint.
function verifiedDistance(a,b){
  const d=a.distanceToTriangle(b)
  if(d!==0)return d
  const axis=new T.Vector3(),line=new T.Line3()
  for(const t of [a,b])for(const [i,j] of [['a','b'],['b','c'],['c','a']]){
    axis.set(t[i].z-t[j].z,0,t[j].x-t[i].x).normalize()
    const p=[a.a,a.b,a.c].map(v=>v.dot(axis)),q=[b.a,b.b,b.c].map(v=>v.dot(axis))
    if(Math.max(...p)+1e-6>=Math.min(...q)&&Math.max(...q)+1e-6>=Math.min(...p))continue
    let min=Infinity
    for(const [face,edges] of [[a,b],[b,a]])for(const [start,end] of [['a','b'],['b','c'],['c','a']]){
      line.set(edges[start],edges[end])
      min=Math.min(min,face.closestPointToSegment(line))
    }
    return min
  }
  return 0
}
// Work in a common frame so scaled rollers also have world-space distances.
// Reject a subtree when its box is already farther than the best mesh pair.
function distance(a,b,best){
  const ma=a.matrixWorld,mb=b.matrixWorld
  tree(a.geometry).shapecast({
    intersectsBounds:box=>separationSq(boxA.copy(box).applyMatrix4(ma),b.box)<best*best,
    intersectsTriangle:ta=>{
      ta.a.applyMatrix4(ma);ta.b.applyMatrix4(ma);ta.c.applyMatrix4(ma);ta.needsUpdate=true
      triangleBounds(ta,boxA)
      if(separationSq(boxA,b.box)>=best*best)return false
      tree(b.geometry).shapecast({
        intersectsBounds:box=>separationSq(boxA,boxB.copy(box).applyMatrix4(mb))<best*best,
        intersectsTriangle:tb=>{
          tb.a.applyMatrix4(mb);tb.b.applyMatrix4(mb);tb.c.applyMatrix4(mb);tb.needsUpdate=true
          triangleBounds(tb,boxB)
          const lower=separationSq(boxA,boxB)
          if(lower>=best*best)return false
          const d=verifiedDistance(ta,tb)
          assert(d*d+1e-6>=lower,'Triangle distance below box lower bound')
          best=Math.min(best,d)
          return best===0
        }
      })
      return best===0
    }
  })
  return best
}
function minimum(record,name,frame,left,right){
  const saved=record[name]??={mm:Infinity,frame:-1}
  const pairs=[]
  for(const a of left)for(const b of right){
    const lower=separationSq(a.box,b.box)
    if(lower<saved.mm**2)pairs.push([a,b,lower])
  }
  pairs.sort((a,b)=>a[2]-b[2])
  for(const [a,b,lower] of pairs){
    if(lower>=saved.mm**2)break
    const d=distance(a,b,saved.mm)
    if(d<saved.mm){saved.mm=d;saved.frame=frame}
  }
  assert(saved.mm>0&&Number.isFinite(saved.mm),name+' at frame '+frame)
}
function disjoint(left,right,label){
  for(const a of left)for(const b of right){
    if(!a.box.intersectsBox(b.box))continue
    const transform=a.matrixWorld.clone().invert().multiply(b.matrixWorld)
    tree(b.geometry)
    if(tree(a.geometry).intersectsGeometry(b.geometry,transform))
      assert(distance(a,b,.001)>0,label)
  }
}

for(const m of vehicles.filter(m=>m.slot===2737||m.slot===2738)){
  const {root,pose,yaw,head,bar}=build(m)
  const get=name=>{const node=root.getObjectByName(name);assert(node,name);return node}
  const all=meshes(root),body=meshes(root,yaw),turret=meshes(yaw),gun=meshes(head)
  const arm=get('ElevationLink'),tray=get('UwbTray'),shaft=get('UwbCoupler')
  const linkage=meshes(arm,get('LevelCarrier'),tray).concat(meshes(shaft))
  const fixed=meshes(yaw,arm,shaft),uwb=meshes(tray),lamp=meshes(bar)
  const rim=meshes(get('RecessedBase')),cover=rim.filter(o=>o.material===carbon)
  const armour=[1,3].flatMap(i=>meshes(get('PlateMount'+i)))
  const swing=m.slot===2738?[0,1,2,3].flatMap(i=>meshes(get('Swing'+i))):[]
  assert.equal(cover.length,1)
  const record={}
  // The yaw plate is supposed to touch the bearing seat from above. Compare
  // with the chassis surfaces projecting above that mounting plane.
  const aboveSeat=()=>{
    const y=Math.min(...rim.map(o=>o.box.min.y))
    return body.filter(o=>o.box.max.y>y+1e-6)
  }
  for(let j=60;j>=0;j--){
    pose(j/60);all.forEach(update)
    const top=Math.max(...armour.map(o=>o.box.max.y))
    if(swing.length){
      // Part 120 has its upper face 13 mm above the lower shaft. All four
      // armour mounts now clear the computer case at both ends of its travel.
      const pivot=arm.getWorldPosition(new T.Vector3()).y
      assert(Math.abs(cover[0].box.max.y-pivot-13)<.001,'mecanum plate to lower pivot')
      assert(Math.abs(cover[0].box.max.y-top-6.27607)<.001,'mecanum plate to side armour')
      assert(Math.abs(head.getWorldPosition(new T.Vector3()).y-pivot-(j===60?34.5:99.5))<.001||j>0&&j<60)
    }else assert(Math.abs(cover[0].box.max.y-top)<4,m.key+' turntable to armour height')
    minimum(record,'head/base',j,gun,fixed)
    minimum(record,'head/cover',j,gun,cover)
    minimum(record,'head/body',j,gun,body)
    minimum(record,'head/LI01',j,gun,lamp)
    minimum(record,'head/UWB',j,gun,uwb)
    minimum(record,'UWB/body',j,uwb,body)
    minimum(record,'linkage/body',j,linkage,body)
    minimum(record,'base/body',j,fixed,aboveSeat())
    if(swing.length){
      minimum(record,'armour/swing',j,armour,swing)
      minimum(record,'armour/turntable',j,armour,rim)
    }
  }
  console.log(m.key,'61 fold samples',record)
  if(process.argv.includes('--yaw')){
    const raised=aboveSeat()
    for(let deg=0;deg<360;deg+=5){
      yaw.rotation.y=deg*Math.PI/180
      for(const pitch of [m.limits[0],0,m.limits[1]]){
        head.rotation.z=pitch*Math.PI/180
        root.updateMatrixWorld(true);turret.forEach(update)
        const tag=[m.key,deg,pitch].join(' ')
        disjoint(turret,raised,'turret/body '+tag)
        disjoint(gun,fixed,'head/base '+tag)
        disjoint(gun,uwb,'head/UWB '+tag)
      }
    }
    console.log(m.key,'72 yaw samples at minimum, level and maximum pitch passed')
  }
}
