import {bindInfantryPitch} from '../../frontend/src/infantryPitch.ts'
import {alliancePitchFeed} from './alliance.mjs'
import {lowerDrive,motor,njustPitchLimits} from './infantryDrive.mjs'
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
// X/Z profiles on the two top faces. Window rims and vent lands are
// continuous with the side returns. The motor cover opens toward the camera.
function cabinRoof(tray,twill){
 const poly=points=>points.map(([x,z])=>new T.Vector2(x,z))
 function cover(m,y,thickness,outline,cutouts=[]){
  const shape=new T.Shape(poly(outline))
  for(const cut of cutouts)shape.holes.push(new T.Path(poly(cut)))
  const g=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false})
  geo(tray,m,g.translate(0,0,-thickness/2),0,y,0).rotation.x=PI/2
 }
 function slot(x,z,w,d,c=1,tilt=0){
  return oct(w/2,d/2,c).map(([u,v])=>[x+u+v*tilt,z+v])
 }
 function screw(x,top,z){
  disc(tray,edge,x,top+.16,z,2.9,.36,'y',12)
  disc(tray,nickel,x,top+.51,z,1.95,.56,'y',12)
  disc(tray,enamel,x,top+.815,z,1,.08,'y',6)
 }
 const rearVents=[slot(-132,0,61,99,7)]
 const frontVents=[]
 for(const s of sides){
  for(let i=0;i<6;i++)rearVents.push(slot(-157+10*i,69*s,5.4,28,2,.19*s))
  for(let i=0;i<6;i++)frontVents.push(slot(-69+11*i,s<0?-99.5:82,5,14,1.8,.18*s))
  // Peripheral rails and two full-width crossmembers carry the hatch.
  box(tray,edge,-132,70.5,s*90,82,5,6)
  box(tray,edge,-37,68.5,s<0?-108.5:91,98,5,4)
  box(tray,matte,-37,69,s*72,98,4,4)
  box(tray,edge,-132,70,s*49,65,4,6)
  for(const x of [-166,-98]){
   box(tray,edge,x,70.5,s*45,7,5,90)
   screw(x,75,s*87)
   screw(x,75,s*43)
  }
  for(const x of [-82,-16,6])screw(x,73,s<0?-104.5:87)
 }
 // Recessed, independently fastened grille over a finned aluminium sink.
 cover(twill,74,2,slot(-132,0,83,190,5),rearVents)
 cover(edge,72.5,1,slot(-132,0,65,103,8),[slot(-132,0,51,87,5)])
 const grille=[]
 for(const k of sides)for(let i=0;i<7;i++)grille.push(slot(-132+k*12,(i-3)*11,18,5,1.8,k*.35))
 cover(matte,73.9,1.8,slot(-132,0,59,97,6),grille)
 for(const k of sides)for(const j of sides)screw(-132+k*24,74.8,j*40)
 box(tray,black,-132,66,0,49,2,85)
 for(let j=-5;j<=5;j++)box(tray,steel,-132+j*4,69,0,1.2,4.5,80)
 // A turned-down lip across the rear of the open camera notch.
 for(let i=-3;i<=3;i++)frontVents.push(slot(-68,i*16,17,7,2))
 cover(twill,72,2,[[-86,-107.5],[-81,-112.5],[8,-112.5],[12,-108.5],[12,-74],[8,-70],
  [-46,-70],[-53,-63],[-53,63],[-46,70],[8,70],[12,74],[12,91],[8,95],[-81,95],[-86,90]],frontVents)
 box(tray,edge,-83,69.5,0,5,3,180)
 box(tray,matte,-55,69.5,0,4,3,142)
 for(const k of sides)for(const x of [-82,-58])screw(x,73,k*62)
 // Return flanges beside the open seam between the independent covers.
 for(const k of sides){
  box(tray,edge,-92,41,k*84,3,64,18)
  box(tray,matte,-85,39,k*81,2,62,18)
 }
}
function originCabin(turret,rail){
 const tray=group(turret,'OriginElectronics')
 const rear=rail.position.x-rail.userData.rearSpan
 // Two separate vented shells. The front shell encloses the stationary motor.
 const twill=carbon.clone()
 twill.name='NjustTwill'
 twill.color.setHex(0x25282e)
 deck(tray,matte,-130,7,0,87,5,188,6)
 box(tray,belt,-132,37.25,0,75,55.5,154,4)
 for(const s of sides){
  const z=s*94
  ventPlate(tray,twill,-132,41,z,83,66,[-5,6,17].map(x=>[x,31,2.8]),2.5)
  // Wrap the feed and loom behind the front edge of the camera. Leave
  // the straight run of the coupler clear on the inboard face.
  const wall=s<0?-111.5:z
  ventPlate(tray,twill,-37,39,wall,98,66,[-36,-20,-4,12].map(x=>[x,42,4]),2.5)
  if(s>0)box(tray,matte,-37,7,s*76,98,4,37,1)
  else{
   box(tray,matte,-37,7,-108,98,4,5,.75)
   for(const x of [-82,7])box(tray,matte,x,7,-86,7,4,45,1)
  }
  box(tray,edge,10,19,s<0?-90:81,3,21,s<0?41:24,1)
  box(tray,edge,10,68,s<0?-91.75:83,3,6,s<0?37.5:20,1)
  for(const y of [12,66])cap(tray,7,y,wall+2*s,s,1.8)
  // Pillar shoulders sit on the base and reach the underside of the rails.
  for(const [x,base,top,span] of [[-166,9.5,68,87],[-98,9.5,68,87],[-82,9,66,89],[s<0?0:-16,9,67,74]]){
   const lip=x>=-82&&s<0?110.5:93
   const reach=x===0&&s<0?107.5:span
   const vz=s*reach
   for(const y of [12,66])cap(tray,x,y,s*(lip+3),s,1.6)
   disc(tray,steel,x,(base+top)/2,vz,2.6,top-base,'y',12)
   for(const y of [base+1.5,top-1.5])disc(tray,edge,x,y,vz,3.65,3,'y',12)
   // Folded tabs tie the side-panel fasteners to the pillar.
   for(const y of [12,67])box(tray,matte,x,y,s*(reach+lip)/2,6,3,lip-reach)
  }
  for(const [x,vz] of [[-20,89],[-157,82]]){
   if(x===-20&&s<0)continue
   box(tray,edge,x,25,vz*s,7,20,7,1)
   box(tray,black,x,24,(vz+93)/2*s,8,14,93-vz+1)
  }
  for(const [j,m] of [belt,copper,edge].entries())
   wire(tray,m,s<0?[[-20,18+j*4,-108],[-56,16+j*4,-108],[-75,18+j*4,-108],[-90,30+j*4,-88],[-117,36+j*5,-83],[-157,24+j*4,-82]]:[[-20,18+j*4,s*89],[-56,16+j*4,s*90],[-90,18+j*4,s*88],[-117,36+j*5,s*83],[-157,24+j*4,s*82]],1.55)
 }
 cabinRoof(tray,twill)
 ventPlate(tray,matte,rear+1.5,41,0,188,64,[-70,-55,-40,-25,25,40,55,70].map(x=>[x,33,3])).rotation.y=-PI/2
 for(const x of [rear+8,-100,-22]){
  box(tray,edge,x,35,98,9,36,7,2)
  for(const y of [23,47])disc(tray,steel,x,y,102,3,4)
 }
}
function lightRail(p,s){
 const rail=lightBar(p,blue,-173.5+285/2,38,(102+31.07158/2)*s,0)
 rail.userData.rearSpan=285/2
 return rail
}
function ecust(root,b){
 const {wheels:driveWheels,solve,k:cadScale,rig:serialRig}=bindOrigin(b)
 const r=53,hip=-14,hy=10
 const casters=[]
 plate(b,matte,0,-22.1,0,oct(183.5,74,17),38.8,[[0,0,14],[-102,0,32]]).rotation.x=PI/2
 plate(b,matte,0,31.5,0,oct(183.5,74,17),20,[[0,0,62]]).rotation.x=PI/2
 for(const x of [-153,119])box(b,matte,x,9.4,0,42,24.2,136,4)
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
  if(s>0){
   plate(b,black,0,49,0,oct(202,105.5,12),6,[[0,0,62]]).rotation.x=PI/2
  }
  else deck(b,black,0,-49,0,404,6,211,17)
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
 // The 80 mm Alliance pitch height is set from the bottom of the feed.
 // Recess the rotary union below the original shell, keeping the UWB datum.
 const turret=group(b,'Yaw',0,22.8)
 lowerDrive(b,turret)
 const shell=group(turret,'OriginShell',0,65-22.8)
 originCabin(shell,lightRail(shell,1))
 const pitch=alliancePitchFeed(turret,true)
 // Part 270 ends at Z=-53.2. The 4310 register projects 1.7 mm.
 motor(turret,'Pitch4310',-37.623021,66.5,-54.9,0)
 const tilt=group(pitch,'OriginReceiver',58)
 const tube=barrel(tilt,27,0,0,133)
 // ECUST 0531 / 0612. Open lower frame beneath the upper drive case.
 for(const k of sides)box(tilt,matte,-43,6,34*k,14,26,23,4)
 for(const k of sides)deck(tilt,silver,-10,11,k*37,91,3,32,5)
 box(tilt,silver,12,11,0,47,3,42)
 // One open-backed lower guard. The centre slot follows the feed elbow.
 plate(tilt,carbon,0,-21,0,[[-13,-48],[-10,-53],[30,-53],[35,-48],[35,48],[30,53],
  [-10,53],[-13,48],[-13,23],[8,23],[12,19],[12,-19],[8,-23],[-13,-23]],3).rotation.x=PI/2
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
  for(const x of [-10,29]){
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
 // Leave the fixed feed cheeks a window between the two VT03 mounting strips.
 plate(tilt,edge,0,seat-1.5,0,[[-54,-19],[-54,-27],[-50,-31],[46,-31],[50,-27],
  [50,49],[46,53],[-50,53],[-54,49],[-54,19],[-16,19],[-12,15],[-12,-15],[-16,-19]],3).rotation.x=PI/2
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
 for(const s of sides)wire(tilt,black,[[-49,5,s*43],[-56,27,s*42],[-41,27,s*32],[-29,27,s*15]],2.8)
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
  turret.rotation.y=a*(1-f);pitch.rotation.z=e*(1-f)
 }
}


export function buildOrigin(){
 const info={index:0,pitchLimits:njustPitchLimits,key:'ecust',school:'华东理工大学',name:'低姿越隧串联腿',type:'步兵',short:'华东理工',feature:'撑腿起跳',axis:'后撑降姿',detail:'双轮平衡 · 双侧气弹簧 · 降姿后撑过洞',ref:[0,6],duration:1.25,riseTime,speed:fit.speed[0]}
 const {root,body}=rig('ORIGIN')
 const update=ecust(root,body)
 batch(root)
 const feedYaw=root.getObjectByName('Yaw')
 const syncPitch=feedYaw&&bindInfantryPitch(feedYaw,root.getObjectByName('Pitch'))
 const pulley=root.getObjectByName('YawMotorPulley')
 function pose({fold=0,yaw=0,pitch=0,special=0,spin=[0,0,0,0]}={}){
  update({f:clamp(fold),a:yaw,e:clamp(pitch,...info.pitchLimits),t:special,wheels:spin})
  syncPitch?.()
  if(pulley)pulley.rotation.z=feedYaw.rotation.y
  root.updateMatrixWorld(true)
 }
 pose()
 return {info,root,body,pose,syncPitch}
}
