// The lift follows the V2 side drawing. The body is a photo fit. Only the nine goose-neck parts come from
// the read-only ARTINX assembly. All dimensions below are in game millimetres.
import * as T from 'three'
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {speed17,camera,lightBar,blue,white,group,geo,disc,box,ring,rod,wire,carbon,black,edge,silver,steel,rubber,sides,PI} from '../tunnel_trio/parts.mjs'
import {profile,truss,transmitter} from './fabrication.mjs'
import {vt03Lens} from '../ground_parts.mjs'
import parts from './gooseneck.json' with {type:'json'}

function joint(p,id,material){
  const [points,indices]=parts[id],g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points.map(n=>n*.01),3))
  g.setIndex(indices)
  return geo(p,material,toCreasedNormals(g,Math.PI/5))
}

// Visual drive layout. Motor envelope follows the team's J4310P STEP.
// The yaw drive uses local +Z as the output axis with the belt centred at z=0.
function drive(base,output,span,r,face){
  const input=group(base,'YawMotorPulley',-span,0,0)
  const motor=group(base,'',-span,0,face)
  disc(motor,black,0,0,-21,28.5,42,'z',36)
  for(const z of [-40,-5])ring(motor,edge,0,0,z,28.7,3,3,'z',36)
  ring(motor,steel,0,0,0,24,3,1.5)
  disc(motor,steel,0,0,-face/2,8,-face)
  for(let j=0;j<8;j++){
    const a=j*PI/4
    disc(motor,steel,24*Math.sin(a),24*Math.cos(a),-42,1.6,2,'z',8)
  }
  for(const parent of [input,output]){
    const x=0
    disc(parent,edge,0,0,0,r-5,4,'z',48)
    ring(parent,steel,0,0,3,9,5,3,'z',32)
    for(let j=0;j<32;j++){
      const a=j*PI/16
      box(parent,edge,r*Math.cos(a),r*Math.sin(a),0,1,1.8,8).rotation.z=a
    }
    ring(parent,black,x,0,0,r,r-6,10,'z',48)
    for(const s of sides)ring(parent,edge,x,0,s*5,r+1.5,r-5,1.5,'z',48)
    for(let j=0;j<6;j++){
      const a=j*PI/3,u=x+.69*r*Math.cos(a),v=.69*r*Math.sin(a)
      disc(parent,steel,u,v,6,1.55,1.8,'z',8)
    }
  }
  // Exact external tangents and both wrap arcs in one closed belt.
  const a=PI/2
  function loop(path,d){
    path.absarc(0,0,r+d,-a,a,false)
    path.absarc(-span,0,r+d,a,2*PI-a,false)
    path.closePath()
    return path
  }
  const shape=loop(new T.Shape(),2.4)
  shape.holes.push(loop(new T.Path(),0))
  geo(base,rubber,new T.ExtrudeGeometry(shape,{depth:8,bevelEnabled:false,curveSegments:24}),0,0,-4)
}

function neck(yaw,head,m){
  const frame=group(yaw,'PitchSupport',0,m.arm,0)
  const lower=group(yaw,'FeedBase'),curve=group(frame,'FeedSpine'),out=group(head,'FeedUpper')
  disc(lower,black,0,0,0,17,22,'y',28)
  ring(lower,steel,0,8,0,18,4,5,'y',28)
  // The feed channel bends between the cheeks. Pins move about the upper pivot.
  const path=new T.CatmullRomCurve3([[0,-m.arm,0],[-9,-36,0],[-17,-23,0],[-16,-10,0],[-10,-2,0],[0,0,0]].map(a=>new T.Vector3(...a)))
  geo(curve,black,new T.TubeGeometry(path,18,10.8,12))
  for(const s of sides){
    profile(curve,edge,0,0,s*13,[[-13,-47],[12,-47],[14,-33],[14,-14],[11,14],[-4,21],[-25,10],[-32,-12],[-28,-31]],4,
      [[[-24,-21],[-17,-31],[-9,-31],[-17,-12],[-25,-9]]])
    profile(frame,carbon,0,0,s*31,[[-32,-47],[15,-47],[14,-29],[10,8],[6,15],[-16,14],[-26,-12]],5,
      [[[-22,-37],[8,-37],[5,-17],[-12,-13]]],3)
    box(frame,black,-8,-44,s*27,53,8,14,2)
    disc(frame,edge,0,0,s*34,11,6,'z',24)
    disc(frame,steel,0,0,s*37,9,2,'z',20)
    disc(frame,black,0,0,s*38,5,3,'z',12)
    for(let j=0;j<5;j++)disc(frame,silver,9*Math.cos(j*2*PI/5),9*Math.sin(j*2*PI/5),s*37,1.4,2,'z',6)
  }
  for(const id of [0,4,3,19,7,12,5])joint(out,id,steel)
  for(const id of [1,2])joint(out,id,black)
  // The two circular trunnion faces share the pitch axis. Keep the visible
  // support between the cheeks instead of projecting a motor behind the head.
  for(const side of sides){
    const axle=group(head,'',0,0,side*38)
    ring(axle,black,0,0,side*2,11,4,4,'z',24)
    disc(axle,silver,0,0,side*4,8,2,'z',20)
    disc(axle,black,0,0,side*5,4,2,'z',12)
    box(out,edge,10,0,side*19,4,47,5,1)
    for(const k of sides)box(out,steel,10,k*24.4,side*19,6,2,8,1)
  }
}

