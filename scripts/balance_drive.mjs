// 平衡小右腿+髋.STEP. Local millimetres, Y up. The two corrected 19T outputs
// share a hip axis but drive separate 19T sprockets in offset planes.

import {group,box,disc,ring,rod,plate,steel,silver,orange,edge,black,batch,turn} from './tunnel_trio/parts.mjs'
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
  const loop=chainPath(x,y)
  loop.forEach(([u,v],i)=>{
   const [a,b]=loop[(i+1)%loop.length]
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
// The 305 sprockets and their distinct high/low hubs come from the chassis
// bake. The measured planes are 7 mm apart. Leave room for both side plates.
export function balanceChains(){
 const g=group(null)
 for(const side of [-1,1])for(const dir of [-1,1]){
  const z=side*(dir>0?166.5:159.5),loop=chainPath(dir*94.74175426,-35)
  loop.forEach(([x,y],i)=>{
   const [a,b]=loop[(i+1)%loop.length],length=hypot(a-x,b-y)
   disc(g,edge,x,y+300,z,3.55,3,'z',8)
   disc(g,edge,x,y+300,z,2.05,6.5,'z',8)
   for(const sign of [-1,1]){
    const link=plate(g,i%2?steel:silver,(a+x)/2,(b+y)/2+300,z+sign*(i%2?1.85:2.67),
     [[-length/2-3.4,0],[-length/2,-3.45],[length/2,-3.45],[length/2+3.4,0],[length/2,3.45],[-length/2,3.45]],.76)
    link.rotation.z=atan2(b-y,a-x)
   }
  })
 }
 batch(g)
 return g.children.map(o=>({g:o.geometry,color:o.material===silver?0xc9ccd2:o.material===steel?0x89909c:0x404653}))
}
