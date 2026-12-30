import * as T from 'three'
import {assembly} from '../rm26/assembly.mjs'
import cad from '../rm26/alliance.json' with {type:'json'}
import early from '../rm26/allianceEarly.json' with {type:'json'}
import rail from '../rm26/allianceRail.json' with {type:'json'}
import {group,geo,lightBar,camera,speed17,carbon,steel,silver,black,edge,rubber,red,box,disc,ring,rod} from './parts.mjs'
import {populateVT03} from './vt03.mjs'
import {vt03Length} from '../ground_parts.mjs'

const base=assembly(cad,'base'),turn=assembly(cad,'turn'),head=assembly(cad,'head')
const belt=assembly(early,'belt'),bay=assembly(early,'case'),gun=assembly(early,'gun'),lift=assembly(early,'lift')
const lime=new T.MeshStandardMaterial({name:'InfantryBall17',color:0xbaff52,roughness:.48})
const ball=new T.SphereGeometry(8.4,16,12)
const twill=carbon.clone()
twill.name='NjustTwill'
twill.color.setHex(0x25282e)

export function runningGear(fork,idx){
 const carrier=group(fork,'NjustGuard'+idx,48)
 const add=assembly(rail,'fork')
  add(carrier,carbon,[200,204,208,210,211,213,214])
  add(carrier,black,[183,184,188,192,193,194,197,201,205,209])
  add(carrier,steel,[180,181,185,186,187,190,191,195,196,202,203,206,207,212,215,216])
 // Keep the outboard nodes on the four existing terrain-following forks.
 for(const z of [-27,27])box(fork,edge,12,29,z,30,32,6,1)
}

function lower(b,yaw){
 const h=yaw.position.y
 const mount=group(b,'ChassisOutlet',0,h)
 const output=group(yaw,'YawOutput')
 const motor=group(b,'YawMG4010E',-112.5,h-39.5)
 motor.userData.model='MG4010E-i10'
 base(motor,black,[189],112.5,39.5)
 base(group(b,'FeedSleeve',0,h),carbon,[58])
 base(mount,edge,[75,77,82,83,197])
 base(mount,black,[190])
 // The national configuration suppresses the small pulley, belt and
 // bearing cover. The provincial assembly retains them on the same axes.
 belt(mount,carbon,[102,103,109,112])
 belt(mount,rubber,[108])
 belt(mount,steel,[106])
 belt(output,edge,[107])
 turn(output,edge,[201])
 const wheel=group(b,'YawMotorPulley',-112.5,h-9.5)
 wheel.rotation.x=-Math.PI/2
 const local=group(wheel,'',112.5,0,9.5)
 local.rotation.x=Math.PI/2
 belt(local,steel,[110])
}

function earlier(yaw,pitch){
 const pc=group(yaw,'NjustComputer')
 bay(pc,twill,[140,142,159,186,209,212])
 bay(pc,black,[178,183,188,189,203,205,220,228,233])
 bay(pc,edge,[152,158,165,168,169,184,187,196,198,204,207,208,213,214,215,221,224,229,232])
 gun(pitch,steel,[143,144,146,149,154,155,157,160,252,257])
 gun(pitch,carbon,[156,230,255])
 gun(pitch,black,[256])
 const sight=group(pitch,'Sight')
 lift(sight,carbon,[162])
 lift(sight,steel,[145,148,210,216,250])
 lift(pitch,black,[150])
 populateVT03(group(sight,'VT03',127.7-vt03Length/2,55.74,-1.01))
 // The two pins lie on parallel X axes. Translate the tray by their
 // common chord so its normal stays parallel to the launcher floor.
 const arms=[[147,-64.6],[259,-34.6]].map(([id,z])=>{
  const arm=group(pitch,'TransmitterLink'+id,0,-1.2,z)
  lift(arm,edge,[id],0,1.2,-z)
  return arm
 })
 const y=48.44,z=48.59,r=Math.hypot(y,z)
 // Stop once the common VT03 roof is below 250 mm on both chassis.
 const stop=-Math.atan2(z,y)-Math.acos((y-51)/r)
 return f=>{
  const a=f*stop
  for(const arm of arms)arm.rotation.x=a
  sight.position.set(0,y*Math.cos(a)-z*Math.sin(a)-y,y*Math.sin(a)+z*Math.cos(a)-z)
 }
}

function finalStage(yaw,pitch){
 const pc=group(yaw,'NjustComputer')
 turn(pc,twill,[225,234,237,241,242,251])
 turn(pc,edge,[205,221,227,252,307])
 turn(pc,steel,[208,220,222,226,228,229,230,231,232,233,235,244,245,246,247,250,254,257,258,259,260,298,308])
 turn(pc,black,[211,243,255])
 turn(yaw,carbon,[248])
 head(pitch,steel,[219,223,224,238,278,279,280,289,290])
 head(pitch,carbon,[215,239])
 const sight=group(pitch,'Sight',140.08,-14.8,-56)
 populateVT03(group(sight,'VT03',-vt03Length/2))
 return ()=>{}
}