function launcher(head,m){
  // Keep the shared SM01 exit on the original bore datum.
  const aimZ=-(21.7+1.3+19)
  for(const side of sides){
    const roller=group(head,side<0?'LeftRoller':'RightRoller')
    const z=side*36
    disc(roller,black,40,0,z,26.5,33,'y',30)
    ring(roller,rubber,40,0,z,27.5,4,17,'y',36)
    for(const k of sides){
      disc(roller,edge,40,k*18,z,13,4,'y',24)
      disc(roller,steel,40,k*21,z,6,2,'y',12)
      disc(roller,black,40,k*23.6,z,7,3.2,'y',16)
    }
  }
  const outline=[[-6,-12],[21,-56],[57,-56],[76,-26],[96,-26],[101,-56],[143,-56],[149,-49],[149,-25],[132,-25],[132,23],[76,23],[57,56],[21,56],[-6,12]]
  const windows=[
    [[-1,0],[16,-9],[16,9]],[[21,-9],[46,-9],[21,8]],[[28,10],[49,-5],[44,10]],
    [[49,12],[57,-8],[67,12]],
    [[65,-13],[87,-13],[79,10]],[[89,-9],[104,12],[83,12]],
    [[99,-13],[121,-13],[110,10]],[[107,-47],[139,-47],[139,-32],[107,-32]]
  ]
  for(const s of sides)for(const path of [
    [[5,11],[25,39],[24,13]],[[28,13],[56,13],[40,27]],
    [[30,17],[36,29],[30,29]],[[53,20],[64,34],[56,42]],
    [[20,42],[32,51],[49,42]],[[42,51],[54,43],[54,51]]
  ])windows.push(path.map(([u,z])=>[u,s*z]))
  for(const k of sides){
    const roof=group(head,k>0?'LaunchRoof':'',0,k>0?26.7:-25.1,0)
    roof.rotation.x=PI/2
    profile(roof,carbon,0,0,0,outline,3,windows,1)
    for(const z of [-36,36])for(const dx of [-9,9])disc(roof,steel,40+dx,z,-2*k,1.65,2,'z',10)
  }
  speed17(head,m.reach,0,0)
  // Dark interior at the elbow, behind the through bore.
  disc(head,rubber,8,0,0,9.5,1,'x',32)
  group(head,'Bore',m.reach,0,0)
  const aim=group(head,'AimCamera',159,0,aimZ)
  camera(aim,0,0,0)
  // Clamp to the uncut webs either side of the launch roof window.
  for(const x of [104,142]){
    box(head,edge,x,22.1,aimZ,6,6.2,22,.6)
    box(head,edge,x,-21.3,aimZ,6,4.6,22,.6)
    for(const k of sides)disc(head,steel,x,k>0?29:-27.4,aimZ,2,1.6,'y',10)
  }
  // Feet down on two rails. Forward offset keeps the lens above the sloping lip.
  const seatX=126,seatY=28.2
  transmitter(head,[seatX+vt03Lens[0],seatY+vt03Lens[1],0],false)
  for(const side of sides){
    box(head,edge,143,26.7,side*21,121,3,8,1)
    for(const x of [132,192])disc(head,steel,x,29,side*25,1.8,2,'y',12)
  }
  const sheath=new T.CatmullRomCurve3([[127,44,0],[71,42,9],[44,35,12],[6,33,15],[-9,25,21],[-22,6,22],[-21,-15,19]].map(v=>new T.Vector3(...v)))
  geo(head,rubber,new T.TubeGeometry(sheath,32,2.7,10))
  for(const u of [.05,.54,.95]){
    const a=sheath.getPointAt(u),d=sheath.getTangentAt(u)
    rod(head,black,a.clone().addScaledVector(d,-2).toArray(),a.clone().addScaledVector(d,2).toArray(),3.6,12)
  }
}

// Cosmetic internals visible through the actual openings. Dimensions are
// fitted to the game shell. The upper cassette travels with the pitch cover.
function rearCovers(shell,crown,vents){
  const board=black.clone(),brass=steel.clone(),lead=rubber.clone()
  board.color.setHex(0x20766d);brass.color.setHex(0xe19a46);lead.color.setHex(0xc94329)
  const hatch=group(shell,'YawRearHatch',-77,0,0)
  hatch.rotation.y=-PI/2 // local axes across the back, up, out
  const circle=(x,y,r,n=32)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*PI/n),y+r*Math.sin(i*2*PI/n)])
  const screw=(part,x,y,z)=>{
    disc(part,silver,x,y,z,2.1,1.4,'z',12)
    disc(part,black,x,y,z+.72,.94,.3,'z',6)
  }
  const holes=[circle(0,-9,18)]
  for(const s of sides)holes.push(...vents(24,-23,3,5,8.8).map(loop=>loop.map(([x,y])=>[x*s,y])))
  profile(hatch,carbon,0,0,0,[[-52,-24],[-41,-37],[41,-37],[52,-24],[52,16],[46,20],[-46,20],[-52,16]],2.6,holes,.55)
  for(const s of sides){
    box(hatch,black,s*48,-4,-3,5,43,4)
    for(const [x,y] of [[47,13],[40,-30],[16,-31]])screw(hatch,s*x,y,1.8)
    box(hatch,edge,38*s,-35,-6,8,4,12)
  }
  box(hatch,edge,0,-36,-5,84,3,9)
  box(hatch,black,0,16,-6,33,4,10)
  // Slotted return over the fan bay, relieved for both silver struts.
  const top=group(hatch,'',0,21,-1)
  top.rotation.x=-PI/2
  const openings=vents(-8,8,3,3,8)
  for(const s of sides){
    openings.push([[15,5],[21,5],[21,29],[15,29]].map(([x,y])=>[s*x,y]))
    openings.push(...vents(28,8,3,3,8).map(loop=>loop.map(([x,y])=>[s*x,y])))
    for(const y of [4,30])screw(top,s*47,y,1.6)
  }
  profile(top,carbon,0,0,0,[[-49,-1],[49,-1],[50,28],[45,34],[-45,34],[-50,28]],2,openings,.55)
  // Recessed fan, protective wire rings and a separate fin stack behind it.
  const tray=group(shell,'YawElectronics',-62,-9,0)
  tray.rotation.y=-PI/2
  box(tray,board,0,0,-7,85,34,2)
  for(let j=-4;j<=4;j++)box(tray,black,j*3.7,0,-4,1.6,29,4)
  ring(tray,black,0,0,6,20,2.4,14)
  for(let j=0;j<7;j++){
    const blade=group(tray);blade.rotation.z=j*2*PI/7
    profile(blade,silver,0,0,6,[[3,-2],[10,-5],[16,-5],[17,0],[14,3],[8,1],[4,2]],2,[],1)
  }
  disc(tray,black,0,0,7,6,8)
  disc(tray,brass,0,0,11,3.6,1.4)
  ring(hatch,black,0,-9,1.6,20.2,2.2,1.4)
  for(const r of [8,13.5])ring(hatch,edge,0,-9,1.6,r,1.25,1.1)
  for(const s of sides)rod(hatch,edge,[-14,-9-14*s,1.6],[14,-9+14*s,1.6],.8)
  for(const s of sides){
    box(tray,edge,30*s,2,-4,17,23,4)
    for(let i=-2;i<=2;i++)box(tray,silver,(30+i*3)*s,2,2,1.45,23,8)
    box(tray,brass,29*s,-13,-3,12,5,6,.6)
    // Side cards sit behind the side honeycombs. Keep the cable ends
    // above the yaw bearing and inside the moving turret.
    const card=group(tray, '',s*41,0,-12)
    card.rotation.y=s*PI/2
    box(card,board,0,0,0,24,35,2)
    box(card,black,1,4,2,14,12,2)
    for(let i=-2;i<=2;i++)box(card,steel,i*2.8,4,4,1.3,13,3)
    for(let i=-1;i<=1;i++)disc(card,brass,i*7,-11,3,2.5,4,'z',10)
    for(const [i,mat] of [lead,rubber].entries()){
      const y=-13+3*i
      wire(tray,mat,[[s*30,-13,0],[s*37,y,6],[s*43,y,2],[s*46,y,-10],[s*45,y+5,-20],[s*43,y+9,-23]],1.35)
    }
    box(tray,silver,s*43,-4,-22,4,8,5)
  }
  const cap=group(crown,'PitchRearHatch',-21.5,0,0)
  cap.rotation.y=-PI/2
  const slots=[]
  for(const s of sides)for(const y of [39,46,53]){
    slots.push([[4,y-2.1],[28,y-2.1],[31,y+2.1],[7,y+2.1]].map(([x,y])=>[s*x,y]))
  }
  profile(cap,black,0,0,0,[[-40,36],[-35,31],[35,31],[40,36],[40,56],[34,62],[-34,62],[-40,56]],2.6,slots,1)
  box(cap,edge,0,61,-2,67,3,4)
  for(const s of sides){
    for(const y of [37,55])screw(cap,s*35,y,1.8)
    box(cap,edge,s*35,46,-3,6,24,4)
  }
  const pack=group(crown,'PitchElectronics')
  box(pack,board,27,49,0,88,2,67)
  for(const s of sides){
    box(pack,edge,25,51,s*17,77,2,23)
    for(let j=-2;j<=2;j++)box(pack,steel,25,56,s*17+4*j,76,8,1.6)
    for(const x of [-12,66]){
      box(pack,edge,x,50,s*35,7,8,5)
      disc(pack,brass,x,55,s*32,2,9,'y',10)
    }
    for(let j=0;j<6;j++)box(pack,j%2?black:brass,j*11,44,s*30,7,8,5)
    box(pack,silver,-13,43,s*18,8,10,16,1)
    for(const [i,mat] of [lead,rubber].entries()){
      const z=s*(14+5*i)
      wire(pack,mat,[[-16,43,z],[-18,39,z],[-12,36,z],[-1,39,z],[12,44,z],[24,46,z]],1.5)
    }
  }
  box(pack,black,26,52,0,64,4,8)
  for(let x=0;x<=50;x+=10)box(pack,brass,x,54,0,4,1,5)
}

