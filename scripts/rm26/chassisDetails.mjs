import * as T from 'three'
import {group,geo,disc,hub,box,ring,plate,panel,rod,lightBar,blue,black,carbon,edge,steel,silver,rubber,cream,PI,sides,turn} from '../tunnel_trio/parts.mjs'
import {honeycomb,profile} from './fabrication.mjs'

// Only the vertex colours survive the rigid-group bake. Keep the existing
// carbon lay-up on sheet stock and use separate colours for mouldings and metal.
function finish(source,colour){
  const m=source.clone()
  m.color.setHex(colour)
  return m
}
const hardcoat=finish(black,0x242629),graphite=finish(edge,0x393b40),alloy=finish(steel,0x737981)
const preload=finish(edge,0x194f9e),blueRim=finish(steel,0x3879c7)
const taurusTyre=finish(cream,0xd3cdbb),mecanumTyre=finish(rubber,0x595654),bitTyre=finish(rubber,0x545653)
const marker=finish(silver,0xbbbdbc)
const at=(r,a)=>[r*Math.cos(a),r*Math.sin(a)]
const circle=(r,n)=>Array.from({length:n},(_,i)=>at(r,turn*i/n))

function treads(wheel,material){
  // Both tyre builders put each individual roller on its own pivot. The
  // wheel's direct children include lathed annuli that must stay metallic.
  for(const pivot of wheel.children)if(pivot.isGroup){
    for(const part of pivot.children)if(part.geometry instanceof T.LatheGeometry)part.material=material
  }
}

function rim(wheel,r,taurus){
  // A thin web on the outer face of the double row. The seven windows
  // straddle the original spoke pattern and leave the bearing exposed.
  const holes=[circle(29,24)]
  for(let i=0;i<7;i++){
    const a=turn*(i+.625)/7
    holes.push([at(34,a-.17),at(34,a+.17),at(r-25,a+.30),at(r-22,a+.20),
      at(r-22,a-.20),at(r-25,a-.30)])
    const [x,y]=at(r-28,a-turn/14)
    disc(wheel,alloy,x,y,12,2.5,2,'z',6)
  }
  profile(wheel,taurus?hardcoat:graphite,0,0,10,circle(r-18,42),3,holes,0)
  ring(wheel,taurus?graphite:alloy,0,0,15,r-18,2,2,'z',28)
  disc(wheel,hardcoat,0,0,23,8.8,2,'z',12)
  disc(wheel,alloy,0,0,24,4.2,1.5,'z',6)
}

// Taurus p20, looking down on the chassis. The guard wraps around the wheel
// and returns to two fixed posts, while the wheel is free to turn inside it.
function taurusCorner(frame){
  const half=[[0,95],[17,94.5],[33,93],[50,90],[65,86],[76,82],[82,79.63],
    [89,72.63],[95,65],[100,56],[104,46],[106,34],[106,22],[103,8],
    [97,-6],[87,-23],[81,-28],[80,-15],[81,0],[85,15],[87,26],[86,39],
    [82,50],[76,59],[67,66],[55,70],[43,73],[29,75],[14,76],[0,76.5]]
  const shape=half.concat(half.slice(1,-1).reverse().map(([x,z])=>[-x,z]))
  plate(frame,black,0,0,0,shape,8).rotation.x=PI/2
  for(const s of sides){
    const mount=group(frame)
    if(s<0)mount.rotation.y=PI
    const z=-8*s
    // Relieve the two lower corners around the roller sweep.
    profile(mount,hardcoat,0,0,-s*20,[[58,75],[58,58],[66,48],[73,36],[78,36],[78,75]],75,[],2)
    profile(mount,graphite,0,0,s*18,[[60,71],[60,59],[72,40],[78,40],[78,71]],3,[],2)
    disc(mount,hardcoat,88,29,z,7,51,'y',8)
    disc(mount,alloy,88,7,z,7.6,4,'y',8)
    panel(mount,black,82,54,z,26,10,18,3)
    disc(mount,steel,88,60,z,3,3,'y',6)
    for(const [x,y] of [[90,4],[96,17]]){
      disc(frame,alloy,s*x,4.4,y,3,1.6,'y',8)
      disc(frame,hardcoat,s*x,5.4,y,1.6,.8,'y',6)
    }
    // The side rail fastens to the underside of the existing top cover.
    box(frame,hardcoat,s*65,78,-33,13,7,91)
    for(const [x,y] of [[74,46],[67,65]])disc(frame,steel,s*x,y,20,2.2,2,'z',6)
  }
  box(frame,hardcoat,0,81,15,136,2,6)
  panel(frame,black,0,85.5,-5,82,17,1.5,4).rotation.x=PI/2
  for(const s of sides)disc(frame,alloy,s*34,86.5,-5,2,1,'y',6)
}