// National assembly datums, in mm. Both vehicles use the original arm, tie,
// bearings, cheeks and slides without changing mesh scale or pin spacing.
export function alliancePitchFeed(yaw,origin=false){
 const pitch=group(yaw,'Pitch',.03,80)
 const crank=group(yaw,'PitchCrank',-37.623021,66.5)
 const link=group(crank,'PitchCoupler',-6.840403,18.793852)
 const arm=assembly(cad,'arm')
 arm(crank,steel,[206,264,268,270,283,295,300])
 arm(crank,edge,[271])
 assembly(cad,'tie')(link,silver,[272])
 const output=group(pitch,'PitchOutput')
 head(output,edge,[296])
 head(output,steel,[207,266,274])
 assembly(cad,'seat')(group(yaw,'PitchBearings',.03,80),steel,[265,275,286,288])
 turn(yaw,steel,origin?[314]:[299,310,311,313,314])
 turn(yaw,edge,[212,214,282,292,297])
 const guide=group(yaw,'Gooseneck')
 turn(guide,carbon,[269])
 if(origin){
  // The motor back plate is a separate solid inside 弹链集成. Its two faces
  // are at -98.2 / -94.2 mm. Only this plate moves to clear the 4310 cap.
  const mesh=guide.children[0],g=mesh.geometry=mesh.geometry.clone()
  const a=g.attributes.position
  for(let i=0;i<a.count;i++)if(a.getZ(i)<-94)a.setZ(i,a.getZ(i)-7.2)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  for(const x of [-57.635,-17.615])for(const y of [43.485,89.515]){
   disc(guide,steel,x,y,-77.8,1.5,47.2,'z',16)
  }
 }
 turn(guide,edge,[261])
 const spacers=group(guide,'FeedSpacers'),front=group(spacers,'FrontSpacers')
 // Matched bores on the two Z = ±12 mm inner faces of 弹链集成.
 for(const [x,y,r] of [[-46.66,40,2.9],[-46.66,55,2.9],[-22.97,5,3],[23,5,3],[1.03,37,2.6]]){
  const frame=x>0?front:spacers
  disc(frame,silver,x,y,0,r,24,'z',12)
  disc(frame,steel,x,y,0,1.45,32,'z',12)
 }
 head(pitch,steel,[285,291])
 for(const [id,name,x,y] of [[209,'UpperSlide',5.7,12.2],[210,'LowerSlide',7,-15.55]]){
  const slide=group(pitch,name,x,y)
  head(slide,silver,[id],-x,-y)
 }
 const charge=group(pitch,'NjustCharge')
 head(charge,black,[302])
 // 17 mm passage in 弹链集成, including the section inside the slip ring.
 const rounds=group(guide,'FeedRounds')
 rounds.userData.pivotFeed=true
 const route=[[3.07,0],[-13.698,77.0509],[-25.8001,65.2653],[-29.5856,48.7729],[-23.7908,32.8565],[-10.1421,22.777],[-.8533,8.6067],[0,-8.6],[0,-25.8],[0,-43],[0,-60.2]]
 route.forEach(([x,y],i)=>geo(group(i?rounds:pitch,'FeedRound'+i,x,y),lime,ball))
 group(pitch,'LauncherInlet',3.07)
 head(group(pitch,'AccelerationSeat'),edge,[277])
 return pitch
}

export function alliance(b,stage){
 const national=stage==='national'
 const yaw=group(b,'Yaw',0,40.33)
 lower(b,yaw)
 const motor=group(yaw,'PitchMG4010E',-37.623021,66.5,-73.7)
 motor.userData.model='MG4010E-i10'
 turn(motor,black,[273],37.623021,-66.5,73.7)
 const pitch=alliancePitchFeed(yaw)
 const guard=group(yaw,'NjustFeedCover')
 turn(guard,twill,[309])
 const housing=group(pitch,'WheelHousing')
 head(housing,carbon,[256,303,281])
 head(housing,edge,[293])
 for(const [i,z,id,cap] of [[0,-36.75,294,304],[1,36.75,306,305]]){
  const drive=group(pitch,i?'DriveRight':'DriveLeft',58,0,z)
  head(drive,rubber,[id],-58,0,-z)
  const hub=group(pitch,i?'NjustHubRight':'NjustHubLeft',58,0,z)
  head(hub,steel,[cap],-58,0,-z)
 }
 const shroud=group(pitch,'Shroud')
 speed17(shroud,203.83,0,0)
 const optic=group(shroud,'OpticFrame',137.72,1,80)
 camera(optic,31,-1,0)
 const foldSight=national?finalStage(yaw,pitch):earlier(yaw,pitch)
 const uwb=group(yaw,'NjustUwb')
 uwb.userData.uw01Seat=national?[-195.38,75.27,-139.2,Math.PI]:[-195.41,75.27,-144.2,Math.PI/2]
 lightBar(yaw,red,.12,79.29,national?-153.56:-158.56,Math.PI,-.4)
 return {yaw,pitch,foldSight}
}