// Match the competition photo: dark open head, swept rear bracket,
// white front shoulders and side returns. Keep the optical units separate.
function headGuards(yaw,head,m){
  const shell=group(yaw,'YawGuard',0,m.arm,0)
  const crown=group(head,'HeadCover')
  const vents=(x,y,n,rows,pitch)=>{
    const loops=[]
    for(let j=0;j<rows;j++)for(let i=0;i<n-j%2;i++){
      const u=x+pitch*(i+j%2*.5),v=y+pitch*.866*j
      loops.push(Array.from({length:6},(_,k)=>[u+pitch*.45*Math.sin(k*PI/3),v+pitch*.45*Math.cos(k*PI/3)]))
    }
    return loops
  }
  for(const s of sides){
    const z=s*51
    const holes=vents(-66,-29,7,5,10).filter(([p])=>p[0]<-14||p[1]<-17)
    profile(shell,black,0,0,z,[[-77,-24],[-66,-39],[6,-39],[9,23],[-65,23],[-77,17]],3,holes,.6)
    box(shell,edge,-31,-39,s*42,73,4,21,1)
    disc(shell,steel,0,0,s*46,6,10,'z',20)
    ring(shell,edge,0,0,s*53,10,4,3,'z',24)
    disc(shell,silver,0,0,s*54,4,2,'z',12)
    for(const x of [-69,-26])disc(shell,steel,x,16,s*53,2,2,'z',8)
    // Twin rear struts clear the electronics hatch when the lift bottoms.
    profile(shell,silver,0,0,s*18,[[-49,6],[-59,10],[-78,49],[-116,49],[-131,24],[-159,24],
      [-159,28.5],[-134,28.5],[-119,54],[-73,54],[-51,22]],3,[],.6)
    box(shell,edge,-56,15,s*34,12,10,34,2)
    disc(shell,steel,-56,15,s*53,2,2,'z',8)
    // The cheek and roof above the rollers pivot with the camera.
    profile(crown,black,0,0,s*39,[[-23,35],[-13,28],[74,28],[90,39],[86,59],[75,64],[-16,64],[-23,57]],3,
      vents(-12,39,9,3,10),.65)
    for(const x of [-17,80])disc(crown,steel,x,54,s*41,1.8,1.8,'z',10)
    box(crown,edge,47,31,s*38,54,5,7,1)
  }
  box(shell,silver,-146,29.75,0,44,2.5,44,1)
  rearCovers(shell,crown,vents)
  const lid=group(crown,'',0,63.7,0);lid.rotation.x=PI/2
  profile(lid,carbon,0,0,0,[[-18,-40],[78,-40],[88,-30],[88,30],[78,40],[-18,40]],
    2.5,vents(-8,-28,9,7,10),.55)
  for(const s of sides)for(const x of [-11,75])disc(lid,steel,x,s*37,-1.55,2,1,'z',8)
}

