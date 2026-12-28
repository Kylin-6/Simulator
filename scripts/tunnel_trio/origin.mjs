import {hipDrive} from '../balance_drive.mjs'
import {legRig,poseLegs} from '../../frontend/src/robotRig.ts'
import {populateVT03} from './vt03.mjs'
import {vt03Length} from '../ground_parts.mjs'
import spec from './serial-drive.json' with {type:'json'}
import {ObjectLoader} from 'three'
import serial from './legs.json' with {type:'json'}

const hip=-14,hy=10,r=53,front=235,roller=17,drop=63,stand=168
// Side view at 560x315. Rear and front rollers, then the drive axle.
// Use the projected roller spacing, not the size of a nearby armour plate.
export const observations=[
 [36.2,95,261,388,279,31],[36.4,97,236,385,282,40],
 [36.6,85,189,357,284,85],[36.8,80,184,351,281,177],
 [37.0,127,237,424,233,243]
]
export const riseTime=+(observations.at(-1)[0]-observations[0][0]).toFixed(3)
const keys=observations.map(([sec,rearX,rearY,frontX,frontY,axle])=>{
 const angle=atan2(rearY-frontY,frontX-rearX)
 const x=(axle-(frontX+rearX)/2)*2*front/hypot(frontX-rearX,frontY-rearY)-drop*sin(angle)
 return [angle,x,0]
}).reverse()
keys[0]=[0,hip,stand-roller-drop]
// Shape-preserving interpolation. Stationary endpoints, no overshoot through contact.
function curve(f,j){
 const p=f*(keys.length-1),i=Math.min(Math.floor(p),keys.length-2),t=p-i
 const slope=k=>{
  if(k===0||k===keys.length-1)return 0
  const a=keys[k][j]-keys[k-1][j],b=keys[k+1][j]-keys[k][j]
  return a*b>0?2*a*b/(a+b):0
 }
 return keys[i][j]+(keys[i+1][j]-keys[i][j])*t*t*(3-2*t)+t*(1-t)*((1-t)*slope(i)-t*slope(i+1))
}
function observedPose(f,lift=0){
 const angle=curve(f,0),x=curve(f,1),ca=cos(angle),sa=sin(angle)
 const y=roller+drop*ca-front*sa+curve(f,2)+lift
 const dx=x*ca+(r-y)*sa-hip,dy=(r-y)*ca-x*sa-hy
 return {x,y,angle,length:hypot(dx,dy)/1000,swing:atan2(-dx,-dy),frontX:front*ca+drop*sa}
}
// F1110: ride on the two drive wheels. F1086: front rollers on the floor,
// wheel axle behind the rear roller. The gas spring acts across the knee,
// not between chassis and ground. Follow the observed hip swing independently.
const cad=legRig(new ObjectLoader().parse(serial)).geometry
export const extension=(spec.leg_max_m+cad.cadRadiusDelta)*r/60
export function originPose(f,lift=0){
 const p=observedPose(f,lift)
 if(f<=.75)return p
 const {angle,y}=p,ca=cos(angle),sa=sin(angle)
 const dz=r-y-hip*sa-hy*ca
 const rear=hip*ca-hy*sa-Math.sqrt(Math.max(0,(1000*extension)**2-dz**2))
 const x=p.x+(rear-p.x)*smooth(4*f-3)
 const dx=x*ca+(r-y)*sa-hip,dy=(r-y)*ca-x*sa-hy
 return {...p,x,length:hypot(dx,dy)/1000,swing:atan2(-dx,-dy)}
}
// Use the player's balance skin and all of its six secondary joints on
// each side. Uniform fit from 60 mm CAD tyre radius to the 53 mm reference.
export function bindOrigin(body){
 const model=new ObjectLoader().parse(serial)
 const rig=legRig(model),factor=r/60,k=factor*1000
 const wheels=[0,1].map(i=>model.getObjectByName('Wheel_'+i))
 // The stock visual has violet arms and polished cheeks. Keep the CAD
 // openings, fasteners and bearings but use Origin's graphite finish.
 for(const thigh of rig.thigh){
  const bright=[thigh.getObjectByName(thigh.name+'_Strut'),thigh.getObjectByName(thigh.name+'_Piston')]
  thigh.traverse(o=>{
   if(!o.isMesh)return
   const c=o.geometry.getAttribute('color')
   const moving=bright.includes(o.parent.parent)
   for(let i=0;i<c.count;i++){
    const grey=(c.getX(i)+c.getY(i)+c.getZ(i))/3
    const tone=moving?grey:Math.min(.12,.006+grey*.08)
    c.setXYZ(i,tone*.86,tone*.92,tone*1.06)
   }
  })
 }
 model.scale.setScalar(k);model.position.set(hip,hy-rig.geometry.hip_height_m*k,0)
 body.add(model)
 function solve(q,spin){
  const raw=q.length/factor-rig.geometry.cadRadiusDelta
  poseLegs(rig,[raw,raw],wheels,q.swing)
  for(let i=0;i<2;i++)wheels[i].rotation.z=spin[1-i]-(q.x-hip)/r-q.angle
 }
 return {wheels,solve,k,rig}
}
// Effective drive load, not a force calibration for the real gas springs.
// Only the moving struts dissipate damping work. Once extended the front
// caster load contributes rolling loss, even when the strut stops moving.
export function resistance(f,prev,dt){
 if(f===0)return 0
 const q=originPose(f),last=originPose(prev),travel=Math.max(0,q.length-spec.leg_min_m)
 const passive=2*spec.leg_passive_ratio*spec.leg_stiffness_npm*travel
 const damp=2*spec.leg_damping_nspm*spec.leg_passive_ratio*Math.abs(q.length-last.length)/dt
 const rolling=passive*spec.rolling_resistance*r/roller
 return Math.min(spec.motor_force_max_n,(rolling+damp)*Math.abs(sin(q.swing)))/spec.mass_kg
}
export function loadedDrive(v,command,drag,dt){
 const loss=Math.min(drag,3.3)
 const demand=command-Math.sign(command)*Math.min(Math.abs(command),loss/spec.velocity_gain_per_s)
 const cap=dt*(Math.abs(demand)>Math.abs(v)?3.3-loss:6.5+loss)
 return v+Math.max(-cap,Math.min(cap,demand-v))
}