// Small blue anodised preload nuts, separate from team-coloured LEDs.
function damper(p,x,y,z){
  disc(p,preload,x,y,z,10.3,10,'y',12)
  disc(p,blueRim,x,y-3,z,10.8,2,'y',12)
  disc(p,preload,x,y+6,z,7,5,'y',10)
  disc(p,steel,x,y+10,z,3,4,'y',8)
}

// Coordinates are in the fixed corner tray at (169,83) in plan.
// The diagonal web therefore lies at |X|+|Z|=313, inside
// the innermost roller face at 325.4. The higher roof spans the whole wheel.
export function bitWheelWell(tray,side,front,linkLane){
  const mirror=pts=>pts.map(([x,z])=>[x,side*z])
  const outside=mirror([[-69,-61],[-57,-73],[57,-73],[69,-61],[69,-8],[-12,73],[-57,73],[-69,61]])
  const slots=[-49,-29,-9,11,31,51].map(x=>mirror([[x-5,-56],[x+5,-56],[x+5,-13],[x-5,-13]]))
  profile(tray,carbon,0,-82,0,outside,3,slots,3).rotation.x=PI/2
  const wall=group(tray,'',28.5,-41,side*32.5)
  wall.rotation.y=side*PI/4
  honeycomb(wall,0,0,0,114,82,12,true)
  honeycomb(tray,-40,-41,side*71,56,82,12,true)
  for(const s of sides){
    box(wall,black,s*51,0,-side*5,9,82,9)
    box(wall,edge,0,s*37,-side*4,104,8,7)
    box(tray,black,s*59,-41,-side*(front?9:62),10,82,9)
  }
  box(tray,black,-60,-41,side*64,10,82,9)
  const inner=linkLane?16:front?-12:-48
  const casing=mirror([[-58,inner],[44,inner],[44,linkLane?19:-1],[-5,48],[-58,48]])
  profile(tray,hardcoat,0,-37,0,casing,61,[],4).rotation.x=PI/2
  for(let j=0;j<7;j++){
    const x=-43+j*12,end=Math.min(42,38-x)
    const start=linkLane?16:front?-12:-42
    if(end<=start)continue
    box(tray,edge,x,-4,side*(end+start)/2,6,6,end-start)
  }
}

function bitCorner(frame){
  // Retain the open wire hoop. Two split shoes pick up its ends on the
  // outside of the carriers, leaving the inboard lift well clear.
  for(const s of sides){
    damper(frame,s*67,52,-40)
    disc(frame,graphite,s*67,-15,-40,10,6,'y',10)
    rod(frame,hardcoat,[s*67,-16,-40],[s*83,-12,-38],6)
    panel(frame,graphite,s*94,-12,-32,29,14,13,4)
    for(const x of [86,101])disc(frame,steel,s*x,-4,-32,2.3,2,'y',6)
    disc(frame,hardcoat,s*84,-12,23,8,7,'y',10)
    box(frame,black,s*69,55,-50,19,7,16)
  }
}

// The reference shows the clevis between two carbon cheeks, with a single
// blue-topped coilover on the wheel centre plane (legUp/legLow/legSide).
// The joint spacing below is a visual fit in the game's millimetre frame.
function swingPlates(carrier,sx){
  const plane=group(carrier)
  if(sx<0)plane.rotation.y=PI
  const outside=[[-20,-12],[-13,-22],[0,-24],[59,-15],[113,-14],[139,-18],
    [153,-10],[155,7],[143,15],[65,20],[34,24],[0,25],[-18,16]]
  const vents=[[[21,-12],[47,-8],[32,4],[21,6]],
    [[42,10],[57,-8],[77,-6],[67,11]],[[76,10],[86,-6],[123,-7],[119,9]]]
  disc(plane,graphite,0,0,0,13,80,'z',16)
  disc(plane,hardcoat,34,14,0,4.6,80,'z',12)
  for(const s of sides){
    profile(plane,carbon,0,0,s*40,outside,4,vents,3)
    disc(plane,hardcoat,0,0,s*43,17,3,'z',20)
    disc(plane,alloy,0,0,s*45,6.5,4,'z',8)
    for(let k=0;k<5;k++){
      const [x,y]=at(12,k*turn/5)
      disc(plane,steel,x,y,s*45,1.7,2,'z',6)
    }
    for(const [x,y,r] of [[34,14,6.8],[139,0,9]]){
      disc(plane,hardcoat,x,y,s*42,r,4,'z',12)
      disc(plane,alloy,x,y,s*45,3.6,3,'z',6)
    }
    for(const [x,y] of [[17,15],[17,-15],[73,-11],[119,12]]){
      disc(plane,alloy,x,y,s*42,1.9,2,'z',6)
    }
  }
}