function sideTrim(deck){
  // +Z is the driver's right. The LI01 is carried by the left plate frame.
  const bar=lightBar(deck,blue,0,109,-255,PI,0)
  for(const s of sides){
    const trim=group(deck,s>0?'RightFairing':'LeftFairing',0,0,s*251)
    profile(trim,white,0,0,0,[[73,-22],[83,-29],[98,-29],[108,-13],[120,18],[125,62],[119,74],[73,74]],4,
      [[[91,-19],[95,-21],[101,-11],[96,-9]]],3)
    for(const y of [-18,43]){
      box(trim,edge,76,y,-s*12,19,7,22,1)
      disc(trim,steel,83,y,s*2.5,2.5,2,'z',10)
    }
    const wrap=group(trim,'',119,18,0);wrap.rotation.y=s*PI/3
    profile(wrap,white,0,0,0,[[0,0],[13,20],[19,43],[10,44]],4,[],2)
    // Anchor the end caps to the left armour standoffs, outboard of the lidar.
    box(deck,edge,s*62,76,-249,12,30,14,2)
    box(deck,black,s*62,80,-252,18,4,26,1)
    disc(deck,silver,s*62,77,-264,2.3,2,'z',10)
  }
  return bar
}

// The front tray terminates at x = 238 and z = ±156. The recess opens
// towards the lift, with a solid return in front of the barrel.
// Only the visible skin is represented, not an inferred feeding mechanism.
// Same small-ball radius and fluorescent TPU hue as the live projectile renderer.
export const storedBall=new T.MeshStandardMaterial({
  name:'FluorescentTPU',color:0xbaff52,vertexColors:true,emissive:0x8ce92c,emissiveIntensity:.15,roughness:.58
})
function fillMagazine(bin,footprint){
  const load=group(bin,'StoredRounds')
  const radius=8.4,pitch=2*radius,row=pitch*Math.sqrt(3)/2,layer=pitch*Math.sqrt(2/3)
  const ball=new T.IcosahedronGeometry(radius,1)
  // Darken contact patches so individual balls remain legible through the mesh.
  const n=ball.attributes.normal,shade=[]
  for(let i=0;i<n.count;i++){
    const exposure=Math.max(0,n.getY(i),Math.abs(n.getZ(i))*.85,n.getX(i)*.7)
    const t=.08+.63*exposure**3
    shade.push(t,t,t)
  }
  ball.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  // Shallow cross-bin between the two tall cheeks, under the sloped barrel sill.
  // The staggered upper row nests in the gaps in the lower row.
  for(let k=0;k<2;k++){
    for(let j=0;j<11-k;j++){
      geo(load,storedBall,ball,221,46.25+radius+k*row,(j-5+k/2)*pitch)
    }
  }
  // Erode each edge of the clockwise bin outline by the radius and wall thickness.
  const inside=(x,z)=>footprint.every(([u,v],i)=>{
    const [a,b]=footprint[(i+1)%footprint.length],dx=a-u,dz=b-v
    return dz*(x-u)-dx*(z-v)>=(radius+2.2)*Math.hypot(dx,dz)
  })
  for(const s of sides){
    profile(bin,black,0,55,0,footprint.map(([x,z])=>[x,s*z]),2,[],0).rotation.x=PI/2
    for(let k=0;k<4;k++)for(let j=0;j<5;j++){
      const z=78+j*row+(k%2)*row/3
      for(let x=114+((j+k)%2)*radius;x<236;x+=pitch){
        if(inside(x,z))geo(load,storedBall,ball,x,56+radius+k*layer,s*z)
      }
    }
  }
}
function muzzleWell(deck,rearFrame,center,low){
  const well=group(deck,'MuzzleWell'),bin=group(well,'FrontMagazine')
  const floor=group(bin,'SlotFloor'),front=group(bin,'MagazineFrontWall')
  const back=group(rearFrame,'MagazineRear')
  const panel=(parent,points,holes=[])=>profile(parent,carbon,0,0,0,points,2.5,holes,0)
  const holes=(width,height,accept=()=>true)=>{
    const result=[],pitch=12,r=pitch*.46
    for(let j=0,v=10;v<height-8;j++,v+=pitch*.866){
      for(let u=10+j%2*pitch/2;u<width-8;u+=pitch){
        if(accept(u,v))result.push(Array.from({length:6},(_,k)=>[u+r*Math.sin(k*PI/3),v+r*Math.cos(k*PI/3)]))
      }
    }
    return result
  }
  // Staggered lips leave the front sill lower than the two shoulders.
  const top=116.75,lip=122.25
  function sheet(p,x,y,z,u,v,plane){
    const plate=group(p,'',x,y,z)
    if(plane==='top')plate.rotation.x=PI/2
    if(plane==='end')plate.rotation.y=-PI/2
    panel(plate,[[0,0],[u,0],[u,v],[0,v]],holes(u,v))
  }
  // The side walls run continuously from the ends of the silver beams to
  // the chamfered nose. The chamfers clear both front wheel carriers.
  const footprint=[[102,66],[102,154],[196,154],[236,114],[236,113],[159,66]]
  fillMagazine(bin,footprint)
  for(const s of sides){
    const wall=group(bin,s<0?'SlotLeft':'SlotRight')
    // Flare the inner faces ahead of the muzzle to open up the VT03's view.
    const cap=group(wall,'',102,top,s*66)
    cap.rotation.x=PI/2
    const reflect=points=>points.map(([x,z])=>[x,s*z])
    panel(cap,reflect(footprint.map(([x,z])=>[x-102,z-66])),
      holes(134,88,(u,v)=>u+v<170&&v>(u-57)*47/77+9).map(reflect))
    for(let i=0;i<footprint.length;i++){
      const [x,z]=footprint[i],[xx,zz]=footprint[(i+1)%footprint.length]
      const length=Math.hypot(xx-x,zz-z)
      const side=group(wall,'',x,0,s*z)
      side.rotation.y=Math.atan2(s*(z-zz),xx-x)
      const base=[56,56,48,48,47,47][i]
      panel(side,[[0,base],[length,base],[length,116],[0,116]],
        holes(length,116-base).map(loop=>loop.map(([u,v])=>[u,v+base])))
      box(side,black,length/2,base+1,0,length,4,4,1)
      box(side,black,length/2,114,0,length,4,i===1||i===2?2.8:4,1)
      box(side,black,1,(116+base)/2,0,4,116-base,4,1)
    }
    // White folded cap with an exposed mesh strip along the outer rim.
    const fairing=group(wall,'',0,124,0)
    fairing.rotation.x=PI/2
    profile(fairing,white,0,0,0,reflect([[104,68],[104,144],[185,144],[228,111],[158,68]]),3,
      [reflect([[123,79],[123,98],[142,98],[142,79]])],2)
    for(const x of [113,166])for(const z of [89,137]){
      disc(wall,edge,x,121,s*z,2.5,6,'y',10)
      disc(wall,steel,x,126,s*z,1.8,1.5,'y',10)
    }
    const bevel=group(wall,'',196,0,s*155)
    bevel.rotation.y=s*PI/4
    profile(bevel,white,0,0,0,[[0,98],[54,105],[54,125],[0,126]],2.5,[],1)
    for(const x of [6,49])disc(bevel,edge,x,115,s*1.6,1.7,1,'z',8)
    profile(wall,white,0,0,s*154.75,[[102,116],[104,126],[196,126],[193,98],[157,100]],2.5,[],2)
    for(const [x,z] of [[107,71],[107,149],[193,149],[229,112]])disc(wall,steel,x,118,s*z,1.8,1.6,'y',10)
    // Step down to the existing tray inside the wheel relief.
    profile(wall,black,0,0,s*66,[[103,32],[218,32],[218,45],[177,45],[177,47],[103,47]],3)
    const skirt=group(wall,'',160,0,s*152)
    skirt.rotation.y=s*PI/4
    panel(skirt,[[0,36],[108,36],[108,47],[0,56]])
    box(wall,black,147,44,s*151,26,24,3)
    box(wall,black,149,lip,s*152,94,9.5,3,1)
    box(wall,black,215,lip,s*133,Math.hypot(40,40),9.5,3,1).rotation.y=s*PI/4
    box(wall,black,236,lip,s*113.5,4,9.5,1,.4)

    // The side rails pass between the fixed aluminium guides and scanners.
    const flank=group(back,s<0?'MagazineLeft':'MagazineRight')
    // Nested return sleeve bridges the 67.8 mm opening between the bins.
    sheet(bin,24,111,s<0?-150:116,80,34,'top')
    sheet(bin,24,60,s*150,80,50,'side')
    sheet(bin,24,60,s*116,80,50,'side')
    sheet(flank,-136,top,s<0?-154:112,238,42,'top')
    sheet(flank,-136,56,s*154,238,60,'side')
    sheet(flank,-109,58,s*112,211,58,'side')
    box(flank,black,-119,lip,s*154,34,9.5,4,1)
    box(flank,black,0,lip-2,s*154,204,5.5,4,1)
    box(flank,black,-17,57,s*154,238,4,4,1)
    for(const x of [-134,-104,100])box(flank,black,x,86,s*154,4,60,4,1)
    for(const x of [-128,-98,95])disc(flank,steel,x,118,s*117,1.8,1.6,'y',10)
  }
  // Eight-sided rear electronics cassette.
  const tail=group(back,'RearElectronics')
  const red=black.clone(),amber=black.clone(),pcb=black.clone()
  red.color.setHex(0xb42c39);amber.color.setHex(0xe7ad3d);pcb.color.setHex(0x24514e)
  const outline=[[-222,-146],[-174,-192],[-132,-192],[-94,-154],[-94,154],[-132,192],[-174,192],[-222,146]]
  const lid=group(tail,'RearGrille',0,top,0)
  lid.rotation.x=PI/2
  // Recess the centre between the side rails. The two angled shoulders wrap the springs.
  const skin=[...outline.slice(0,4),[-136,-154],[-136,-112],[-86,-112],[-86,112],[-136,112],[-136,154],...outline.slice(4)]
  const vents=holes(136,384,(u,v)=>{
    const x=u-222,z=Math.abs(v-192)
    return !(x>-181&&x<-109&&z<32)&&x<-105&&z<Math.min(178,354+x,46-x)&&
      (z<100||x<-146)&&!(x<-185&&z<42)&&Math.abs(z-110)>6&&Math.abs(x+157)>6
  }).map(loop=>loop.map(([x,z])=>[x-222,z-192]))
  // Pocket between the two electronics packs. Preserve the side heat sinks
  // and the rear service hatch while the UW01 tray descends with the head.
  vents.push([[-177,-27],[-113,-27],[-113,27],[-177,27]])
  profile(lid,carbon,0,0,0,skin,2.5,vents,1)
  box(lid,carbon,-145,0,23,67,57,2)
  for(const s of sides){
    box(lid,carbon,-145,28*s,11.5,66,2,21)
    box(lid,carbon,-145+33*s,0,11.5,2,54,21)
  }
  profile(lid,carbon,0,0,65,outline,3,[],2)
  for(const i of [0,1,2,4,5,6]){
    const [x,z]=outline[i],[a,b]=outline[i+1],w=Math.hypot(a-x,b-z)
    const facet=group(tail,'',x,0,z)
    facet.rotation.y=Math.atan2(z-b,a-x)
    panel(facet,[[0,53],[w,53],[w,116],[0,116]],holes(w,63).map(loop=>loop.map(([u,v])=>[u,v+53])))
    for(const h of [54,115])box(facet,black,w/2,h,0,w,4,4,1)
    for(const u of [3,w-3]){
      box(facet,edge,u,84,0,5,61,4,1)
      for(const h of [60,107])disc(facet,steel,u,h,0,2,6,'z',8)
    }
  }
  box(tail,edge,-221,114.5,0,2.5,4,292,1)
  box(tail,black,-221,53,0,2.5,4,292,1)
  box(tail,carbon,-184,84,0,3,63,290,1)
  for(const s of sides){
    box(tail,edge,-202,84,s*145,38,60,3,1)
    // Stacked electronics, cooling fins and terminal blocks behind the grille.
    const pack=group(tail,'',-151,76,82*s)
    box(pack,black,0,0,0,54,41,105,4)
    box(pack,pcb,0,22,0,52,2,101,1)
    for(let j=-3;j<=3;j++)box(pack,edge,2,28,j*6,36,10,3,1)
    for(const k of sides){
      box(pack,steel,0,24,k*40,40,4,7,1)
      for(const x of [-17,17])disc(pack,black,x,27,k*40,2,2,'y',8)
    }
    box(tail,black,-153,87,157*s,35,44,40,3)
    for(let j=-2;j<=2;j++)box(tail,steel,-153+j*6,90,178*s,3,31,3,1)
    const flank=back.getObjectByName(s<0?'MagazineLeft':'MagazineRight')
    for(const x of [-82,-30,22]){
      box(flank,edge,x,78,132*s,45,32,28,3)
      box(flank,pcb,x,96,132*s,46,3,30,1)
      for(const dx of [-15,-5,5,15])box(flank,black,x+dx,104,134*s,5,13,21,1)
    }
    for(const [j,mat] of [red,rubber].entries()){
      wire(flank,mat,[[-121,92,s*(142-j*5)],[-83,101,s*(143-j*5)],[-45,94,s*(149-j*5)],[16,85,s*(149-j*5)],[38,78,s*(140-j*5)]],2.2)
      wire(tail,mat,[[-194,119,s*(56+j*7)],[-187,124,s*(86+j*7)],[-160,123,s*(130+j*7)],[-140,123,s*(155+j*7)],[-123,119,s*(164+j*7)]],2.15)
    }
    for(const [x,z] of [[-195,59],[-124,166]]){
      box(tail,black,x,119,s*z,16,4,18,1)
      box(tail,amber,x,123,s*z,10,5,13,1)
    }
    for(const [x,z] of [[-212,133],[-175,178],[-145,181],[-100,102],[-178,111],[-115,49]])
      disc(tail,steel,x,118,s*z,2.2,1.4,'y',10)
    box(tail,black,-155,119,s*144,7,2,28,1)
    box(tail,edge,-156,123,s*144,5,3,22,1)
  }
  // Raised removable service hatch and its four captive screws.
  box(tail,black,-201,120,0,37,4,76,2)
  box(tail,edge,-201,123,0,33,3,72,2)
  for(const x of [-213,-189])for(const z of [-31,31])disc(tail,steel,x,125,z,1.8,1.6,'y',8)
  for(let i=-3;i<=3;i++)box(tail,black,-201,125,i*7,19,1,2.8,.4)
  sheet(back,-109,58,-112,224,58,'end')
  // Two returns flank the rear bracket of the lowered head.
  for(const s of sides)box(center,carbon,-96,111,s*45,28,2,36,1)
  // Small fixed returns close the tapered gaps beside the moving cover.
  for(const side of sides){
    profile(bin,carbon,0,89,0,[[160,65],[201,65],[201,91]].map(([x,z])=>[x,z*side]),3,[],.6).rotation.x=PI/2
    for(const x of [181,195])disc(bin,steel,x,91,side*70,1.6,1,'y',8)
  }
  // Midway between the stowed SM01 top and the bottom of the VT03.
  const bridgeTop=low+(25.2+28.2)/2-106
  const cover=group(front,'',202,bridgeTop-1.25,0)
  cover.rotation.set(PI/2,0,-Math.atan(6/34),'ZXY')
  panel(cover,[[0,-86],[34,-113],[34,113],[0,86]],
    holes(34,194,(u,v)=>Math.abs(v-97)<67+u*21/34).map(path=>path.map(([u,v])=>[u,v-97])))
  sheet(front,236,41,-113,226,bridgeTop-47,'end')
  box(front,black,203,(bridgeTop+41)/2,0,3,bridgeTop-41,152,1)
  box(front,black,236,48,0,4,4,216,1)
  box(front,black,236,bridgeTop-8,0,4,4,226,1)
  const nose=group(floor,'',195,45,-114)
  nose.rotation.x=PI/2
  panel(nose,[[0,0],[41,0],[41,228],[0,228]],holes(41,228))
  box(floor,black,236,44.5,0,4,3,228,1)
  box(floor,black,197,43,0,4,4,228,1)
  for(const s of sides)disc(floor,steel,230,46.5,s*54,1.8,1.6,'y',10)
  // Sliding underlap between the front sill and the stationary floor.
  box(bin,black,190,31,0,14,2,122,.5)
  const step=group(floor,'',196,0,0)
  step.rotation.y=PI/2
  panel(step,[[-61,32],[61,32],[61,45],[-61,45]])
}

