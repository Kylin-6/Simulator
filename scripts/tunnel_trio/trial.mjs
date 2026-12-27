import {data,clamp,smooth,deg,tdtWheel,njArm} from './models.mjs'
import {sin,cos,PI,hypot} from './parts.mjs'
export const course={start:1.28,end:2.68,half:.44,ceiling:.25,finish:4,edge:.73}
export const specials=[1.06,3.6,3]
export function clipPose(index,name,time){
 const ease=index===1?clamp:smooth
 const f=ease(time/data[index].duration)
 if(name==='Lower')return {fold:f}
 if(name==='Rise')return {fold:1-f}
 if(name==='Traverse')return {fold:1,spin:roll(index,time*.65,0,0,1)}
 if(name==='Cycle'){
  const t=time,d=data[index].duration
  return {fold:ease((t-.8)/d)-ease((t-4.2)/d),spin:roll(index,clamp(t-2.1,0,2)*.7,0,0,1)}
 }
 if(name==='Sight')return {sight:1-smooth(time/.7)+smooth((time-1.2)/.7)}
 return {special:time}
}
// Signed travel in the rolling plane. Omni axles point radially towards each corner.
function roll(index,dx,dz,angle,fold){
 if(!index)return [-1,1].map(s=>-(dx+s*.157*angle)/.053)
 const radius=index===1?tdtWheel.radius/1000:.065
 const arm=index===1?(tdtWheel.axle+tdtWheel.track)*Math.SQRT1_2/1000:.099*Math.SQRT2+.048+Math.sqrt((njArm/1000)**2-(.104-.070*fold)**2)
 return [[-1,-1],[-1,1],[1,-1],[1,1]].map(([s,k])=>-((dx*k-dz*s)*Math.SQRT1_2+angle*arm)/radius)
}
// Exact projections over each transformed mesh, in metres. No proxy chassis height.
export function measure(root,angle=0){
 const ca=cos(angle),sa=sin(angle)
 let top=-Infinity,min=Infinity,left=Infinity,right=-Infinity,back=Infinity,front=-Infinity
 let highBack=Infinity,highFront=-Infinity
 root.traverseVisible(o=>{
  if(!o.isMesh)return
  const v=o.geometry.attributes.position.array,m=o.matrixWorld.elements
  const xx=m[0]*ca+m[2]*sa,xy=m[4]*ca+m[6]*sa,xz=m[8]*ca+m[10]*sa,tx=m[12]*ca+m[14]*sa
  const zx=m[2]*ca-m[0]*sa,zy=m[6]*ca-m[4]*sa,zz=m[10]*ca-m[8]*sa,tz=m[14]*ca-m[12]*sa
  let partTop=-Infinity,partFloor=Infinity,partBack=Infinity,partFront=-Infinity
  for(let j=0;j<v.length;j+=3){
   const a=v[j],b=v[j+1],c=v[j+2]
   const x=tx+a*xx+b*xy+c*xz,y=m[13]+a*m[1]+b*m[5]+c*m[9],z=tz+a*zx+b*zy+c*zz
   if(x<partBack)partBack=x;if(x>partFront)partFront=x;if(y>partTop)partTop=y;if(y<partFloor)partFloor=y;if(z<left)left=z;if(z>right)right=z
  }
  top=Math.max(top,partTop);back=Math.min(back,partBack);front=Math.max(front,partFront)
  min=Math.min(min,partFloor)
  if(partTop<=course.ceiling)return
  if(partFloor>course.ceiling){
   highFront=Math.max(highFront,partFront);highBack=Math.min(highBack,partBack)
   return
  }
  // The batch may combine a high cover and a low muzzle. Only triangles reaching
  // above the roof plane can hit the lintel. Keep every edge of those triangles.
  const ids=o.geometry.index?.array,limit=course.ceiling-m[13]
  const count=ids?ids.length:v.length/3
  for(let j=0;j<count;j+=3){
   const a=(ids?ids[j]:j)*3,b=(ids?ids[j+1]:j+1)*3,c=(ids?ids[j+2]:j+2)*3
   if(v[a]*m[1]+v[a+1]*m[5]+v[a+2]*m[9]<=limit&&
      v[b]*m[1]+v[b+1]*m[5]+v[b+2]*m[9]<=limit&&
      v[c]*m[1]+v[c+1]*m[5]+v[c+2]*m[9]<=limit)continue
   const ax=tx+xx*v[a]+xy*v[a+1]+xz*v[a+2]
   const bx=tx+xx*v[b]+xy*v[b+1]+xz*v[b+2]
   const cx=tx+xx*v[c]+xy*v[c+1]+xz*v[c+2]
   highFront=Math.max(highFront,ax,bx,cx);highBack=Math.min(highBack,ax,bx,cx)
  }
 })
 return {top,min,left,right,back,front,highBack,highFront}
}
export function contact(x,z,b){
 const c=course
 if(x+b.front>c.start&&x+b.back<c.end){
  if(x+b.highFront>c.start&&x+b.highBack<c.end)return 'height'
  if(z+b.left< -c.half||z+b.right>c.half)return 'wall'
 }
 if(z+b.left< -c.edge||z+b.right>c.edge)return 'edge'
 return ''
}
const approach=(a,b,d)=>a+clamp(b-a,-d,d)
export class Trial{
 constructor(rig,drive=false){
  this.rig=rig;this.i=rig.info.index;this.drive=drive
  Object.assign(this,{x:0,z:0,heading:0,v:0,side:0,omega:0,clock:0,started:false,complete:false,auto:false,blocked:'',flash:0,
   fold:0,target:0,yaw:0,pitch:0,sight:1,sightGoal:1,special:0,spin:[0,0,0,0],cycling:false,phase:0})
  this.apply()
 }
 apply(){
  this.rig.pose(this);this.box=measure(this.rig.root,this.heading)
 }
 get inside(){return this.x+this.box.front>course.start&&this.x+this.box.back<course.end}
 warn(msg){this.blocked=msg;this.flash=.55}
 toggle(){
  this.cycling=false
  if(this.special)return
  if(this.drive&&this.inside&&this.target>0){this.warn('roof');return}
  this.target=this.target>.5?0:1
 }
 action(){
  if(this.special||this.auto||this.complete)return
  this.cycling=false
  if(this.drive&&(this.inside||this.x>.6&&this.x<3.4)){this.warn('roof');return}
  if(this.fold>0||this.target){this.target=0;this.warn('raise');return}
  this.special=.0001
 }
 tick(dt,keys={}){
  if(this.complete)return
  if(this.flash>0)this.flash-=dt
  else this.blocked=''
  if(this.cycling){
   this.phase=(this.phase+dt)%6.25
   Object.assign(this,clipPose(this.i,'Cycle',this.phase))
   this.target=this.fold;this.apply();return
  }
  const c=course
  if(this.auto)this.target=this.x>.24&&this.x<3.13?1:0
  if(this.drive&&(this.started||keys.KeyW||keys.KeyS||keys.KeyA||keys.KeyD||this.auto)){this.clock+=dt;this.started=true}
  const old=[this.fold,this.yaw,this.pitch,this.sight,this.heading,this.special]
  const dir=(a,b)=>Number(!!keys[a])-Number(!!keys[b])
  if(this.special>0&&(this.special+=dt)>=specials[this.i])this.special=0
  this.fold=approach(this.fold,this.target,dt/data[this.i].duration)
  this.sight=approach(this.sight,this.sightGoal,dt/.72)
  if(this.target||this.special){
   this.yaw=approach(this.yaw,0,dt*3.7);this.pitch=approach(this.pitch,0,dt*2)
  }else{
   this.yaw=clamp(this.yaw+dir('ArrowLeft','ArrowRight')*dt*1.8,-PI,PI)
   this.pitch=clamp(this.pitch+dir('ArrowUp','ArrowDown')*dt*.72,-12*deg,24*deg)
  }
  if(!this.drive){this.apply();return}
  const turn=this.auto?0:(this.i?dir('KeyQ','KeyR'):dir('KeyA','KeyD')+dir('KeyQ','KeyR'))
  this.omega=approach(this.omega,clamp(turn,-1,1)*1.65,dt*6)
  let da=this.omega*dt
  this.heading+=da
  const fore=this.auto?1:dir('KeyW','KeyS'),strafe=(!this.auto&&this.i)?dir('KeyD','KeyA'):0
  const speed=this.auto?(this.x<.94?.49:this.x>3.05?.6:1.05):(keys.ShiftLeft?this.rig.info.speed:1.25)/Math.max(1,hypot(fore,strafe))
  this.v=approach(this.v,speed*fore,dt*(fore?3.3:6.5));this.side=approach(this.side,speed*strafe,dt*(strafe?3.3:6.5))
  this.apply()
  const result=contact(this.x,this.z,this.box)
  if(result){
   ;[this.fold,this.yaw,this.pitch,this.sight,this.heading,this.special]=old
   this.omega=0;da=0;this.apply();this.warn(result==='height'?'retreat':result)
  }
  const ca=cos(this.heading),sa=sin(this.heading)
  let dx=dt*(this.v*ca+this.side*sa),dz=dt*(this.side*ca-this.v*sa)
  // On the paired course the suspension sweeps forwards as it drops.
  // Stop the approach at the actual front extremity until the head clears.
  if(this.entryBrake&&dx>0&&this.x<c.start&&this.box.top>c.ceiling&&this.x+dx+this.box.front>c.start){
   dx=0;this.v=0;this.warn(result==='height'?'retreat':this.target?'lower':'height')
  }
  // When lowering at the lintel, hold longitudinal drive until the sight has swept clear.
  if(this.inside&&this.target===1&&this.box.top>c.ceiling&&dx*(c.start+c.end-2*this.x)>0){
   dx=0;this.v=0;this.warn(result==='height'?'retreat':'lower')
  }
  const wall=contact(this.x+dx,this.z+dz,this.box)
  if(wall){
   this.warn(wall)
   if(contact(this.x+dx,this.z,this.box))dx=0
   if(contact(this.x+dx,this.z+dz,this.box))dz=0
   this.v=0;this.side=0
  }
  dx=Math.max(-.65-this.x,dx)
  this.x+=dx;this.z+=dz
  const rot=roll(this.i,dx*ca-dz*sa,dx*sa+dz*ca,da,this.fold)
  rot.forEach((a,i)=>this.spin[i]+=a)
  this.apply()
  if(this.x>=c.finish){this.complete=true;this.v=this.side=0;this.auto=false}
 }
}
