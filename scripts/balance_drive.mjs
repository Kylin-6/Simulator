// 平衡小右腿+髋.STEP. Local millimetres, Y up. The two corrected 19T outputs
// share a hip axis but drive separate 19T sprockets in offset planes.
import {CircleGeometry,PlaneGeometry,ShapeGeometry,Shape,Vector2} from "three"
import {geo,group,box,disc,ring,rod,plate,steel,silver,orange,edge,black,batch,turn} from './tunnel_trio/parts.mjs'
const {sin,cos,atan2,hypot}=Math
export const teeth=19
export function chainPath(x,y){
 const d=hypot(x,y),a=atan2(y,x),r=38.6
 const length=2*d+turn*r
 const count=Math.round(length/(2*r*sin(Math.PI/teeth)))
 return Array.from({length:count},(_,i)=>{
  const t=i*length/count,half=t>=length/2,u=half?t-length/2:t
  const angle=a-Math.PI/2+(half?Math.PI:0)+Math.max(0,u-d)/r
  const f=half?1-Math.min(u/d,1):Math.min(u/d,1)
  return [x*f+r*cos(angle),y*f+r*sin(angle)]
 })
}
export function hipDrive(p,s,origin){
 const base=origin?0:300,axis=181.3
 const g=group(p,'',0,base,0)
 for(const dir of [-1,1]){
  const x=dir*(origin?94.74:95),y=-35,z=s*(axis-(dir>0?16.5:6))
  if(origin){
   disc(g,black,x,y,s*137,41,43,'z',32)
   for(const h of [119,124,151,156])ring(g,edge,x,y,s*h,41.7,2,2)
   ring(g,orange,x,y,s*159,44,12,5)
   for(const dy of [-17,17])rod(g,edge,[x,y+dy,s*136],[0,dy,s*136],7)
   for(let k=-3;k<=3;k++)box(g,black,x+k*7,y+41,s*135,5,6,42,1)
   disc(g,edge,x,y,s*165,20,18)
  }
  // The 305 CAD supplies the backing faces. Keep only exposed faces
  // for chain cheek plates and rivet caps in its fixed chassis batch.
  const face=(m,geometry,u,v,h,angle=0)=>{
   if(s<0)geometry.rotateY(Math.PI)
   geo(g,m,geometry,u,v,h).rotation.z=angle
  }
  if(!origin)disc(g,edge,x,y,s*165,16,20,'z',12)
  const loop=chainPath(x,y)
  loop.forEach(([u,v],i)=>{
   const [a,b]=loop[(i+1)%loop.length]
   if(!origin){
    const angle=atan2(b-v,a-u),length=hypot(a-u,b-v)+3
    face(i%2?silver:steel,new PlaneGeometry(length,7),(u+a)/2,(v+b)/2,z+s*(i%2?4:3),angle)
    face(edge,new CircleGeometry(2.4,6),u,v,z+s*4.5)
    const wall=geo(g,steel,new PlaneGeometry(length,7).rotateX(Math.PI/2),
     (u+a)/2+3*sin(angle),(v+b)/2-3*cos(angle),z)
    wall.rotation.z=angle
    return
   }
   disc(g,edge,u,v,z,3.9,7,'z',8)
   disc(g,silver,u,v,z,2.35,10,'z',6)
   for(const face of [-1,1]){
    const h=z+face*(i%2?4:2.9)
    const link=box(g,i%2?silver:steel,(u+a)/2,(v+b)/2,h,hypot(a-u,b-v)+3,6.6,1.1)
    link.rotation.z=atan2(b-v,a-u)
   }
  })
  for(const [cx,cy] of [[x,y],[0,0]]){
   const outline=Array.from({length:4*teeth},(_,i)=>{
    const a=turn*(i+.5)/(4*teeth),r=i%4<2?41.58:34.6
    return [r*cos(a),r*sin(a)]
   })
   if(!origin){
    face(edge,new ShapeGeometry(new Shape(outline.map(([u,v])=>new Vector2(u,v)))),cx,cy,z+s*2.6)
    if(cx)for(let i=0;i<6;i++)face(silver,new CircleGeometry(2.2,6),x+11*cos(turn*i/6),y+11*sin(turn*i/6),z+s*5)
    continue
   }
   plate(g,edge,cx,cy,z,outline,5,Array.from({length:8},(_,i)=>[21*cos(turn*i/8),21*sin(turn*i/8),4]))
   if(cx===0)continue
   ring(g,steel,x,y,z+s*4,14,4,4)
   for(let i=0;i<6;i++)disc(g,silver,x+11*cos(turn*i/6),y+11*sin(turn*i/6),z+s*7,2,3,'z',6)
  }
 }
 if(origin){
  disc(g,black,0,0,s*134,39,45)
  ring(g,edge,0,0,s*155,42,9,9)
  disc(g,steel,0,0,s*161,23,40)
 }
}
// Append to existing 305 vertex batches. Its CAD already contains the four
// motor housings. Pin locations are in the moving link frames.
export function balanceDetails(node){
 const g=group(null)
 if(node==='Chassis_CAD')for(const side of [-1,1])hipDrive(g,side,false)
 else for(const s of [-1,1]){
  const thigh=s===1?'LegR_Thigh':'LegL_Thigh'
  const pin=(x,y,end)=>{
   const start=s>0?6:13.2,h=end-6
   disc(g,steel,x,y,s*(start+h/2),4,h,'z',8)
   disc(g,silver,x,y,s*(start+h),7,1.5,'z',8)
   disc(g,edge,x,y,s*(start+h+1),3,2,'z',6)
  }
  if(node===thigh+'_Tie'){pin(0,0,15);pin(-135,0,14)}
  if(node===thigh+'_Parallel'){pin(0,0,14);pin(0,-96.6,21.5)}
 }
 batch(g)
 return g.children.map(o=>({g:o.geometry,color:o.material===silver?0xc9ccd2:o.material===steel?0x89909c:0x404653}))
}