function wheelFork(joint,sx){
  // The fork splits around the tyre only. Its two silver cheeks sit inside
  // the carbon plates. A common pin behind the tread carries the lower eye.
  const fork=group(joint,'',-sx*36,-14,0)
  if(sx<0)fork.rotation.y=PI
  disc(fork,steel,0,0,0,6,72,'z',10)
  disc(fork,hardcoat,-84,12,0,4.5,71,'z',12)
  const side=[[-92,7],[-89,18],[-80,21],[-33,18],[3,23],[34,24],[44,17],[43,9],
    [20,-15],[10,-22],[-5,-23],[-22,-15],[-76,1],[-87,2]]
  const ports=[[[-76,9],[-63,16],[-44,13],[-40,1]],
    [[-37,13],[-17,14],[-21,-7],[-34,-3]]]
  for(const s of sides){
    profile(fork,silver,0,0,s*33.5,side,4,ports,3)
    disc(fork,graphite,36,14,s*37,7.5,9,'z',12)
    disc(fork,alloy,-84,12,s*35.5,5.5,2,'z',10)
    disc(fork,hardcoat,-84,12,s*37,2.5,1.5,'z',6)
    disc(fork,graphite,0,0,s*35.8,16,1.8,'z',18)
    disc(fork,hardcoat,0,0,s*36.9,11,1.5,'z',14)
    disc(fork,alloy,0,0,s*37.5,4,1,'z',6)
    for(let k=0;k<4;k++){
      const [x,y]=at(13,PI/4+k*PI/2)
      disc(fork,steel,x,y,s*37,1.4,1.5,'z',6)
    }
  }
}

// The rigid animation tracks carry position and orientation only. As the
// distance between eyes closes, the wound lower stem enters the hollow body.
function coilover(deck,i){
  const cap=group(deck,'DamperBody'+i),rod=group(deck,'DamperRod'+i)
  for(const eye of [cap,rod])ring(eye,graphite,0,0,0,6.4,1.45,11,'z',16)
  ring(cap,alloy,0,-26.7,0,4.4,1.3,42.6,'y',12)
  ring(cap,hardcoat,0,-22,0,10.3,1.4,26,'y',16)
  ring(cap,alloy,0,-34,0,10.5,1.6,2,'y',16)
  ring(cap,preload,0,-9,0,10.6,6.5,7,'y',16)
  ring(cap,blueRim,0,-12,0,10.9,6.5,1.5,'y',16)
  disc(rod,steel,0,26.7,0,2.6,42.6,'y',10)
  ring(rod,graphite,0,8,0,9,4,5,'y',12)
  const helix=Array.from({length:49},(_,k)=>new T.Vector3(
    6.8*Math.cos(k*PI/4),10+k*29/48,6.8*Math.sin(k*PI/4)))
  geo(rod,silver,new T.TubeGeometry(new T.CatmullRomCurve3(helix),48,1.25,5))
  ring(rod,alloy,0,39.5,0,8.2,3.2,2.5,'y',12)
  return {cap,rod}
}

