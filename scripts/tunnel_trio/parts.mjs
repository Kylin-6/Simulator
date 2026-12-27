import {speedWindows17} from '../../frontend/src/sm01.ts'
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import sm01CAD from '../sm01-cad.json' with {type:'json'}
import {smallArmor} from '../small_armor.mjs'
import {sentryBadgeContours} from '../../frontend/src/robotRig.ts'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Assembly coordinates in mm. +X forward, Y up, +Z right. Each rig root converts to metres.
export const {PI,sin,cos,atan2,hypot}=Math, turn=2*PI, sides=[-1,1]
export const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const mat=(name,color,metalness,roughness,emissive=0,intensity=1)=>new T.MeshStandardMaterial({name,color,metalness,roughness,emissive,emissiveIntensity:intensity})
export const black=mat('Anodized',0x121720,.19,.64),carbon=mat('Carbon',0x191e27,.16,.74),edge=mat('Gunmetal',0x394351,.59,.41),
 silver=mat('Alloy',0xbecbd5,.78,.28),steel=mat('Steel',0x83909d,.74,.26),white=mat('Marking',0xf6f9ff,.08,.47),
 rubber=mat('Tyre',0x101218,.04,.73),cream=mat('OmniRoller',0xe0d7bf,.05,.55),orange=mat('Sprocket',0xff7122,.44,.3),
 yellow=mat('YellowClip',0xfac800,.31,.4),glass=mat('Optic',0x0e506e,.62,.14,0x0069af,.25),copper=mat('Copper',0xb6693d,.66,.35),
 blue=mat('TeamBlue',0x0458bb,.05,.37,0x008dff,1.28),red=mat('TeamRed',0xb00b00,.05,.38,0xff1e04,1.62),
 green=mat('Status',0x89ffa3,.22,.27,0x18ff7f,2),ice=mat('Diffuser',0xe1f7ff,.1,.2,0xc0deff,1.5)