// The V2 side view puts the screws on opposite ends of the fixed bridge.
// Separate the rotating spindles from the bearing seats and the travelling nuts.
function liftScrews(deck,platform){
  const brass=steel.clone();brass.color.setHex(0xd9a453)
  const turns=62,pitch=132/56
  for(const s of sides){
    const shaft=group(deck,s>0?'LiftScrew':'RearLiftScrew',s*72,0,-s*91)
    const points=Array.from({length:turns*8+1},(_,i)=>
      new T.Vector3(3.5*Math.cos(i*PI/4),-29+i*pitch/8,3.5*Math.sin(i*PI/4)))
    disc(shaft,brass,0,45,0,3.3,158,'y',16)
    geo(shaft,brass,new T.TubeGeometry(new T.CatmullRomCurve3(points),points.length-1,.7,5))
    for(const y of [-32,122]){
      disc(deck,edge,shaft.position.x,y,shaft.position.z,8.5,8,'y',16)
      ring(deck,brass,shaft.position.x,y+4,shaft.position.z,7,3,2,'y',16)
    }
    const nut=group(platform,s>0?'LiftNut':'RearLiftNut',s*72,-44,-s*91)
    nut.rotation.y=s>0?0:PI
    ring(nut,brass,0,0,0,7,2.6,13,'y',24)
    ring(nut,brass,0,-3,0,8.5,1.8,3,'y',24)
    const arm=group(nut);arm.rotation.x=PI/2
    profile(arm,edge,0,0,0,[[-24,22],[-7,22],[-7,5],[-3,4],[4,5],[3,24],[-2,29],[-24,29]],6)
    box(nut,edge,-21,5,25,8,12,7,1)
    disc(nut,steel,-21,11,25,2,2,'y',8)
  }
}