export function legSuspension(deck,wheel,m,i,sx,sz){
  const hip=118,arm=139,offsetX=36,offsetY=14
  const track=wheel.position.z
  const carrier=group(deck,'Swing'+i,sx*hip,0,track)
  const joint=group(carrier,'Ankle'+i,sx*arm,0,0)
  hub(deck,sx*hip,0,sz*156,32,22)
  swingPlates(carrier,sx)
  wheelFork(joint,sx)
  const {cap,rod}=coilover(deck,i)
  // The rear brackets sit directly on the 45 mm deck cover. Their bottom
  // face is 0.2 mm below the local datum. Keep the CAD computer tray clear.
  const end=group(deck,'',198*sx,sx<0?45.2:58,109*sz)
  panel(end,graphite,0,.8,0,48,52,2,5).rotation.x=PI/2
  for(const s of sides)disc(end,steel,10*s,2,18*s,2.4,2,'y',6)

  return ()=>{
    // Keep the measured wheel path. Intersect the arm and rocker circles
    // at the elbow ahead of the hub, then solve both damper eyes from it.
    const y=m.r-deck.position.y
    const x=100+125*Math.cos(Math.asin((y+15)/125))
    wheel.position.x=sx*x
    const dx=x-hip,d=Math.hypot(dx,y)
    const along=(arm*arm-offsetX*offsetX-offsetY*offsetY+d*d)/(2*d)
    const normal=Math.sqrt(arm*arm-along*along)
    const ax=(along*dx-normal*y)/d,ay=(along*y+normal*dx)/d
    const swing=Math.atan2(ay,ax)
    const fork=Math.atan2(ay-y,ax-dx)-Math.atan2(offsetY,offsetX)
    carrier.rotation.z=sx*swing
    joint.rotation.z=sx*(fork-swing)
    cap.position.set(sx*(hip+34*Math.cos(swing)-14*Math.sin(swing)),
      34*Math.sin(swing)+14*Math.cos(swing),track)
    rod.position.set(sx*(x-84*Math.cos(fork)-12*Math.sin(fork)),
      y-84*Math.sin(fork)+12*Math.cos(fork),track)
    cap.rotation.z=rod.rotation.z=Math.atan2(rod.position.x-cap.position.x,cap.position.y-rod.position.y)
  }
}

// TCR's flat corner guards are part 781 in tcr.json. The small inlays sit on
// its 100 mm upper face. Leave the row of drilled holes at 20 mm centres open.
function tcrInlays(root){
  const points=[]
  function tile(x,z){
    const y=100.28,d=3.25
    points.push(x-d,y,z,x,y,z+d,x+d,y,z, x-d,y,z,x+d,y,z,x,y,z-d)
  }
  for(let j=-7;j<=7;j++){
    tile(j*10,292.5)
    tile(j*10,307)
  }
  for(let j=-7;j<7;j++)tile(j*10+5,299.5)
  for(const s of sides){
    for(const [x,z] of [[80,292],[79,306],[88,304],[95,299],[101,293],[86,297],[92,291],[86,286],
      [92,282],[98,278],[106,284],[113,279],[120,274],[109,271],[108,260],[108,252]]){
      tile(s*x,z)
    }
  }
  const marks=new T.BufferGeometry()
  marks.setAttribute('position',new T.Float32BufferAttribute(points,3))
  marks.computeVertexNormals()
  for(let j=0;j<4;j++)geo(root,marker,marks).rotation.y=PI/4+j*PI/2
}

// The original rear uprights clash with the folded tail. Route the pair
// through the gap between the top of the rear plate and the computer tray.
export function rearOmniLight(deck){
  const bar=lightBar(deck,blue,-265,91,0,-PI/2,-.23)
  for(const s of sides){
    profile(deck,edge,0,0,s*56.5,[[-224,42],[-210,42],[-210,65],[-216,71],[-251,71],
      [-254,75],[-254,93],[-262,93],[-262,63],[-224,63]],5,[],2)
    disc(deck,steel,-218,57,s*59.5,2.8,2,'z',8)
    box(deck,black,-258,89,s*56.5,8,17,9)
  }
  return bar
}

function tcrHandles(deck){
  // The rear has a lamp mount in place of a handle.
  for(const a of [0,PI/2,-PI/2]){
    const g=group(deck)
    g.rotation.y=a
    for(const s of sides){
      box(g,hardcoat,218,60,s*56,16,5,18)
      disc(g,graphite,218,66.2,s*56,4,1.6,'y',10)
      disc(g,steel,218,67.5,s*56,2.3,1.7,'y',6)
    }
  }
}

export function dressChassis({root,deck,m,legs,bit,t,c}){
  if(c){
    tcrInlays(root)
    tcrHandles(deck)
  }
  for(let i=0;i<4;i++){
    const sx=i<2?-1:1,sz=i%2?-1:1
    const wheel=root.getObjectByName('Wheel_'+i)
    if(legs)continue
    const frame=wheel.parent
    if((t&&!m.regional)||bit){
      treads(wheel,t?taurusTyre:bitTyre)
      rim(wheel,m.r,t)
      if(t)taurusCorner(frame)
      else bitCorner(frame)
    }
    if(c){
      disc(frame,hardcoat,-sx*sz*56,58,-41,10,10,'y',12)
      disc(frame,alloy,-sx*sz*56,64,-41,6,3,'y',8)
    }
  }
}