for(const m of [red,blue,green])m.toneMapped=false
export function group(p,name='',x=0,y=0,z=0){
 const o=new T.Group();o.name=name;o.position.set(x,y,z);p?.add(o);return o
}
export function geo(p,m,g,x=0,y=0,z=0){
 const o=new T.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o
}
export function box(p,m,x,y,z,w,h,d,r=0){
 return geo(p,m,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z)
}
export function disc(p,m,x,y,z,r,d,axis='z',n=24){
 const obj=geo(p,m,new T.CylinderGeometry(r,r,d,n),x,y,z)
 if(axis==='z')obj.rotation.x=PI/2
 if(axis==='x')obj.rotation.z=PI/2
 return obj
}
export function ring(p,m,x,y,z,r,w,d,axis='z',n=36){
 const g=new T.LatheGeometry([[r-w,-d/2],[r,-d/2],[r,d/2],[r-w,d/2],[r-w,-d/2]].map(v=>new T.Vector2(...v)),n)
 const o=geo(p,m,g,x,y,z)
 if(axis==='z')o.rotation.x=PI/2
 if(axis==='x')o.rotation.z=PI/2
 return o
}
export function rod(p,m,a,b,r,n=8){
 const v=V(...a),w=V(...b),o=disc(p,m,...v.clone().lerp(w,.5).toArray(),r,v.distanceTo(w),'y',n)
 o.quaternion.setFromUnitVectors(V(0,1,0),w.sub(v).normalize());return o
}
export function wire(p,m,points,r=2){
 return geo(p,m,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>V(...a))),16,r,6))
}
export const oct=(a,b,c)=>[[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]]
export function plate(p,m,x,y,z,points,d,holes=[]){
 const shape=new T.Shape(points.map(a=>new T.Vector2(...a)))
 for(const [xx,yy,r] of holes){const path=new T.Path();path.absarc(xx,yy,r,0,turn,true);shape.holes.push(path)}
 return geo(p,m,new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth:d,curveSegments:6}).translate(0,0,-d/2),x,y,z)
}
export function panel(p,m,x,y,z,w,h,d,c=5){return plate(p,m,x,y,z,oct(w/2,h/2,c),d)}
export function bolt(p,x,y,z,r=2.7){
 disc(p,silver,x,y,z,r,2.5,'z',10);disc(p,black,x,y,z+.9,r*.55,1.3,'z',6)
}
export function hub(p,x,y,z,r,d){
 disc(p,black,x,y,z,r,d)
 for(const s of sides){
  disc(p,steel,x,y,z+s*(d/2-3),r+.6,2)
  disc(p,edge,x,y,z+s*d/2,r*.87,3)
  disc(p,black,x,y,z+s*(d/2+2),r*.73,3)
  disc(p,silver,x,y,z+s*(d/2+4),r*.28,4)
  for(let j=0;j<6;j++)disc(p,silver,x+r*.57*cos(j*PI/3),y+r*.57*sin(j*PI/3),z+s*(d/2+4),r*.063,2,'z',6)
 }
}
function glyph(g,style){
 if(style==='rook'){
  const points=ring=>ring.map(([x,y])=>new T.Vector2(x,y))
  const badge=sentryBadgeContours.map(([outer,inner])=>{
   const shape=new T.Shape(points(outer))
   shape.holes.push(new T.Path(points(inner)))
   return shape
  })
  geo(g,white,new T.ShapeGeometry(badge),0,0,9.2)
 }else if(style==='4'){
  plate(g,white,0,0,10,[[-34,-8],[-2,43],[15,43],[-17,-8],[5,-8],[5,24],[21,38],[21,-8],[33,-8],[33,-22],[21,-22],[21,-42],[5,-42],[5,-22],[-34,-22]],1.5)
 }else{
  const shape=new T.Shape()
  shape.moveTo(-25,38);shape.bezierCurveTo(21,57,46,19,15,3);shape.bezierCurveTo(45,-9,27,-57,-27,-38)
  shape.lineTo(-27,-23);shape.bezierCurveTo(13,-39,23,-6,-11,-7);shape.lineTo(-11,8)
  shape.bezierCurveTo(21,8,12,39,-25,24);shape.closePath()
  geo(g,white,new T.ExtrudeGeometry(shape,{depth:1.5,bevelEnabled:false}),0,0,9.7)
 }
}
// The game paints the selected seat number after loading the robot.
let plateIndex=null
export function gamePlates(){plateIndex=0}
export function armor(p,m,style,x,y,z,yaw,tilt=-PI/12){
 const mount=group(p,'',x,y,z);mount.rotation.y=yaw
 const g=group(mount);g.rotation.x=tilt
 const holder=group(g,'',0,0,9)
 holder.rotation.y=-PI/2
 smallArmor(holder,{body:black,panel:carbon,bolts:edge,lamp:m},1000)
 if(plateIndex===null)glyph(g,style)
 else {
  const id=plateIndex++
  mount.name='PlateMount'+id;g.name='PlateFace'+id
  group(g,'ArmorNumber'+id,0,0,9.2).rotation.x=PI/2
 }
 return mount
}
import li01 from './li01.json' with {type:'json'}
// CAD coordinates in millimetres, local +Z facing outward. No parent-dependent scaling.
export function lightBar(p,m,x,y,z,yaw=-PI/2,tilt=0){
 const g=group(p,'LI01',x,y,z)
 g.rotation.order='YXZ';g.rotation.y=yaw;g.rotation.x=tilt
 for(const [name,mat] of [['housing',black],['ends',carbon],['window',m]]){
  const {v,idx}=li01[name]
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(v,3))
  geometry.setIndex(idx)
  const flat=geometry.toNonIndexed()
  flat.computeVertexNormals()
  geo(g,mat,flat)
 }
 return g
}
export function camera(p,x,y,z,size=14){
 box(p,black,x,y,z,37,size*2.4,size*2.6,3)
 disc(p,steel,x+19,y,z,size,4,'x')
 disc(p,black,x+23,y,z,size*.88,9,'x')
 disc(p,glass,x+28,y,z,size*.67,2,'x')
 disc(p,ice,x+29,y+size*.3,z+size*.19,1.2,1,'x',7)
}
// 三摩擦/枪管测速模块.SLDPRT, Default. Exit at X=0, bore on +X.
// SolidWorks visible solids without the two trailing cables. 0.01 mm units.
const raw17=new T.BufferGeometry()
raw17.setAttribute('position',new T.Float32BufferAttribute(sm01CAD.points.map(n=>n*.01),3))
raw17.setIndex(sm01CAD.indices)
raw17.computeBoundingBox()
const sm01=toCreasedNormals(raw17,PI/5)
export function speed17(parent,x,y,z){
 const g=group(parent,'MuzzleSpeedModule',x,y,z)
 geo(g,black,sm01)
 geo(g,blue,speedWindows17(20.05))
 return g
}
export function barrel(p,x,y,z,len){
 const front=x+len
 speed17(p,front,y,z)
 // Keep one CAD quantization step (0.01 mm) between the roof and VT03.
 return {front,top:y+(Math.round(raw17.boundingBox.max.y*100)+1)/100,z}
}
export function wheel(p,stem,r,wide=37){
 const g=group(p,stem)
 for(const s of sides){
  const z=s*wide*.27
  ring(g,black,0,0,z,r-11,9,10)
  ring(g,edge,0,0,z,r-20,3,12)
  for(let i=0;i<14;i++){
   const a=(i+s*.25)*turn/14
   const roller=group(g, '',(r-10)*cos(a),(r-10)*sin(a),z)
   roller.rotation.z=a
   const h=(r-10)*PI/14-1
   const profile=[[0,-h],[7,-h],[9,-h+2],[10,-h*.4],[10,h*.4],[9,h-2],[7,h],[0,h]]
   geo(roller,cream,new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),10))
   disc(roller,steel,0,0,0,3,2*h+3,'y',7)
   disc(g,steel,(r-17)*cos(a),(r-17)*sin(a),z+s*6,2,3,'z',6)
  }
 }
 disc(g,edge,0,0,0,r-23,wide*.7);hub(g,0,0,0,r*.47,wide-5)
 return g
}
export function shield(p,r){
 const g=group(p)
 for(const s of sides){
  box(g,carbon,-14,0,s*30,r*2-2,11,6,2)
  rod(g,carbon,[r-16,0,s*30],[r+6,0,s*15],5)
  disc(g,silver,0,0,s*33,6,4)
 }
 box(g,carbon,r+6,0,0,10,11,34)
}
export function rig(label){
 const root=group(null,label);root.scale.setScalar(.001)
 const body=group(root,'Body')
 return {root,body}
}
// Batch only rigid parts whose parent is not a joint. Named joints remain addressable in GLB.
export function batch(g){
 const bins=new Map()
 function visit(o,parent){
  o.updateMatrix()
  const rel=parent.clone().multiply(o.matrix)
  if(o.isMesh){
   const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
   geo.deleteAttribute('uv');geo.deleteAttribute('uv1');geo.applyMatrix4(rel)
   if(!bins.has(o.material))bins.set(o.material,[])
   bins.get(o.material).push(geo)
  }else for(const child of o.children)visit(child,rel)
 }
 for(const o of [...g.children]){
  if(!o.isMesh&&o.name){batch(o);continue}
  visit(o,new T.Matrix4());o.removeFromParent()
 }
 for(const [m,all] of bins){
  const geometry=mergeVertices(mergeGeometries(all),.0001)
  geometry.computeBoundingBox()
  const o=geo(g,m,geometry);o.castShadow=true;o.receiveShadow=true
 }
}