// The laser windows remain fixed above the side armour.
function sideScanners(deck){
  const lens=black.clone();lens.color.setHex(0x101e30)
  const rim=steel.clone();rim.color.setHex(0x64849a)
  for(const s of sides){
    const seat=group(deck,s>0?'RightMID360':'LeftMID360',0,45,s*199)
    if(s<0)seat.rotation.y=PI
    const angle=18*PI/180
    for(const z of [-8,19])box(seat,edge,0,1.5,z,82,3,12,1)
    for(const k of sides){
      const cheek=group(seat,'',k*29,0,0)
      cheek.rotation.y=-PI/2
      const top=z=>23-3/Math.cos(angle)-z*Math.tan(angle)
      profile(cheek,carbon,0,0,0,[[-14,3],[-2,3],[-2,14],[9,14],[9,3],[21,3],[21,top(21)],[-14,top(-14)]],4)
      for(const z of [-8,19])disc(seat,silver,k*36,4,z,2.1,2,'y',8)
    }
    const body=group(seat,'',0,23,0)
    body.rotation.x=angle
    box(body,carbon,0,-1.5,0,75,3,46,1)
    box(body,black,0,8,0,65,16,65,5)
    for(const k of sides){
      for(let i=-2;i<=2;i++)box(body,edge,k*32,8,i*7,1,11,3,1)
      for(const z of [-26,26])disc(body,steel,k*26,16,z,2,2,'y',8)
    }
    disc(body,edge,0,18,0,32,6,'y',40)
    ring(body,rim,0,22,0,31.5,5,3,'y',40)
    disc(body,black,0,24,0,29,4,'y',40)
    geo(body,lens,new T.LatheGeometry([[0,25],[28,25],[28,32],[27,39],[24,46],[19,52],[13,56],[6,59],[0,60]].map(p=>new T.Vector2(...p)),40))
    ring(body,edge,0,27,0,28.5,1.5,1,'y',40)
    disc(body,steel,-32,8,0,5,7,'x',12)
    const path=new T.CatmullRomCurve3([[-35,30,2],[-44,29,1],[-50,19,0],[-50,9,-7],[-49,3,-9]].map(p=>new T.Vector3(...p)))
    geo(seat,rubber,new T.TubeGeometry(path,16,3,8))
    box(seat,black,-49,3,-9,11,6,10,2)
  }
}

