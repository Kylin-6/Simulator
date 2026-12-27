import {vt03Body,vt03Lens} from '../ground_parts.mjs'
import * as T from 'three'
import {plate,group,disc,ring,geo,rod,wire,panel,box,black,edge,steel,glass,carbon,silver,PI,sides,oct} from '../tunnel_trio/parts.mjs'

// Cut profiles are local to the plate, with straight webs and small internal fillets.
function outline(path,pts,r){
  const points=pts.map(([x,y])=>new T.Vector2(x,y))
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length]
    const d=Math.min(r,a.distanceTo(p)*.32,b.distanceTo(p)*.32)
    const first=p.clone().lerp(a,d/p.distanceTo(a)),last=p.clone().lerp(b,d/p.distanceTo(b))
    if(!i)path.moveTo(first.x,first.y)
    else path.lineTo(first.x,first.y)
    if(d)path.quadraticCurveTo(p.x,p.y,last.x,last.y)
  }
  path.closePath()
  return path
}
export function profile(p,m,x,y,z,pts,d,windows=[],r=2){
  const shape=outline(new T.Shape(),pts,Math.min(4,r))
  for(const hole of windows)shape.holes.push(outline(new T.Path(),hole,r))
  return geo(p,m,new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false,curveSegments:2}).translate(0,0,-d/2),x,y,z)
}
export function honeycomb(p,x,y,z,w,h,cell=10,upright=false){
  const win=[],r=cell*.46,offset=cell*.866
  for(let j=-Math.floor(h/2/offset);j<=Math.floor(h/2/offset);j++){
    const v=j*offset
    for(let i=-Math.ceil(w/cell/2);i<=Math.ceil(w/cell/2);i++){
      const u=cell*(i+Math.abs(j%2)*.5)
      if(Math.abs(u)+r>w/2-6||Math.abs(v)+r>h/2-5||Math.abs(u)+Math.abs(v)+r>w/2+h/2-23)continue
      if(Math.abs(u)<3&&w>172)continue
      win.push(Array.from({length:6},(_,k)=>[u+r*Math.sin(k*PI/3),v+r*Math.cos(k*PI/3)]))
    }
  }
  const frame=group(p,'',x,y,z)
  if(!upright)frame.rotation.x=PI/2
  profile(frame,carbon,0,0,0,oct(w/2,h/2,12),2.5,win,0)
  for(const a of sides)for(const b of sides)disc(frame,steel,a*(w/2-9),b*(h/2-9),-1,2.2,3,'z',8)
}
export function truss(p,m,x,y,z,w,h,t,count=3){
  const holes=[],dx=(w-16)/count
  for(let i=0;i<count;i++){
    const a=-w/2+8+i*dx,b=a+dx-4,s=i%2?1:-1,q=(h/2-6)*s
    holes.push([[a,-q],[b,-q],[b-7,q],[a+7,q]])
  }
  return profile(p,m,x,y,z,oct(w/2,h/2,7),t,holes,3)
}
const lens=glass.clone(),filter=glass.clone()
lens.color.setHex(0x162946);filter.color.setHex(0x222b32)
// +Z projects to the left of a front-on observer. The camera pose remains
// upright even though the VT03 casting sits upside down under its top plate.
export function transmitter(head,eye){
  const vt=group(head,'VT03Inverted',...eye)
  vt.rotation.x=PI
  vt03Body((g,color,x,y,z)=>{
    const mat=black.clone()
    mat.color.setHex(color)
    geo(vt,mat,g,x-vt03Lens[0],y-vt03Lens[1],z)
  })
  group(head,'OpticalCenter',...eye)
}
export function optics(head,eye,aim,compact=false){
  transmitter(head,eye)
  aimCamera(head,aim,compact)
  for(const [x,y,z] of [eye,aim]){
    box(head,steel,x-48,y-17,z*.77,11,4,Math.abs(z)*.74,1)
    wire(head,black,[[x-63,y-5,z],[x-76,y-8,z*.94],[x-80,y-8,z*.68],[x-52,y-12,z*.38]],2.2)
  }
}
export function aimCamera(head,aim,compact){
  const cam=group(head,'AimCamera',...aim)
  const r=compact?16.5:18.5
  box(cam,black,-59,0,0,52,37,37,3)
  for(let k=0;k<4;k++)disc(cam,edge,-56,(k-1.5)*9,-20,4.3,54,'x',10)
  disc(cam,black,-21,0,0,r,37,'x',36)
  for(let i=0;i<3;i++)ring(cam,edge,-26+i*8,0,0,r+.7,2.5,2,'x',26)
  disc(cam,filter,-1.5,0,0,r-2,1.5,'x',30)
  ring(cam,steel,-1,0,0,r,2,3,'x',32)
  ring(cam,black,-.6,0,0,r-1,3.3,3,'x',32)
  disc(cam,lens,0,0,0,r*.63,1,'x',32)
  disc(cam,glass,.5,0,0,r*.27,1,'x',22)
  const front=group(cam,'',-1,0,0)
  front.rotation.y=PI/2
  for(const s of sides){
    box(front,steel,s*21,0,0,3,43,4,1)
    box(front,edge,0,s*20,0,43,3,4,1)
    for(const k of sides)disc(front,silver,s*21,k*17,2,1.8,2,'z',8)
  }
  return cam
}

// One continuous visible conduit, split at the two coaxial joints. The
// inboard elbows rotate with yaw and pitch. Only the outboard tube swings.
export function conduit(yaw,hinge,head,{x,y,h,z,base}){
  const fixed=group(yaw,'FeedBase',x,y,0)
  const moving=group(hinge,'FeedSpine')
  const top=group(head,'FeedUpper')
  const pipe=black.clone();pipe.color.setHex(0x303541)
  if(x>0)wire(fixed,pipe,[[-x,-base,0],[-96,-10,-22],[-80,-9,-29],
    [-36,-9,-29],[-20,-6,-22],[0,0,0]],10.5)
  else disc(fixed,pipe,0,-base/2,0,13,base,'y',20)
  disc(fixed,pipe,0,0,-15,13.5,30,'z')
  // The upper hub occupies the middle of this passage. Terminate the
  // visible inboard sleeve at its inner face instead of crossing the arm.
  const inner=z+34.5
  disc(top,pipe,0,0,inner/2,13.5,-inner,'z')
  const path=new T.CatmullRomCurve3([
    [0,0,z+10],[0,0,z],[-4,5,z-8],[-10,16,z-10],[-10,h-16,z-10],[-4,h-5,z-8],[0,h,z],[0,h,z+10]
  ].map(a=>new T.Vector3(...a)))
  geo(moving,pipe,new T.TubeGeometry(path,42,11.2,12))
  for(const a of [0,h]){
    ring(moving,edge,0,a,z+5,14,3,16,'z',32)
    ring(moving,steel,0,a,z+12,14,2,2,'z',32)
    disc(moving,black,0,a,z-12,13.3,6,'z')
    for(let k=0;k<6;k++)disc(moving,steel,10*Math.sin(k*PI/3),a+10*Math.cos(k*PI/3),z-15,1.2,2,'z',6)
  }
  for(const a of [h*.29,h*.7])ring(moving,edge,-10,a,z-10,13,2,4,'y',24)
  disc(top,pipe,11,0,0,11,28,'x')
  for(const a of [0,h])rod(moving,steel,[0,a,z+6],[0,a,z+16],11)
}
