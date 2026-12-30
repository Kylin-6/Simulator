import source from './taurusCad.json' with {type:'json'}
import {assembly} from './assembly.mjs'
import {group,box,wire,black,edge,carbon,steel,rubber,white,PI,turn,sides,speed17} from '../tunnel_trio/parts.mjs'
import {optics} from './fabrication.mjs'

const chassis=assembly(source,'deck'),corner=assembly(source,'wheel')
const link=assembly(source,'link'),headPart=assembly(source,'head')
const tread=white.clone()
tread.color.setHex(0xd3cdbb)

// Regional STEP. CAD (Z,Y,X) maps to game (forward,up,right).
// The pulley planes are at 108.1 mm, with identical pitch profiles.
export function taurusBase(deck){
  const frame=group(deck,'TaurusCarbon')
  const plates=[314,315,316,317,324,326,327,330,337,338,339,340,360,363,364,369,370,373,
    377,378,385,386,387,388,389,390,392,393,397,398,399,400,401,403,404,405,406,407,408,409,410,411,412,413,414,415,416,417]
  const alloy=[36,37,56,57,234,235,311,312,313,318,319,320,321,322,323,325,328,329,333,334,335,336,341,342,351,352,357,358,359,361,362,371,372,383,384,395,396,423,424,425,426,427,428,429,430,435]
  chassis(frame,carbon,plates)
  chassis(frame,edge,alloy)
  chassis(frame,edge,[290,292]) // fixed LI01 feet on the deck
  chassis(frame,black,[0,1,18,19,38,39,58,59,203,204,205,220,221,224,236,264,277,278,279,280,281,
    353,354,355,356,374,375,376,379,380,381,382,394,402,434,436,437])
  slipRing(deck,false)
  const feeder=group(deck,'TaurusFeeder',.75,33.37-110.5,-165)
  chassis(feeder,edge,[592,593,594,595,596,597,598,599,601],-.75,77.13,165)
  chassis(feeder,black,[600],-.75,77.13,165)
  const motor=group(deck,'TaurusYawMotor',0,-30.275,75)
  chassis(motor,black,[310],0,30.275,-75)
  const pulley=group(deck,'YawMotorPulley',0,-2.4,75)
  pulley.rotation.x=-PI/2
  const seat=group(pulley);seat.rotation.x=PI/2
  chassis(seat,steel,[431,432,433],0,2.4,-75)
  chassis(deck,black,[418,420,421])
  for(const s of sides)box(deck,rubber,s*32,-2.4,37.5,1.6,6.4,75)
  for(let i=0;i<2;i++){
    const pts=Array.from({length:21},(_,k)=>[32*Math.cos(k*PI/20),-2.4,i*75+(i?1:-1)*32*Math.sin(k*PI/20)])
    for(const y of [-2,0,2])wire(deck,rubber,pts.map(([x,h,z])=>[x,h+y,z]),1.15)
  }
}
// STEP 5/442 is one solid. Split its upper flange and outgoing wires at
// the 112.2 mm shoulder, so the terminals stay registered with the pulley.
function slipRing(parent,rotating){
  const slip=group(parent,rotating?'SlipRingOutlet':'SlipRing2042')
  chassis(slip,black,[442])
  slip.traverse(o=>{
    if(!o.isMesh)return
    const geo=o.geometry.clone(),v=geo.attributes.position
    const keep=[]
    for(let i=0;i<v.count;i+=3){
      const bottom=Math.min(v.getY(i),v.getY(i+1),v.getY(i+2))
      if((bottom>=1.695)===rotating)keep.push(i,i+1,i+2)
    }
    geo.setIndex(keep)
    geo.computeVertexNormals()
    o.geometry=geo
  })
}
export function taurusOutput(yaw){
  // The output in the chassis STEP is already turned by the saved Yaw
  // angle. Express it at game zero so the bolt pattern follows the fork.
  const flange=group(yaw,'YawOutputPulley')
  flange.rotation.y=-Math.asin(.02391824640596285)
  slipRing(flange,true)
  chassis(flange,steel,[419,422])
}
export function taurusWheel(frame,wheel,i){
  const drive=group(frame,'TaurusDrive'+i,0,0,-25)
  corner(drive,black,[462,564],0,0,25)
  corner(frame,steel,[463,469,475,570,568])
  corner(frame,edge,[468,474,476,477,478,560,561,562,563,571,572,573])
  corner(frame,carbon,[565,566,567,569])
  corner(frame,black,[575,576])
  corner(wheel,edge,[451,479,480,482,484,486])
  corner(wheel,black,[481,485])
  // The file supplies one OTOW roller per row. Repeat on the fourteen
  // bearing stations of the two staggered rim halves, omitting sweep solids.
  for(let k=0;k<14;k++){
    const pair=group(wheel);pair.rotation.z=k*turn/14
    corner(pair,tread,[491,527])
    corner(pair,steel,[488,524])
  }
}
export function taurusWeb(arm,level,az,x,y,poses){
  // Dimensions in the plane of the large pitch plates, relative to
  // the lower trunnion. The saved assembly has the arm folded 64.09 deg.
  const lower=assembly(source,'lower')
  const base=group(az,'FeedBase',x,y)
  lower(base,edge,[13,14,15,16,17,18,19,20,21])
  lower(base,steel,[185,186,190,191])
  link(group(arm,'FeedSpine'),black,[22,23,25,26,27,28,29,30,31,33,34,35,36,37])
  link(arm,edge,[106])
  const motor=group(base,'TaurusLiftMotor',-52,4.2)
  lower(motor,black,[195,196],52,-4.2)
  lower(motor,steel,[166,168],52,-4.2)
  const crank=group(motor,'TaurusLiftCrank'),rod=group(motor,'TaurusLiftRod')
  const first=Math.atan2(6.87488274-4.2,-91.91046232+52)
  const second=Math.atan2(28.32477-6.87488274,-58.304684+91.91046232)
  const driver=group(crank),coupler=group(rod)
  driver.rotation.z=-first
  coupler.rotation.z=-second
  lower(driver,edge,[98,99,100,101],52,-4.2)
  lower(coupler,steel,[104],91.91046232,-6.87488274)
  const tray=group(arm,'UwbTray',-29.99575992,146.96988967)
  assembly(source,'tray')(tray,carbon,[159,160,161,162,163,164])
  tray.userData.uw01Seat=[-36.946884,17.168912,107.46,PI]
  const bar=group(az,'UwbCoupler',x-52,y+4.2)
  assembly(source,'coupler')(bar,edge,[167])
  poses.push(()=>{
    const a=arm.rotation.z
    bar.rotation.z=a
    tray.rotation.z=-a
    const dx=52-64.8207432*Math.sin(a),dy=64.8207432*Math.cos(a)-4.2
    const r=40,l=39.86785656,d=Math.hypot(dx,dy)
    const b=Math.atan2(dy,dx)+Math.acos(Math.min(1,(d*d+r*r-l*l)/(2*d*r)))
    crank.rotation.z=b
    rod.position.set(r*Math.cos(b),r*Math.sin(b),0)
    rod.rotation.z=Math.atan2(dy-rod.position.y,dx-rod.position.x)
  })
  // The upper 4310 is coaxial with the small pitch output.
  headPart(group(arm,'TaurusPitchMotor',0,120),black,[183,184])
  headPart(level,steel,[187,188])
  // STEP 4: bracket 24 joins case 192 to the moving large pitch plate 39.
  // All four solids use the plate's local frame, independent of GunPitch.
  const pc=group(arm,'TaurusComputer')
  const shell=assembly(source,'pc')
  shell(pc,edge,[24,193])
  shell(pc,black,[192])
  shell(pc,carbon,[194])
  link(arm,carbon,[39,109])
  link(arm,edge,[32,38,107,108])
  link(arm,black,[124,125,142,143])
}
export function taurusHead(head,m){
  headPart(head,edge,[111,112,113,115])
  const plate=group(head,'TaurusCameraPlate')
  headPart(plate,carbon,[95,96])
  headPart(plate,edge,[40,49,59,76,114,116])
  const motors=group(head,'Launcher3508Motors')
  headPart(motors,black,[41,110])
  headPart(motors,steel,[92,93])
  for(const s of sides){
    const wheel=group(head,s<0?'LeftRoller':'RightRoller',66,0,s*36)
    headPart(wheel,edge,[s<0?44:42],-66,0,-s*36)
    headPart(wheel,rubber,[s<0?45:43],-66,0,-s*36)
  }
  speed17(head,m.reach,0,0)
  group(head,'Bore',m.reach,0,0)
  optics(head,[212,0,46],[208,-1,-48.8],true)
}