// Solve the two endpoint triangles using the chord between the reference
// positions. The lift is on the rear carriage. Relative travel at the
// front pin equals the full change of wheelbase, not the half travel.
function wheelbaseLink(deck,platform,front,stroke){
  const length=170,travel=467.8-400
  const h=Math.sqrt(length**2/(travel**2+stroke**2)-.25)
  const run=stroke*h-travel/2,rise=travel*h+stroke/2
  const x=29,y=-37.65,z=91.5
  const gold=steel.clone();gold.color.setHex(0xc69145)
  const link=group(platform,'WheelbaseLink',x,y,z)
  const pin=group(front,'FrontLinkPin',x+run,platform.position.y+y-rise,z)
  const hole=(x,r)=>Array.from({length:16},(_,i)=>[x+r*Math.cos(i*PI/8),r*Math.sin(i*PI/8)])
  const windows=[hole(0,3.1),hole(length,3.1)]
  for(let i=0;i<5;i++){
    const a=12+i*30
    windows.push([[a,-2.5],[a+25,-2.5],[a+25,2.5],[a,2.5]])
  }
  profile(link,edge,0,0,0,[[-6,-4],[-3,-6],[5,-6],[12,-5],[158,-5],[165,-6],[173,-6],[176,-4],
    [176,4],[173,6],[165,6],[158,5],[12,5],[5,6],[-3,6],[-6,4]],3.5,windows,1)
  for(const u of [0,length]){
    ring(link,gold,u,0,0,5.7,2.7,4.4,'z',16)
    ring(link,silver,u,0,2.9,4.3,1.3,1.2,'z',12)
  }
  box(platform,edge,x,y+3,77,10,14,21,1)
  disc(platform,steel,x,y,85,2.65,18,'z',16)
  box(pin,edge,0,-1,9,15,14,9,1)
  disc(pin,steel,0,0,5,2.65,14,'z',16)
  return descent=>{
    const dy=rise-descent
    const dx=Math.sqrt(length**2-dy**2)
    link.rotation.z=-Math.atan2(dy,dx)
    front.position.x=dx-run
    deck.position.x=-front.position.x/2
  }
}