import * as T from 'three'
import {PI,turn,sides,sin,cos,atan2,hypot,black,carbon,edge,silver,steel,white,rubber,cream,orange,yellow,glass,copper,blue,red,green,ice,
camera,group,geo,box,disc,ring,rod,wire,oct,plate,panel,bolt,hub,armor,lightBar,barrel,wheel,shield,rig,batch} from './parts.mjs'
import fit from './fit.json' with {type:'json'}
export const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n))
export const smooth=n=>clamp(n)**2*(3-2*clamp(n))
export const deg=PI/180
function deck(p,m,x,y,z,w,h,d,c=12){
 panel(p,m,x,y,z,w,d,h,c).rotation.x=PI/2
}
function heatsink(p,x,y,z,w,l,d){
 box(p,black,x,y,z,w,l,d,3)
 for(let i=0;i<w-6;i+=6)box(p,edge,x-w/2+4+i,y,z,2,l+2,d+3)
}
function pivot(p,x,y,z,r,h){
 disc(p,black,x,y,z,r,h,'y',40)
 for(const k of sides)ring(p,steel,x,y+k*(h/2-2),z,r+1,4,1.5,'y')
 for(let i=0;i<12;i++)disc(p,silver,x+(r-6)*cos(i*PI/6),y+h/2,z+(r-6)*sin(i*PI/6),1.9,2,'y',6)
}
function cover(p,x,y,z,w,d){
 deck(p,carbon,x,y,z,w,4,d,6)
 for(const s of sides){
  for(const k of sides){
   disc(p,steel,x+s*(w/2-6),y+2,z+k*(d/2-6),2.4,1.4,'y',8)
   disc(p,black,x+s*(w/2-6),y+2.8,z+k*(d/2-6),1.2,.6,'y',6)
  }
 }
 const n=Math.floor((w-28)/8)
 for(let i=0;i<n;i++)box(p,black,x-w/2+17+i*8,y+2.4,z,3,.9,d*.6).rotation.y=-.24
}
// Photo fitted trim. All parts under named joints use their physical local frame.
const enamel=black.clone(),matte=carbon.clone(),nickel=silver.clone(),poly=cream.clone(),belt=rubber.clone()
enamel.color.setHex(0x080a0e);enamel.roughness=.27
matte.color.setHex(0x141821);matte.roughness=.42
nickel.color.setHex(0xd8d6ce);nickel.metalness=.52
poly.color.setHex(0x766f60);poly.roughness=.79
belt.color.setHex(0x06070b)
function cap(p,x,y,z,s,r=2.8){
 disc(p,steel,x,y,z,r,2,'z',10)
 disc(p,enamel,x,y,z+s,r*.58,1.6,'z',6)
}
function rimBolts(p,x,y,z,s,r,n){
 for(let i=0;i<n;i++)cap(p,x+r*cos(turn*i/n),y+r*sin(turn*i/n),z,s,Math.min(2.5,r*.17))
}
// Slotted rear and side cheeks from the reverse view at 20.40 s.
// The slots go through the sidewall, exposing the dark cable tray.
function ventPlate(p,material,x,y,z,width,height,slots,thickness=3){
 const profile=new T.Shape(oct(width/2,height/2,3).map(v=>new T.Vector2(...v)))
 for(const [cx,h,r] of slots){
  const path=new T.Path(),a=h/2-r
  path.moveTo(cx+r,a);path.absarc(cx,a,r,0,PI,false)
  path.lineTo(cx-r,-a);path.absarc(cx,-a,r,PI,turn,false)
  profile.holes.push(path)
 }
 const geoV=new T.ExtrudeGeometry(profile,{bevelEnabled:false,depth:thickness,curveSegments:4})
 return geo(p,material,geoV.translate(0,0,-thickness/2),x,y,z)
}
function originCabin(turret,rail){
 // Yaw carries the whole bay. Both end faces share the rear datum of the
 // lamp cap. The front cutout leaves the full pitch sweep free.
 const tray=group(turret,'OriginElectronics')
 const rear=rail.position.x-rail.userData.rearSpan,front=-52,mid=(rear+front)/2
 const len=front-rear,top=rail.position.y+20
 deck(tray,matte,mid,9,0,len,5,132,4)
 deck(tray,carbon,mid,top-2,0,len,4,132,4)
 box(tray,belt,mid,31,0,len-12,40,104,3)
 for(const s of sides){
  const z=s*64
  ventPlate(tray,matte,front-29,32,z,58,46,[-18,-6,6,18].map(x=>[x,32,6/2]))
  ventPlate(tray,carbon,rear+32,32,z,62,46,[-3,8,19].map(x=>[x,24,2.6]))
  box(tray,black,front-59,32,s*61,5,46,5)
  for(const x of [rear+6,front-62,front-54,front-6]){
   for(const y of [15,50])cap(tray,x,y,z+2*s,s,1.8)
   disc(tray,black,x,top+.5,55*s,2.5,1.2,'y',12)
   disc(tray,steel,x,top+1,55*s,1,1,'y',6)
  }
  for(const x of [front-9,rear+13])box(tray,edge,x,32,s*57,10,45,12,1)
  box(tray,matte,front+21,30,60*s,45,41,6,2)
  for(const y of [16,46])cap(tray,front+32,y,64*s,s,2)
  box(tray,edge,front+45,24,60*s,10,30,7,2)
  for(const [k,m] of [belt,copper].entries())wire(tray,m,[[front+5,17+k*5,s*55],[front-20,25+k*4,s*57],[front-61,17+k*3,s*55],[rear+10,35,s*57]],1.7)
 }
 ventPlate(tray,matte,rear+1.5,32,0,124,46,[-42,-32,-22,22,32,42].map(x=>[x,26,2.8])).rotation.y=-PI/2
 for(const k of sides)for(const j of sides)disc(tray,steel,rear+.8,32+j*15,k*54,2,1.6,'x',8)
 // Foot of each rail lug touches the side plate, at the original lamp height.
 for(const x of [rear+8,mid,front-4,-14]){
  box(tray,edge,x,35,72,9,36,16,2)
  for(const y of [23,47])disc(tray,steel,x,y,80,3,4)
 }
 for(let j=0;j<2;j++){
  const lid=ventPlate(tray,matte,mid,top+.8,(j?1:-1)*29,99,46,[-35,-25,-15,-5,5,15,25,35].map(x=>[x,32,2.6]),1.8)
  lid.rotation.x=-PI/2
 }
 box(tray,enamel,rear+30,top+4,-12,22,6,19,2)
 box(tray,green,rear+30,top+7,-12,4,1,2)
}
function lightRail(p,s){
 const rail=lightBar(p,blue,-173.5+285/2,38,(80+31.07158/2)*s,0)
 rail.userData.rearSpan=285/2
 return rail
}
function ecust(root,b){
 const {wheels:driveWheels,solve,k:cadScale,rig:serialRig}=bindOrigin(b)
 const r=53,hip=-14,hy=10
 const casters=[]
 deck(b,matte,0,0,0,367,83,148,17)
 for(const k of sides){
  const z=104*k
  plate(b,matte,0,0,z,[[-191,-49],[-172,49],[45,49],[77,16],[181,19],[194,-49]],5,
    [[-145,11,22],[-85,5,25],[-32,12,19]])
  plate(b,black,0,0,107*k,[[-204,43],[-194,54],[-94,52],[-44,-10],[-54,-21],[-108,36],[-183,32],[-146,-34],[-157,-39]],6)
  for(const [x,y] of [[-193,43],[-112,43],[-71,8],[-148,-29]]){
   disc(b,edge,x,y,z+10*k,10,7)
   cap(b,x,y,z+14*k,k,5)
  }
  for(const x of [112,134,156,178])cap(b,x,-33,113*k,k)
  wire(b,belt,[[-184,-19,77*k],[-118,-39,97*k],[56,-45,93*k],[142,-41,109*k]],4)
 }
 for(const s of sides){
  deck(b,black,0,49*s,0,404,6,211,17)
  armor(b,blue,'4',216*s,-3,0,s*PI/2)
  for(const k of sides){
   const z=103*k
   plate(b,carbon,0,0,z,[[150*s,-23],[181*s,-14],[242*s,-58],[229*s,-71],[165*s,-50]],8,[[186*s,-37,7]])
   const caster=group(b,(s>0?'Front':'Rear')+(k>0?'Right':'Left')+'Caster',235*s,-63,z)
   disc(caster,poly,0,0,0,17,14,'z',48)
   disc(caster,steel,0,0,0,7,17)
   cap(caster,0,0,k*10,k,4)
   disc(caster,black,10,0,8*k,2,2)
   if(s>0)casters.push(caster)
   for(const q of [182,203])cap(b,q*s,-40-(q-182)*.55,z+7*k,k,6)
   box(b,black,128*s,2,z,86,82,9,4)
   panel(b,matte,143*s,8,z+6*k,76,56,6,5)
   for(const dx of [-27,27])for(const dy of [-20,20])cap(b,143*s+dx,8+dy,z+10*k,k,1.8)
  }
 }
 for(const s of sides){
  cover(b,146,54,46*s,77,82)
  cover(b,-149,54,48*s,80,88)
  box(b,edge,135,32,s*101,73,10,11)
  for(const x of [106,129,153,166])disc(b,silver,x,31,s*108,2.4,3,'z',6)
  wire(b,black,[[76,43,s*76],[95,60,s*72],[103,61,s*92],[146,54,s*100]],3)
 }
 const legs=[]
 for(const s of sides){
  const stem=s>0?'Right':'Left'
  const gearbox=group(b,s>0?'RightHipDrive':'LeftHipDrive',hip,hy)
  gearbox.scale.setScalar(cadScale/1000)
  hipDrive(gearbox,s,true)
  for(const k of sides)wire(b,k===1?black:copper,[[-142,49,74*s],[-88,64,86*s],[-53,53,104*s],[-16,26+8*k,105*s]],3)
  const index=s>0?0:1
  const wheel=driveWheels[index],upper=serialRig.thigh[index]
  // CAD link plates are staggered. Connect the 6 and 8 mm faces (left:
  // -13.2 and -15.2) on the actual four-bar axes, up to the existing caps.
  // These meshes stay in the CAD frame, in metres. The shank bore is r=4 mm.
  const tie=upper.getObjectByName(upper.name+'_Tie'),parallel=upper.getObjectByName(upper.name+'_Parallel')
  const inner=s>0?.006:-.0132
  const pin=(part,x,y,outer)=>disc(part,steel,x,y,inner+s*(outer-.006)/2,.004,outer-.006)
  pin(tie,0,0,.015)
  pin(tie,-.135,0,.014)
  pin(parallel,0,0,.014)
  const rocker=upper.getObjectByName(upper.name+'_Rocker')
  pin(parallel,0,serialRig.shank[index].position.y-rocker.position.y,.0215)
  for(const joint of [tie,parallel]){
   const end=joint===tie?[-.135,0]:[0,serialRig.shank[index].position.y-rocker.position.y]
   for(const [x,y,h] of [[0,0,joint===tie?.015:.014],[...end,joint===tie?.014:.0215]]){
    ring(joint,steel,x,y,inner+s*(h-.006),.007,.003,.0015,'z',12)
    disc(joint,edge,x,y,inner+s*(h-.005),.003,.002,'z',6)
   }
  }
  const axle=group(wheel,stem+'Axle')
  axle.scale.setScalar(1/cadScale)
  const wheelZ=Math.abs(wheel.position.z)*cadScale
  const hipOffset=Math.abs(upper.position.z)*cadScale
  disc(b,steel,hip,hy,(105+hipOffset)*s/2,12,hipOffset-105)
  ring(axle,rubber,0,0,0,r,6,23,'z',56)
  ring(axle,nickel,0,0,0,48,7,25,'z',48)
  const holes=Array.from({length:12},(_,i)=>[33*cos(i*PI/6),33*sin(i*PI/6),5.2])
  plate(axle,silver,0,0,0,Array.from({length:48},(_,i)=>[41*cos(i*PI/24),41*sin(i*PI/24)]),17,holes)
  disc(axle,nickel,0,0,0,25,23)
  ring(axle,steel,0,0,0,25,3,26)
  disc(axle,copper,0,0,0,10,27)
  rimBolts(axle,0,0,12*s,s,18,4)
  rimBolts(axle,0,0,10*s,s,40,12)
  const side=group(b,stem+'Plate',0,0,s*(wheelZ+42))
  armor(side,blue,'4',0,0,0,s===1?0:PI)
  box(side,black,0,0,-s*14,47,48,19,4)
  const pinZ=wheelZ+21
  disc(b,steel,hip,hy,(pinZ+Math.abs(upper.position.z)*cadScale)*s/2,7,pinZ-Math.abs(upper.position.z)*cadScale)
  const mount=group(b,stem+'PlateCarrier',hip,hy,pinZ*s)
  for(const x of [-19,19])rod(mount,edge,[0,0,0],[x,-12,3*s],4)
  disc(mount,black,0,0,0,12,8)
  legs.push({mount,side})
 }
 pivot(b,0,59,0,71,14)
 const turret=group(b,'Yaw',0,65)
 deck(turret,carbon,0,4,0,216,10,142)
 originCabin(turret,lightRail(turret,1))
 for(const s of sides){
  // Open bearing supports leave the two roller treads visible at the sides.
  box(turret,matte,31,11,s*60,70,6,8,2)
  for(const x of [3,59]){
   rod(turret,silver,[x,12,60*s],[x,38,60*s],3.5)
   rod(turret,edge,[x,38,60*s],[31,35,60*s],3.3)
   cap(turret,x,38,s*64,s,2)
  }
  hub(turret,31,35,s*60,10,12)
  disc(turret,steel,31,35,s*54,5,8)
 }
 const tilt=group(turret,'Pitch',31,35)
 const tube=barrel(tilt,27,0,0,133)
 // Bridge the roller guides to the SM01 rear face at X=50.17.
 ring(tilt,black,39,0,0,12,3,26,'x')
 ring(tilt,steel,48,0,0,13,2,4,'x')
 box(tilt,matte,43,15,0,14,7,22,1)
 for(const s of sides){
  box(tilt,black,108,-4,23*s,97,16,2)
  for(let j=0;j<18;j++)box(tilt,steel,68+j*4.8,-4,25*s,2.5,7,1)
  box(tilt,blue,61,-4,26*s,3,5,2)
 }
 // ECUST 0531 / 0612. Open lower frame beneath the upper drive case.
 box(tilt,matte,-53,0,0,34,44,91,4)
 deck(tilt,silver,-10,11,0,91,3,106,6)
 deck(tilt,carbon,-10,-21,0,91,3,106,6)
 for(const s of sides){
  const z=s*30
  const roller=group(tilt,s>0?'OriginRightRoller':'OriginLeftRoller',0,0,z)
  ring(roller,rubber,0,0,0,22,6,17,'y',40)
  disc(roller,nickel,0,0,0,16,16,'y',32)
  // Flush shaft end under the recessed camera seat.
  disc(roller,edge,0,-1,0,7,37,'y')
  for(let j=0;j<6;j++)disc(roller,black,11*cos(j*PI/3),-8,11*sin(j*PI/3),2.2,1,'y',8)
  disc(tilt,edge,0,15,z,20,5,'y',32)
  ring(tilt,steel,0,17,z,19,3,1,'y')
  ring(tilt,steel,0,-20,z,10,4,6,'y')
  for(const x of [-32,29]){
   disc(tilt,silver,x,-5,s*47,3.8,31,'y',8)
   disc(tilt,black,x,-23,s*47,3.4,3,'y',6)
   disc(tilt,steel,x,13,s*47,3,2,'y',6)
  }
  box(tilt,black,-9,s<0?13.575:15,s*52,88,s<0?2.15:5,3,1)
  box(tilt,steel,31,0,s*12,13,18,3)
 }
 // The SM01 starts at X=50.17. Locate both bodies from the roller
 // axis, keeping the full VT03 foot on the bridge behind the SM01.
 const opticalX=10.9,seat=20.5
 deck(tilt,edge,-2,seat-1.5,11,104,3,84,4)
 const transmitter=group(tilt,'VT03',opticalX-vt03Length/2,seat,tube.z)
 populateVT03(transmitter)
 // VT03 foot reaches Z=-30.212. The shared bridge steps down beside
 // the foot, leaving 0.788 mm to the HIK shell and 0.15 above the guide.
 const aim=group(tilt,'OriginAimCamera',opticalX,36.65,-50)
 const lensOffset=40.5
 camera(aim,lensOffset,0,0,true)
 group(aim,'OriginAimLens',lensOffset,0,0)
 for(const x of [-27,29]){
  box(tilt,edge,x,16.15,-50,9,3,38,.5)
  box(tilt,edge,x,16.075,-29,9,2.85,4)
  for(const z of [-38,-62])disc(tilt,steel,x,13.85,z,2,1.6,'y',10)
 }
 for(const s of sides)wire(tilt,black,[[-75,-8,s*43],[-56,27,s*42],[-41,27,s*32],[-29,27,s*15]],2.8)
 return ({f,a,e,t,wheels})=>{
  // Keep both link lengths fixed. The root rises off the plane only during the flight phase.
  const airTime=2*Math.sqrt(2*.186/fit.gravity),leap=clamp((t-.32)/airTime),flight=4*leap*(1-leap)
  const stride=smooth((t-.13)/.19)-smooth((t-.32-airTime)/.17)
  const crouch=smooth(t/.13)-smooth((t-.13)/.12)+smooth((t-.73)/.15)-smooth((t-.88)/.18)
  const q=originPose(f,198*stride-56*crouch)
  b.position.y=q.y+flight*186;b.rotation.z=q.angle
  solve(q,wheels)
  for(const [i,j] of legs.entries()){
   casters[i].rotation.z=(wheels[i+2]??wheels[i]*r/17)-q.angle-(q.frontX-235)/17
   j.mount.rotation.z=-.09*f
   j.side.position.x=hip+12*sin(j.mount.rotation.z)
   j.side.position.y=hy-12*cos(j.mount.rotation.z)
   j.side.rotation.z=j.mount.rotation.z
  }
  turret.rotation.y=a*(1-f);tilt.rotation.z=e*(1-f)
 }
}


export function buildOrigin(){
 const info={index:0,key:'ecust',school:'华东理工大学',name:'低姿越隧串联腿',type:'步兵',short:'华东理工',feature:'撑腿起跳',axis:'后撑降姿',detail:'双轮平衡 · 双侧气弹簧 · 降姿后撑过洞',ref:[0,6],duration:1.25,riseTime,speed:fit.speed[0]}
 const {root,body}=rig('ORIGIN')
 const update=ecust(root,body)
 batch(root)
 function pose({fold=0,yaw=0,pitch=0,special=0,spin=[0,0,0,0]}={}){
  update({f:clamp(fold),a:yaw,e:pitch,t:special,wheels:spin})
  root.updateMatrixWorld(true)
 }
 pose()
 return {info,root,body,pose}
}
