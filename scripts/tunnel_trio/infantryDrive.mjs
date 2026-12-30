import {PI,turn,cos,sin,carbon,black,edge,steel,silver,copper,group,geo,box,disc,ring,plate} from './parts.mjs'
import {LatheGeometry,Vector2} from 'three'

// Alliance RM2026 §2.1.4. The final changed the VT03 mount separately.
export const njustPitchLimits=[-9.5,35].map(a=>a*PI/180)
// Same housing envelope as the STEP-derived Tdt4310. Local +Z points out of the shaft.
export function motor(parent,name,x,y,z,angle){
 const can=group(parent,name,x,y,z)
 can.rotation.x=angle
 disc(can,black,0,0,-21.275,28.5,42.55,'z',48)
 for(const t of [-41,-36,-5,-1])ring(can,edge,0,0,t,28.8,1,1,'z',48)
 ring(can,silver,0,0,-36,28.9,1,.6)
 disc(can,edge,0,0,-43,23,1)
 ring(can,steel,0,0,-44,18,2,1)
 disc(can,black,0,0,-44,13,1)
 for(let i=0;i<8;i++){
  const a=i*turn/8
  disc(can,silver,20*cos(a),20*sin(a),-44,1.6,1.5,'z',8)
  if(!(i%2))box(can,copper,10*cos(a),10*sin(a),-45,4,2,1).rotation.z=a
 }
 disc(can,steel,0,0,.85,16,1.7)
}
export function lowerDrive(body,yaw){
 const h=yaw.position.y,rear=-102
 motor(body,'Yaw4310',rear,h-21,0,-PI/2)
 const base=group(body,'ChassisOutlet',0,h,0)
 const sleeve=group(body,'FeedSleeve',0,h,0)
 // The last ball centre is at -60.2 mm in the national feed.
 ring(sleeve,steel,0,-40.9,0,13,1.5,55.8,'y')
 ring(base,black,0,-21,0,31,17,5,'y')
 ring(base,edge,0,-17,0,24,10,3,'y')
 ring(base,edge,rear,-21,0,32,14,4,'y')
 const hub=group(yaw,'YawOutput')
 ring(hub,black,0,-10,0,24,3,10,'y')
  ring(hub,steel,0,-4,0,24,3,2,'y')
  ring(hub,black,0,-3,0,60,36,3,'y')
  for(let i=0;i<12;i++)disc(hub,silver,50*cos(i*PI/6),-4,50*sin(i*PI/6),2,2,'y',8)
 const pulley=group(body,'YawMotorPulley',rear,h-10,0)
 pulley.rotation.x=-PI/2
 disc(pulley,black,0,0,-2,24,14)
 ring(pulley,steel,0,0,5,25,5,1)
 for(let i=0;i<6;i++)disc(pulley,i?steel:copper,16*cos(i*PI/3),16*sin(i*PI/3),5,2,2)
 for(const s of [-1,1])box(base,black,rear/2,-10,s*25.35,-rear,8,2)
 for(const end of [0,rear]){
  const arc=new LatheGeometry([new Vector2(24.35,-4),new Vector2(26.35,-4),new Vector2(26.35,4),new Vector2(24.35,4)],28,-PI/2,PI)
  geo(base,black,arc,end,-10,0).rotation.y=end?-PI/2:PI/2
 }
 ring(hub,steel,0,-.75,0,39,20,1.5,'y')
 ring(hub,edge,0,12.5,0,59,3,25,'y',64)
 // The front edge is concentric with Yaw. An open notch clears the
 // national feed cheeks and the back of the fixed 4310. Rear face Y=46.7
 // meets the original cabin floor (65 - 22.8 + 7 - 5/2).
 const pan=group(yaw,'OriginYawPan')
 // R60 hub plus 2 mm lip clears the lower receiver at full depression.
 // The outer cheek extends to X=16.53 where it crosses the pan.
 const r=62,start=Math.asin(20/r)
 const arc=Array.from({length:49},(_,i)=>{
  const t=start+(PI-start)*i/48
  return [r*sin(t),-r*cos(t)]
 })
 const points=[...arc,[-89,r],[-101,58],[-108,48],[-108,-48],[-101,-58],
  [-89,-r],[-79,-r],[-79,20],[-74,25],[19,25],[24,20],[24,-22],[20,-26]]
 const mounts=[[0,57],[38,43],[38,-43],[-38,43]]
 plate(pan,carbon,0,44.7,0,points,4,mounts.map(([x,z])=>[x,z,1.7])).rotation.x=PI/2
 for(const [x,z] of mounts){
  disc(hub,edge,x,33.85,z,3,17.7,'y')
  disc(pan,steel,x,44.7,z,1.5,4,'y',12)
  disc(pan,silver,x,47.25,z,2.8,1.1,'y',12)
  disc(pan,black,x,47.85,z,1.5,.2,'y',6)
 }
}