// Two overlapping rigid grille leaves retract behind the fixed well floor.
function serviceCover(deck,platform,low){
  const slide=group(deck,'LowerGrille',65,72,0)
  const polymer=black.clone()
  polymer.color.setHex(0x373843)
  for(const leaf of [group(platform,'UpperGrille',61,-25,0),slide]){
    const screen=group(leaf,'')
    screen.rotation.y=PI/2
    const holes=[]
    for(let j=0;j<8;j++)for(let i=-7;i<=7-j%2;i++){
      const x=(i+.5*(j%2))*7.4,y=-10-j*6.41
      holes.push(Array.from({length:6},(_,k)=>[x+3.2*Math.sin(k*PI/3),y+3.2*Math.cos(k*PI/3)]))
    }
    profile(screen,polymer,0,0,0,[[-58,-68],[58,-68],[58,0],[-58,0]],2,holes,0)
    for(const y of [-2,-66])box(leaf,edge,0,y,0,3,4,116,.5)
    for(const side of sides)box(leaf,black,0,-34,side*59,3,68,3,.5)
  }
  const cover=group(deck,'FrontServiceCover',0,21,0)
  box(cover,black,69,-15,0,3,30,120,1)
  box(cover,carbon,198,6,0,42,3,124,1)
  box(cover,edge,179,3,0,4,6,124,.5)
  // Rubber stop just below the folded SM01, clear of the board and leads.
  const stop=low-17.2-127-.1
  box(cover,edge,179.5,(stop+2.3)/2,0,5,stop-12.7,26,.5)
  box(cover,rubber,179.5,stop-2.6,0,5,5.2,24,.5)
  for(const s of sides){
    box(cover,black,132,10,s*62,102,20,2,.5)
    box(cover,edge,65,-7,s*61.25,6,54,1,.5)
  }
  const top=group(cover,'');top.rotation.x=PI/2
  profile(top,carbon,0,0,0,[[68,-60],[80,-60],[81,-62],[177,-62],[177,62],[81,62],[80,60],[68,60]],3,[],1)
  const red=black.clone(),yellow=black.clone(),board=black.clone()
  red.color.setHex(0xb83241);yellow.color.setHex(0xe2a633);board.color.setHex(0x21504c)
  // Low-profile distribution board under a slotted heat spreader.
  box(cover,black,136,2.6,0,68,2,64,2)
  box(cover,board,136,4,0,64,1.4,59,.6)
  box(cover,edge,136,5,0,46,2,42,1)
  for(let i=-4;i<=4;i++)box(cover,black,136+4.6*i,7,0,2.4,3,37,.6)
  for(const s of sides){
    box(cover,edge,122,-4,s*55,106,6,6,1)
    for(const x of [75,99,167]){
      ring(cover,black,x,2,s*57,3,1.4,1,'y',16)
      disc(cover,steel,x,2.7,s*57,1.6,1,'y',6)
    }
    for(const x of [108,164])disc(cover,silver,x,5,s*25,1.6,1,'y',8)
    box(cover,black,91,4,s*40,18,5,16,1)
    box(cover,yellow,98,6,s*40,9,5,12,1)
    for(const [i,mat] of [red,rubber].entries()){
      const z=36+6*i
      wire(cover,mat,[[101,6,s*z],[115,5,s*(z+4)],[147,5,s*(z+4)],[170,5,s*z],[174,5,s*20],[165,5,s*(13+5*i)]],2)
    }
    box(cover,black,163,5,s*15,10,5,14,1)
    for(const x of [122,152])box(cover,edge,x,7,s*43,4,2,16,.5)
    for(let j=0;j<4;j++)box(cover,steel,117+j*7,5.5,s*26,4,1.8,3,.4)
  }
  return slide
}
export function bitLift(deck,m,poses,frames){
  const bar=sideTrim(deck)
  sideScanners(deck)
  muzzleWell(frames[1],frames[0],deck,m.low)
  // Four tee runners slide between the lips of the fixed C guides.
  // The transverse plate, yaw bearing, goose neck and camera move together.
  const platform=group(deck,'LiftTable',0,m.hinge-m.deck,0)
  liftScrews(deck,platform)
  const slide=serviceCover(deck,platform,m.low)
  const stroke=m.hinge+m.arm-m.low
  const extend=wheelbaseLink(deck,platform,frames[1],stroke)
  const yaw=group(platform,'Turret')
  const head=group(yaw,'GunPitch',0,m.arm,0)
  for(const s of sides){
    const bridge=group(platform,'Bridge'+(s>0?'R':'L'),0,-32,s*66)
    truss(bridge,steel,0,0,0,108,16,6,3)
    for(const k of sides){
      const runner=group(bridge,k>0?'FrontRunner'+bridge.name:'RearRunner'+bridge.name,k*48,0,0)
      box(runner,black,0,-.5,-s*2,21,27,12,2)
      box(runner,steel,0,-24.5,s*4,9,75,8,1)
      box(runner,edge,0,-24.5,s*10,14,75,4,1)
      for(const y of [-11,9])disc(runner,silver,0,y,s*4,2,1.5,'z',8)
    }
    truss(platform,carbon,0,-26,s*52,103,21,4)
    for(const k of sides){
      box(platform,edge,k*36,-30,s*60,11,11,15,1)
      const gusset=group(platform,'',k*19,-30,s*55)
      gusset.rotation.y=s*PI/2
      profile(gusset,edge,0,0,0,[[0,0],[19,0],[19,-4],[5,-14],[0,-14]],5,[],1)
      disc(platform,steel,k*19,-24,s*49,2.4,2,'y',8)
    }
  }
  const pan=group(platform,'LiftPan',0,-27,0);pan.rotation.x=PI/2
  // Full motor bed. Only the bearing bores and mounting holes pass through.
  const web=[[-76,-46],[-68,-54],[43,-54],[51,-46],[51,46],[43,54],[-68,54],[-76,46]]
  const circle=(x,z,r)=>Array.from({length:32},(_,i)=>[x+r*Math.cos(i*PI/16),z+r*Math.sin(i*PI/16)])
  profile(pan,carbon,0,0,0,web,5,[circle(-46,0,9),circle(0,0,12)],2)
  const lid=group(platform,'MotorDeck',0,-23,0)
  lid.rotation.x=PI/2
  const perimeter=[[-79,-54],[-73,-60],[-61,-60],[-59,-57],[51,-57],[58,-50],[58,50],[51,57],[-59,57],[-61,60],[-73,60],[-79,54]]
  profile(lid,carbon,0,0,0,perimeter,2.5,[circle(-46,0,12),circle(0,0,25)],1)
  ring(lid,edge,-46,0,-2,22.5,13,1.6,'z',48)
  ring(lid,steel,-46,0,-3,22,20,1,'z',48)
  for(let j=0;j<8;j++){
    const a=j*PI/4
    disc(lid,steel,-46+18*Math.cos(a),18*Math.sin(a),-3,1.6,1.3,'z',8)
  }
  for(const k of sides){
    box(lid,edge,-10,43*k,-2,108,6,1.5,1)
    for(const x of [-60,-35,-10,15,40]){
      ring(lid,black,x,k*43,-3,2.6,1.2,.8,'z',12)
      disc(lid,steel,x,k*43,-3.6,1.5,1,'z',6)
    }
    for(const x of [-73,51])for(const z of [18,45])
      disc(lid,steel,x,k*z,-1.8,1.7,1,'z',8)
    // Inboard covers stop short of the belt, traveller and four linear guides.
    box(deck,carbon,0,135.5,k*74,152,3,18,1)
    for(const x of [-70,-47,0,47,70])disc(deck,steel,x,137.5,k*74,1.6,1,'y',8)
  }
  const mount=group(platform,'Yaw4310',0,-10,0)
  const driven=group(yaw,'YawPulley',0,-10,0)
  mount.rotation.x=driven.rotation.x=-PI/2
  drive(mount,driven,46,19,-20)
  ring(platform,steel,-46,-24,0,14,5,3,'y',32)
  disc(platform,edge,0,-22,0,23,4,'y',40)
  disc(yaw,black,0,-9,0,6,22,'y',40)
  ring(yaw,edge,0,-18,0,23,17,4,'y',32)
  ring(yaw,steel,0,-3,0,16,10,2.5,'y',32)
  disc(yaw,black,0,-1,0,36,2,'y',40)
  ring(yaw,steel,0,1,0,36.5,4,3,'y',40)
  for(let i=0;i<12;i++)disc(yaw,steel,32*Math.sin(i*PI/6),2,32*Math.cos(i*PI/6),2,2,'y',8)
  neck(yaw,head,m)
  launcher(head,m)
  headGuards(yaw,head,m)
  poses.push(t=>{
    const v=Math.min(1,Math.max(0,(t-.13)/.87))
    const descend=v*v*(3-2*v)
    slide.position.y=72-stroke*descend*.5
    platform.position.y=m.hinge-m.deck-stroke*descend
    extend(stroke*descend)
  })
  return {bar,yaw,head}
}
