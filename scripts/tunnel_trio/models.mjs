import * as T from 'three'
import {PI,turn,sides,sin,cos,atan2,hypot,black,carbon,edge,silver,steel,white,rubber,cream,orange,yellow,glass,copper,blue,red,green,ice,
group,geo,box,disc,ring,rod,wire,oct,plate,panel,bolt,hub,armor,lightBar,camera,barrel,speed17,wheel,shield,rig,batch} from './parts.mjs'
import fit from './fit.json' with {type:'json'}
import {populateVT03} from './vt03.mjs'
import {vt03Lens} from '../ground_parts.mjs'
import {tdtEye,bindTdtLoom} from '../../frontend/src/tdt.ts'

export const data=[
 {key:'ecust',school:'华东理工大学',name:'低姿越隧串联腿',type:'步兵',short:'华东理工',feature:'撑腿起跳',axis:'串联腿收拢',detail:'双轮差速 · 串联腿联动侧装甲，车首和车尾有辅助滚轮',ref:[0,6],duration:1.25},
 {key:'tdt',school:'东北大学 TDT 战队',name:'四轴云台越隧哨兵',type:'哨兵',short:'东北大学',feature:'四轴巡扫',axis:'云台侧翻',detail:'全向底盘 · 背舱保持水平，横滚架带着下俯的云台向侧面收起',ref:[5,7],duration:.4},
 {key:'njust',school:'南京理工大学',name:'主动悬挂变形全向轮',type:'步兵',short:'南京理工',feature:'轮组交叉起伏',axis:'悬挂外展',detail:'全向底盘 · 四角平行臂外展，瞄准组件同步下降',ref:[2,3],duration:.75}
].map((v,i)=>({...v,index:i,speed:fit.speed[i]}))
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
function drive(p,led,style,x,y,z){
 for(const s of sides){
  armor(p,led,style,x*s,y,0,s*PI/2)
  armor(p,led,style,0,y,z*s,s===1?0:PI)
  for(const k of sides){
   box(p,black,(x-40)*s,y+4,k*54,66,20,8)
   box(p,black,k*54,y+4,(z-40)*s,8,20,66)
  }
 }
}
function chain(p,x0,y0,x1,y1,z,r){
 const a=atan2(y1-y0,x1-x0),l=hypot(x1-x0,y1-y0)
 const g=group(p,'',x0,y0,z);g.rotation.z=a
 for(const x of [0,l]){
  ring(g,orange,x,0,0,r+1,7,10)
  ring(g,steel,x,0,0,r-6,4,10)
  disc(g,black,x,0,0,r-10,14)
  for(let i=0;i<10;i++)disc(g,silver,x+(r-8)*cos(i*turn/10),(r-8)*sin(i*turn/10),0,1.8,16,'z',6)
 }
 for(const s of sides){
  box(g,steel,l/2,r*s,0,l,4,6)
  for(let i=0;i<13;i++)disc(g,black,l*i/12,r*s,0,2.1,8,'z',8)
 }
}
// The ECUST rail is along the right flank of the head.
function sideLight(yaw){
 lightBar(yaw,blue,-33,37,117,.10,-.13)
 for(const k of sides){
  box(yaw,black,-33+k*52.5,18,90,14,11,46,2)
  disc(yaw,silver,-33+k*52.5,23,85,3,4,'y',8)
 }
}
// Perforated side cassette with the horizontal flanges and corner screws visible in close-ups.
function cassette(p,x,y,z,w,h,d){
 deck(p,black,x,y,z,w,h-6,d-6,6)
 for(const s of sides){
  const k=z+s*d/2
  panel(p,carbon,x,y,k,w,h,4,5)
  const count=Math.floor((w-12)/13)
  for(let i=0;i<count;i++)box(p,rubber,x+(i-(count-1)/2)*13,y,k+s*2.3,7,h*.63,2,1).rotation.z=-.32
  for(const q of sides){
   for(const j of sides)disc(p,silver,x+q*(w/2-7),y+j*(h/2-6),k+s*2.5,1.8,1.4,'z',6)
   box(p,edge,x+q*(w/2-5),y+h/2,z,7,3,d)
  }
 }
 cover(p,x,y+h/2,z,w-9,d-8)
}
function ecust(root,b){
 const [u,l]=fit.legs
 const r=53,hip=14,hy=10
 deck(b,carbon,0,0,0,406,93,190,24)
 for(const s of sides){
  deck(b,black,0,49*s,0,404,6,211,17)
  armor(b,blue,'4',216*s,-3,0,s*PI/2)
  for(const k of sides){
   const z=103*k
   plate(b,carbon,0,0,z,[[150*s,-23],[181*s,-14],[242*s,-58],[229*s,-71],[165*s,-50]],8,[[186*s,-37,7]])
   disc(b,cream,235*s,-68,z,14,14)
   disc(b,edge,235*s,-68,z,6,17)
   box(b,edge,111*s,0,z,74,78,9,4)
   heatsink(b,111*s,1,z+6*k,64,65,11)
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
  hub(b,hip,hy,105*s,43,30)
  hub(b,92,-7,109*s,39,24)
  chain(b,hip,hy,92,-7,132*s,35)
  for(const k of sides)wire(b,k===1?black:copper,[[-142,49,74*s],[-88,64,86*s],[-53,53,104*s],[-16,26+8*k,105*s]],3)
  const upper=group(b,stem+'Thigh',hip,hy,s*148)
  plate(upper,carbon,0,0,0,oct(u/2+9,18,8),10,[[0,0,10],[-35,0,10],[35,0,10]]).position.x=u/2
  for(const k of sides)rod(upper,edge,[0,k*17,0],[u,k*14,0],3)
  hub(upper,0,0,0,24,13)
  hub(upper,u,0,0,17,29)
  const shin=group(upper,stem+'Shin',u,0,-s*14)
  plate(shin,carbon,0,0,0,[[-6,9],[22,23],[l-20,27],[l+13,9],[l+13,-8],[l-19,-23],[18,-14],[-6,-8]],14)
  for(let j=-1;j<2;j++)rod(shin,edge,[15,j*10,9*s],[l-7,j*15,9*s],3.3)
  for(let j=0;j<4;j++)disc(shin,silver,24+42*j,-7,s*9,2.4,4,'z',6)
  const axle=group(shin,stem+'Axle',l,0,s*23)
  ring(axle,rubber,0,0,0,r,10,23,'z',56)
  ring(axle,steel,0,0,0,44,5,25,'z',48)
  const holes=Array.from({length:12},(_,i)=>[33*cos(i*PI/6),33*sin(i*PI/6),5.2])
  plate(axle,silver,0,0,0,Array.from({length:48},(_,i)=>[41*cos(i*PI/24),41*sin(i*PI/24)]),17,holes)
  hub(axle,0,0,0,24,21)
  const side=group(b,stem+'Plate',0,0,s*189)
  armor(side,blue,'4',0,0,0,s===1?0:PI)
  box(side,black,0,0,-s*14,47,48,19,4)
  // Side-carrier and fastener detail visible in F828 and F1119.
  box(side,black,0,-63,s*12,150,5,36,1)
  for(const q of sides){
   box(side,edge,58*q,-2,-15*s,10,117,17,2).rotation.x=-s*PI/12
   box(side,carbon,54*q,53,-27*s,24,8,26,2)
   for(const xx of [-6,6])disc(side,silver,54*q+xx,58,-26*s,2.1,3,'y',8)
  }
  const tie=group(upper,stem+'Tie',u,0,s*16)
  box(tie,edge,u/2,0,0,u,8,5)
  disc(tie,silver,0,0,0,6,10)
  legs.push({s,upper,shin,axle,side,tie})
 }
 pivot(b,0,59,0,71,14)
 const turret=group(b,'Yaw',0,65)
 deck(turret,black,-12,3,0,226,8,164)
 sideLight(turret)
 // ORIGIN frames 531 and 612. Two vented boxes sit above the short neck on the yaw tray.
 const computer=group(turret,'TailElectronics',-101,0,-4)
 deck(computer,black,-9,6,0,190,5,166,12)
 for(const [cx,x0,x1,depth] of [[40,1,79,160],[-54,-101,-7,153]]){
  const w=x1-x0
  deck(computer,edge,cx,39,0,w-10,55,depth-13,6)
  deck(computer,carbon,cx,70,0,w,4,depth+2,5)
  for(const k of sides){
   const z=k*depth/2
   // Windowed rails with through slots and corner bolts instead of a solid end.
   for(const y of [12,65])box(computer,black,cx,y,z,w,11,5,1.5)
   for(const q of sides){
    box(computer,black,cx+q*(w/2-5),38,z,10,53,5,1)
    for(const y of [12,65])disc(computer,steel,cx+q*(w/2-6),y,z+3*k,1.8,2,'z',8)
   }
   for(let j=-2;j<=2;j++){
    box(computer,black,cx+(w-31)*j/4,38,z,6,46,5,1).rotation.z=-.22
    box(computer,rubber,cx+11*j,39,z-6*k,7,42,2)
   }
   for(let j=-1;j<=1;j++)box(computer,rubber,cx+15*j,72,k*45,9,1.5,49,1)
   for(const q of sides)disc(computer,steel,cx+q*(w/2-8),72,k*63,2,2,'y',7)
  }
 }
 for(const k of sides){
  panel(computer,carbon,-102,39,37*k,69,64,5,4).rotation.y=PI/2
  box(computer,edge,-105,41,37*k,3,23,41,1)
  for(let j=0;j<6;j++)box(computer,rubber,-107,41,37*k-15+j*6,2,18,3)
  wire(computer,black,[[-72,21,68*k],[-35,17,81*k],[2,29,83*k],[32,14,77*k]],2)
 }
 disc(computer,black,-11,74,16,13,7,'y')
 disc(computer,edge,-11,78,16,11,3,'y')
 for(const s of sides){
  box(turret,black,4,21,s*65,50,38,6,4)
  hub(turret,18,32,s*68,22,14)
  box(turret,green,31,24,s*75,5,13,4)
  wire(turret,black,[[-111,33,60*s],[-79,58,71*s],[-29,55,69*s],[12,39,64*s]],3)
 }
 const tilt=group(turret,'Pitch',18,32)
 // Central rectangular tube, paired housings, exposed silver columns on the dark side.
 barrel(tilt,16,-6,0,137)
 panel(tilt,black,-12,3,0,65,48,99)
 deck(tilt,steel,49,12,0,105,4,152,7)
 for(const s of sides){
  const z=s*48
  disc(tilt,black,48,-8,z,24,39,'y')
  disc(tilt,s===1?orange:steel,48,-8,z,27,30,'y')
  ring(tilt,black,48,-23,z,26,4,3,'y')
  deck(tilt,edge,51,-27,z,60,4,52)
  box(tilt,black,60,27,z,86,27,49,3)
  deck(tilt,carbon,58,40,z,89,3,51,4)
  for(const q of sides){
   const xx=51+q*27
   disc(tilt,s===1?edge:silver,xx,-7,z+24*s,s===1?2:3.4,44,'y',10)
   disc(tilt,black,xx,-29,z+24*s,4,4,'y',8)
   disc(tilt,silver,xx,42,z+17*s,2,2,'y',8)
  }
  for(let j=0;j<5;j++)disc(tilt,edge,28+16*j,30,z+25*s,2,2,'z',7)
  box(tilt,s<0?steel:edge,104,27,z,4,26,43,2)
  box(tilt,s<0?steel:black,107,27,z,2,21,33,1)
  for(const q of sides)for(const j of sides)disc(tilt,silver,107,27+j*10,z+q*18,1.7,3,'x',7)
  box(tilt,green,85,-5,24*s,3,17,4)
  wire(tilt,black,[[-22,11,s*44],[-4,40,s*42],[12,41,s*52],[25,33,s*52]],2.6)
 }
 box(tilt,black,82,28,0,55,29,42,4)
 box(tilt,edge,110,28,0,3,23,35,2)
 box(tilt,rubber,112,28,0,2,20,29,1)
 for(const s of sides){
  box(tilt,steel,114,-7,s*21,86,6,1)
  box(tilt,blue,88,-8,s*22,25,4,1)
 }
 disc(tilt,green,155,-6,0,8,1,'x')
 return ({f,a,e,t,wheels})=>{
  // Keep both link lengths fixed. The root rises off the plane only during the flight phase.
  const airTime=2*Math.sqrt(2*.186/fit.gravity),leap=clamp((t-.32)/airTime),flight=4*leap*(1-leap)
  const stride=smooth((t-.13)/.19)-smooth((t-.32-airTime)/.17)
  const crouch=smooth(t/.13)-smooth((t-.13)/.12)+smooth((t-.73)/.15)-smooth((t-.88)/.18)
  const y=193-107*f+173*stride-67*crouch
  b.position.y=y+flight*186
  const dx=18*f,dy=r-y-hy,d=hypot(dx,dy),c=(u*u+d*d-l*l)/(2*d),h=Math.sqrt(u*u-c*c)
  const kx=(dx*c+dy*h)/d,ky=(dy*c-dx*h)/d
  const az=atan2(ky,kx),bz=atan2(dy-ky,dx-kx)
  for(const [i,j] of legs.entries()){
   j.upper.rotation.z=az;j.shin.rotation.z=bz-az;j.axle.rotation.z=wheels[i]-bz
   const swing=az+Math.PI-.12*f
   j.side.position.x=hip+kx+u*cos(swing);j.side.position.y=hy+ky+u*sin(swing)
   j.side.rotation.z=-.09*f
   j.tie.rotation.z=swing-az
  }
  turret.rotation.y=a*(1-f);tilt.rotation.z=e*(1-f)
 }
}

export const tdtWheel={axle:216,track:203,radius:78}
function tdt(root,b){
 b.position.y=78
 // Wheel centre spacings constrained by four independent views (tdt_fit.py).
 // The chassis is a cross with open corners. Its skin does not scale the upper turntable.
 const {axle,track,radius}=tdtWheel
 deck(b,carbon,0,0,0,437,87,397,107)
 deck(b,edge,0,-36,0,451,6,414,112)
 // Independent frame-local mounting heights, provisional fit of F009/434/815/991.
 for(const s of sides){
  armor(b,blue,'rook',277*s,(s>0?105:106)-78,0,s*PI/2)
  armor(b,blue,'rook',0,(s>0?108:123)-78,251*s,s===1?0:PI)
 }
 const tire=cream.clone()
 tire.name='TdtRoller';tire.color.setHex(0x817c73)
 for(const s of sides){
  for(const k of sides){
   box(b,black,226*s,24,50*k,76,17,9,2)
   box(b,edge,54*k,24,204*s,9,17,69,2)
   // Top of hull and recessed armour carriers. The folded muzzle needs the cutout on its side.
   box(b,black,243*s,38,42*k,25,85,10,2)
   box(b,black,42*k,38,226*s,10,85,17,2)
   for(const y of [9,75]){
    rod(b,edge,[157*s,0,45*k],[238*s,y,45*k],4)
    rod(b,edge,[48*k,0,136*s],[48*k,y,219*s],4)
   }
   hub(b,141*s,0,139*k,35,31)
   cover(b,89*k,46,151*s,55,39)
  }
  deck(b,carbon,s*244,83,0,43,5,106,9)
  deck(b,carbon,0,83,s*230,102,5,22,5)
  for(const q of sides){
   disc(b,steel,s*244,86,q*41,2.4,2,'y')
   disc(b,steel,q*41,86,s*230,2.4,2,'y')
  }
 }
 const wheels=[]
 for(const s of sides)for(const k of sides){
  const arm=group(b,'TdtCorner'+wheels.length,s*axle,radius-78,k*track)
  arm.rotation.y=atan2(s,k)
  box(arm,black,0,0,-63,69,49,94,5)
  hub(arm,0,0,-32,34,24)
  const tyre=wheel(arm,'Omni'+wheels.length,radius)
  tyre.traverse(o=>{if(o.material===cream)o.material=tire})
  wheels.push(tyre)
  // Two continuous curved hoops stand out beyond the rollers. Vertical posts tie them to both sides.
  const arc=[]
  for(let j=0;j<=18;j++){
   const a=PI*j/18
   arc.push([119*cos(a),-29+101*sin(a)])
  }
  for(const y of [-18,-4]){
   for(let i=1;i<arc.length;i++){
    const [x,z]=arc[i-1],[u,v]=arc[i]
    rod(arm,carbon,[x,y,z],[u,y,v],5.5)
   }
   for(const q of sides){
    rod(arm,black,[q*119,y,-29],[q*104,y,-117],6)
    rod(arm,black,[q*104,y,-117],[q*77,y,-163],6)
   }
  }
  for(const q of sides){
   for(const [x,z] of [[56,60],[103,21],[117,-29],[107,-88]]){
    disc(arm,edge,q*x,-11,z,4,17,'y')
    disc(arm,silver,q*x,2,z,2.5,2,'y',8)
   }
   box(arm,black,100*q,-11,-87,11,27,84,3)
   disc(arm,steel,q*95,6,-86,5,48,'y')
   for(let j=0;j<7;j++)ring(arm,edge,q*95,-9+5*j,-86,12,3,2,'y')
   rod(arm,carbon,[q*95,-13,-86],[q*32,-15,-137],5)
  }
 }
 pivot(b,0,48,0,104,15)
 const big=group(b,'MainYaw',0,56)
 const anodized=new T.MeshStandardMaterial({name:'TdtAnodized',color:0x343844,metalness:.63,roughness:.39})
 const satin=new T.MeshStandardMaterial({name:'TdtSatin',color:0x737987,metalness:.72,roughness:.32})
 ring(big,anodized,0,-1,0,110,6,7,'y',64)
 ring(big,satin,0,-2,0,110.5,2,1,'y',64)
 for(let i=0;i<16;i++){
  const a=i*turn/16
  disc(big,steel,107*cos(a),2.6,107*sin(a),1.8,1,'y',6)
 }
 // The overhanging rear shell stays on the large yaw bearing throughout roll.
 // A separate collar carries the small yaw axis at the front of the shaft.
 plate(big,black,0,1,0,[[-170,-93],[-150,-112],[149,-112],[170,-91],[170,59],[132,59],[123,68],[123,115],[113,125],[70,125],[57,112],[-150,112],[-170,93]],9).rotation.x=-PI/2
 // The rear load bay and electronics share a chamfered shell, independently of the roll cradle.
 const back=group(big,'RearBay')
 // Main shell. The long bearing is carried by the centre of the yaw platform.
 // Cross sections are in X,Z; the lower storey straddles the bearing tunnel.
 const skin=group(back,'Hull')
 const roof=group(skin,'Roof')
 const outline=[[-225,-166],[-187,-208],[53,-208],[71,-190],[71,190],[53,208],[-187,208],[-225,166]]
 const layer=(g,m,y,t,points)=>plate(g,m,0,y,0,points.map(([x,z])=>[x,-z]),t).rotation.x=-PI/2
 layer(roof,anodized,103,6,outline)
 // F434 / F885: smooth chamfered lid, captive screws and the two edge
 // seams. The diagonal vents belong to the side walls, below the rim.
 for(const k of sides){
  deck(roof,edge,-65,106.25,k*198,226,.5,2,.4)
  for(const u of [-158,27]){
   deck(roof,black,u,106.5,k*184,29,1,8,3)
   deck(roof,satin,u,107,k*184,21,1,2,.5)
  }
  for(const [u,w] of [[-204,151],[-176,194],[-50,194],[43,194],[59,158],[59,68]]){
   disc(roof,black,u,106.4,w*k,4,1,'y',12)
   disc(roof,satin,u,107,w*k,2.7,1,'y',12)
   disc(roof,rubber,u,107.6,w*k,1.4,.45,'y',6)
  }
 }
 layer(skin,carbon,94,12,outline)
 // Open the left front corner under the roof for the transverse roll motor.
 layer(skin,black,74,29,[[-225,-166],[-187,-208],[53,-208],[71,-190],[71,-128],[18,-126],[18,-50],[-113,-50],[-113,50],[71,50],[71,190],[53,208],[-187,208],[-225,166]])
 const belly=group(back,'ElectricalBay')
 deck(belly,black,-145,35,0,62,53,214,24)
 deck(belly,edge,-145,10,0,61,5,215,24)
 // F434 / F815: the light grey enclosure directly below the middle of
 // the rear lamp, with a recessed face and a dark return on each side.
 deck(belly,black,-189,32,0,26,40,69,4)
 deck(belly,steel,-194,36,0,34,36,64,4)
 panel(belly,silver,-211,33,0,54,20,1,2).rotation.y=-PI/2
 for(const k of sides){
  panel(belly,black,-194,35,32*k,17,10,2,3)
  wire(belly,rubber,[[-194,35,32*k],[-194,35,46*k],[-188,42,59*k],[-176,44,65*k]],2.3)
 }
 for(const k of sides){
  const relief=k<0?92:40
  deck(belly,carbon,-20-relief/2,40,89*k,254-relief,43,73,15)
  deck(belly,black,-20-relief/2,22,89*k,254-relief,6,75,14)
  deck(belly,edge,-19-relief/2,58,89*k,259-relief,5,74,16)
  const face=group(skin,'',-66,81,k*210)
  const profile=new T.Shape(oct(118.5,19,4).map(p=>new T.Vector2(...p)))
  for(let j=0;j<14;j++){
   const cx=(j-6.5)*15
   profile.holes.push(new T.Path(oct(4.2,15,2.5).map(([x,y])=>new T.Vector2(cx+x*cos(.62)+y*sin(.62),y*cos(.62)-x*sin(.62)))))
  }
  geo(face,anodized,new T.ExtrudeGeometry(profile,{depth:4,bevelEnabled:false}).translate(0,0,-2))
  for(const q of sides){
   box(face,edge,0,q*18,k*2,229,1,1)
   for(const r of sides)disc(face,silver,q*112,r*13,k*2.6,2.1,1.4,'z',8)
  }
  // The side visible in F282/F992 has a rectangular socket and a loop
  // leaving the front of the cover, next to the radar.
  if(k>0){
   box(face,black,71,2,9,54,29,14)
   panel(face,edge,71,2,16,48,24,2,2)
   panel(face,satin,86,2,17.5,14,15,1,1)
   box(face,rubber,86,2,18.3,11,12,1)
   for(let j=0;j<4;j++)box(face,steel,83+j*2,-2,19,1,2,.5)
   wire(face,rubber,[[97,4,9],[108,6,9],[118,15,6],[132,15,-4],[144,4,-19],[148,-6,-27],[140,-9,-29]],2.6)
   disc(face,edge,139,-9,-29,5,5,'x',12)
  }
  heatsink(belly,-107,43,k*124,94,26,12)
  box(skin,black,-221,80,k*52.5,24,37,18,3)
  for(const a of [-189,-144,-86,-41,18,58])disc(skin,silver,a,107,k*104,2,2,'y',8)
  const board=group(belly,'',-32,41,k*132)
  panel(board,anodized,0,0,0,121,43,9,5)
  for(const dx of [-54,54])for(const dy of [-15,15])bolt(board,dx,dy,k*6,2)
  ring(board,satin,22,0,k*12,11,.9,1,'z',24)
  disc(board,steel,22,0,k*12,4,2,'z',16)
  for(const a of [0,PI/2])box(board,black,22,0,k*13,33,1.5,1).rotation.z=a+.45
  for(const y of [-17,17])box(board,edge,0,y,5*k,116,3,3)
  disc(board,rubber,22,0,k*6,17,6,'z')
  ring(board,steel,22,0,k*10,16,1.6,2,'z')
  for(let j=0;j<8;j++){
   const a=j*PI/4
   box(board,edge,22+9*cos(a),9*sin(a),k*10,12,3,2).rotation.z=a+.24
  }
  for(const a of [-45,-31,-17]){
   box(board,edge,a,0,k*7,10,26,4)
   for(let q=-2;q<=2;q++)box(board,silver,a,5*q,k*10,6,1,1)
  }
  wire(board,black,[[-45,9,11*k],[-42,17,16*k],[-20,22,13*k],[6,18,11*k]],2.1)
  // F254/F885: fan guard, upright plug block and a stack of short
  // service loops below the electrical enclosure. Remain on MainYaw.
  ring(board,edge,22,0,14*k,18,1.25,1.2,'z',24)
  for(const dx of [-12,12])for(const dy of [-12,12])disc(board,silver,22+dx,dy,14*k,1.35,2,'z',6)
  box(board,black,48,0,9*k,13,31,10)
  box(board,white,48,3,14.5*k,9,20,1)
  for(let j=-2;j<=2;j++)box(board,edge,47,3+3*j,15.2*k,6,1,.5)
  for(let j=0;j<3;j++){
   const z=k*(11+5*j)
   wire(board,j===1?black:rubber,[[48,-14,10*k],[48,-21,z],[34,-27,z],[-8,-28,z],[-32,-23,z],[-31,-12,9*k]],1.8)
  }
  box(board,edge,3,-27,16*k,5,7,16)
  box(board,black,-31,-12,11*k,12,8,6)
  // F815: diagonal stays visible below the lamp, and the cable return
  // just inboard of the corner rollers.
  const brace=group(belly,'',-147,35,k*108)
  plate(brace,carbon,0,0,0,[[-38,26],[-14,26],[41,-17],[41,-28],[20,-28],[-38,20]],5)
  for(const u of [-28,25])disc(brace,silver,u,u<0?20:-20,3*k,2.5,2,'z',8)
  wire(belly,black,[[-193,61,116*k],[-171,54,116*k],[-150,27,120*k],[-119,15,134*k],[-97,24,130*k]],3.2)
 }
 // The camera shelf belongs to the large yaw stage, above the left armour.
 const pan=group(big,'TdtSightYaw',tdtEye.x*1000,tdtEye.y*1000-b.position.y-big.position.y,tdtEye.z*1000)
 const tilt=group(pan,'TdtSightPitch')
 const cameraBody=group(tilt,'VT03',...vt03Lens.map(v=>-v))
 populateVT03(cameraBody)
 deck(cameraBody,anodized,39,-1.5,2,82,3,67,5)
 for(const u of [14.5,63.3]){
  for(const s of sides){
   disc(cameraBody,satin,u,2.4,s*26,2.3,1.3,'y',12)
   disc(cameraBody,black,u,3.1,s*26,1.2,.4,'y',6)
  }
  box(cameraBody,edge,u,-2,29,10,4,23)
  box(cameraBody,anodized,u,7,37,10,20,5)
  disc(cameraBody,silver,u,12,34,2.4,2,'z',8)
 }
 wire(cameraBody,rubber,[[1,13,0],[-10,13,0],[-15,10,13],[-17,14,36]],2.3)
 disc(skin,white,-65,106.5,0,44,1,'y',40)
 ring(skin,edge,-65,107.5,0,37,4,1,'y')
 for(let j=-1;j<=1;j++)box(skin,edge,-65+j*11,108,0,6,1.5,31).rotation.y=-.36
 box(skin,white,-65,107,55,75,1.5,8)
 lightBar(back,blue,-240,82,0,-PI/2,-.15)
 // Put the central fastener on the inner side of LI01. The previous mount occluded the lens.
 box(back,black,-217,84,0,12,41,65,5).rotation.z=-.15
 for(const k of sides){
  box(back,edge,-218,62,32*k,23,6,9,2)
  box(back,edge,-227,60,32*k,42,5,7,1)
 }
 // F009/F282/F992: the dome stays beside the front lip of the rear bay,
 // on the main yaw plate. Its 76 mm tray clears the X=71 lip by 1 mm.
 // Hold the folded height and fit Z to the two projected glass centres.
 const x=-40
 const dome=group(big,'Dome',110,73,129)
 deck(dome,black,0,-15,0,76,7,76,12)
 for(const k of sides){
  box(dome,edge,k*30,-9,0,6,15,49,2)
  for(const q of sides)disc(dome,silver,k*30,-11,q*24,2.5,4,'y',8)
 }
 disc(dome,black,0,-7,0,28,15,'y')
 disc(dome,steel,0,0,0,26,6,'y')
 geo(dome,glass,new T.SphereGeometry(24,24,15,0,turn,0,PI/2),0,3,0)
 // F009, F979 and F991. The first arch sits on the existing side rails.
 // The second bridges the first at the crown. Section and feet are visual fits.
 const guard=group(dome,'DomeGuard')
 const hoop=(name,span,crown,angle)=>{
  const arch=group(guard,name)
  arch.rotation.y=angle
  const path=(radius,top)=>{
   const half=Array.from({length:25},(_,j)=>{
    const a=PI*j/48
    return [4.5+(radius-4.5)*sin(a),3+(top-3)*cos(a)]
   })
   half.push([radius,-1.5])
   return [...half.map(([x,y])=>[-x,y]).reverse(),...half]
  }
  const inner=path(span-1.75,crown-3.5)
  const outer=path(span+1.75,crown)
  plate(arch,black,0,0,0,[...outer,...inner.reverse()],7)
 }
 hoop('DomeGuardX',30,33.5,0)
 hoop('DomeGuardZ',32,37,PI/2)
 for(const k of sides){
  box(guard,edge,0,-6.5,k*32,21,10,8,1)
  for(const q of sides)disc(guard,silver,q*7,-.8,k*32,1.7,1.4,'y',8)
 }
 // F282/F992: the entire radar shoe is one solid bracket. Extrude its
 // side profile across the width of the flat seat on the main yaw plate.
 const mount=group(dome,'DomeMount')
 plate(mount,black,0,0,0,[[64,-67.5],[20,-67.5],[-31,-44],[-31,-18.5],[31,-18.5],[64,-55]],66).rotation.y=PI/2
 panel(mount,carbon,0,-31,31.5,65,25,1,3)
 for(const k of sides)disc(mount,edge,k*27,-38,32.6,2.5,1.4,'z',8)
 disc(mount,edge,36,-26,11,7,6,'x',12)
 disc(mount,black,43,-26,11,5,8,'x',12)
 wire(mount,black,[[47,-26,11],[57,-26,10],[62,-31,1],[58,-40,-17],[48,-48,-37],[44,-55,-49],[44,-62,-49]],3.5)
 disc(mount,edge,44,-64.5,-49,6,6,'y',12)
 const cradle=group(big,'RollStand')
 deck(cradle,black,x,8,9,132,12,93)
 deck(cradle,anodized,x,14,8,120,4,87)
 for(const k of sides){
  box(cradle,carbon,x+k*43,28,0,18,45,73,5)
  box(cradle,edge,x+k*43,29,37,14,31,4,2)
  ring(cradle,black,x+k*44,52,0,34,17,24,'x')
  ring(cradle,steel,x+k*56,52,0,29,12,3,'x')
  ring(cradle,edge,x+k*59,52,0,22,5,4,'x')
  for(let j=0;j<8;j++)disc(cradle,silver,x+k*62,52+19*cos(j*PI/4),19*sin(j*PI/4),1.7,2,'x',7)
 }
 // Concentric roll shaft, front output and secondary yaw bearing are separate parts.
 const roll=group(big,'Roll',x,52,0)
 const outputX=176
 const lever=group(roll,'OutputYoke',outputX,0,0)
 ring(roll,edge,46,0,0,16,5,180,'x')
 for(const a of [77,105])ring(roll,steel,a,0,0,22,6,6,'x')
 // F254/F885: motor and shaft are parallel to X. In this plane local +u
 // points towards -Z, +v up. Pulley proportions are a visual fit only.
 const transmission=group(big,'TdtRollTransmission',x+119,52,0)
 const spacing=90,small=14,large=28
 const rollMotor=group(transmission,'TdtRoll4310',-55,0,-spacing)
 rollMotor.rotation.y=PI/2
 housing4310(rollMotor)
 const bracket=group(transmission,'TdtRollBracket',-10,0,-spacing)
 bracket.rotation.y=PI/2
 plate(bracket,anodized,0,0,0,[[-32,-46],[32,-46],[32,19],[18,32],[-18,32],[-32,19]],5,[[0,0,19]])
 for(const side of sides){
  box(bracket,edge,side*26,-44,-17,12,5,39)
  for(const u of [-29,-10])disc(bracket,satin,side*26,-41,u,2.4,1.5,'y',8)
  for(const v of [-17,17])bolt(bracket,side*17,v,3,2.2)
 }
 wire(transmission,rubber,[[-46,0,-60],[-49,-11,-54],[-51,-28,-60],[-62,-30,-72]],2)
 const input=group(transmission,'TdtRollInput',0,0,-spacing)
 const output=group(roll,'TdtRollOutput',transmission.position.x-x,0,0)
 input.userData.rollRatio=large/small
 disc(input,steel,-2.5,0,0,8,20,'x')
 disc(input,satin,8,0,0,6,1.5,'x')
 disc(input,black,9,0,0,3,1,'x',6)
 for(const [wheel,r,count] of [[input,small,18],[output,large,36]]){
  const face=group(wheel)
  face.rotation.y=PI/2
  const bore=wheel===input?7.9:15.9
  ring(face,anodized,0,0,0,r-1,r-1-bore,11,'z',count*2)
  for(let j=0;j<count;j++){
   const a=j*turn/count
   box(face,edge,(r-.6)*cos(a),(r-.6)*sin(a),0,1.15,1.9,10).rotation.z=a
  }
  for(const side of sides)ring(face,satin,0,0,side*5.9,r+1.5,r+1.5-bore,1,'z',count*2)
  ring(face,black,0,0,6.5,r-1,r-1-bore,1)
  for(let j=0;j<6;j++){
   const a=j*turn/6,d=(bore+r)/2
   if(wheel===input)bolt(face,d*cos(a),d*sin(a),7,1.25)
  }
 }
 // Outer tangents and both arcs form a closed belt with a hollow centre.
 const belt=group(transmission,'TdtRollBelt')
 belt.rotation.y=PI/2
 const tangent=Math.acos((large-small)/spacing)
 function outlineBelt(offset){
  const pts=[]
  for(const [u,r,start,end] of [[0,large,tangent,turn-tangent],[spacing,small,-tangent,tangent]]){
   for(let j=0;j<=36;j++){
    const a=start+(end-start)*j/36
    pts.push(new T.Vector2(u+(r+offset)*cos(a),(r+offset)*sin(a)))
   }
  }
  return pts
 }
 const profile=new T.Shape(outlineBelt(2.3))
 profile.holes.push(new T.Path(outlineBelt(0).reverse()))
 geo(belt,rubber,new T.ExtrudeGeometry(profile,{depth:10,bevelEnabled:false}).translate(0,0,-5))
 // Fixed cheeks close the bearing recess while leaving the motor end visible.
 const beltGuard=group(transmission,'TdtRollGuard')
 beltGuard.rotation.y=PI/2
 plate(beltGuard,black,0,0,-7.6,[[-33,-26],[-25,-34],[66,-34],[66,34],[-25,34],[-33,26]],1.6,[[0,0,23]])
 const cutout=Array.from({length:25},(_,i)=>{
  const a=PI/2-i*PI/24
  return [18*cos(a),18*sin(a)]
 })
 plate(beltGuard,carbon,0,0,7.9,[[0,-34],[30,-34],[41,-27],[41,27],[30,34],[0,34],...cutout],1.6)
 for(const k of sides){
  box(beltGuard,black,15,33*k,0,30,2,15)
  disc(beltGuard,edge,33,28*k,0,2.3,15)
  disc(beltGuard,steel,33,28*k,9,2.1,1,'z',10)
  disc(beltGuard,black,33,28*k,9.6,1.1,.4,'z',6)
 }
 // F254/F885 annotation: the hollow roll shaft passes under the small
 // yaw motor. The mount and loom roll with the shaft, not with TrimYaw.
 const seat=30
 const shaft=group(lever,'TdtRollTube')
 ring(shaft,black,-42,0,0,25,14,8,'x')
 ring(shaft,satin,-46,0,0,24,4,2,'x')
 for(let j=0;j<8;j++)disc(shaft,silver,-47,21*cos(j*PI/4),21*sin(j*PI/4),1.7,2,'x',8)
 ring(shaft,edge,1,0,0,16,5,82,'x')
 for(const k of sides){
  const cap=group(shaft,'',k*36,0,0)
  cap.rotation.y=PI/2
  plate(cap,black,0,0,0,oct(31,25,5),6,[[0,0,16.1]])
  ring(cap,anodized,0,0,3*k,22,6,3)
  for(const u of [-25,25])for(const v of [-18,18])bolt(cap,u,v,3.8*k,2)
  box(shaft,carbon,0,0,k*29,68,48,4)
  box(shaft,edge,0,-22,k*26,71,5,6)
  for(const u of [-32,32])bolt(shaft,u,19,k*31,2)
  for(const u of [-28,28])disc(shaft,satin,u,seat+.7,k*28,2.7,2,'y',8)
 }
 deck(shaft,anodized,0,seat-3,0,82,6,76,8)
 deck(shaft,black,0,-24,0,73,3,58,5)
 ring(shaft,black,42,0,0,19,8,4,'x')
 ring(shaft,satin,44,0,0,17,2,1.5,'x')
 ring(shaft,rubber,44,0,0,12,3,4,'x')
 for(let j=0;j<8;j++){
  const a=j*turn/8
  disc(shaft,steel,45,14*cos(a),14*sin(a),1.2,1.5,'x',8)
 }
 const loom=group(lever,'TdtRollLoom')
 wire(loom,rubber,[[26,0,-4],[44,0,-4],[49,3,-4],[54,12,-5],[54,26,-5],[46,38,-3],[35,42,0]],3.3)
 // Separate sleeved feed through the same gland. The upper end follows
 // the moving neck while the lower end stays in the roll shaft.
 const feed=group(lever,'TdtGimbalFeed')
 const route=[[26,0,4],[44,0,4],[49,4,5],[54,15,9],[57,28,16],
  [58,44,25],[56,62,33],[50,78,36],[41,85,35],[32,86,34]]
 geo(feed,black,new T.TubeGeometry(new T.CatmullRomCurve3(route.map(p=>new T.Vector3(...p))),40,4,10))
 // Share the feed material and parent so batch() supplies bindTdtLoom
 // a single deforming mesh. Both leads start at the same shaft gland.
 for(const k of sides)wire(feed,black,[[26,k*6,3],[44,k*6,3],[50+k*5,7,6],[54+k*6,21,13],
  [58+k*6,44,25],[56+k*5,62,33],[50+k*4,78,36+k*4],[40,85+k*6,35],[32,86+k*5,34]],1.8)
 const stator=group(lever,'Tdt6020Stator',0,seat,0)
 ring(stator,black,0,19,0,33.35,25,38,'y',48)
 for(const y of [2,6,35,37])ring(stator,anodized,0,y,0,33.35,2,1.4,'y',48)
 ring(stator,satin,0,38,0,32,4,1,'y',48)
 for(let j=0;j<12;j++){
  const a=j*turn/12
  disc(stator,steel,30*cos(a),38.6,30*sin(a),1.3,1,'y',8)
 }
 box(stator,edge,33,12,0,5,12,17,1)
 const yaw=group(roll,'TrimYaw',outputX,seat+46,0)
 const rotor=group(yaw,'Tdt6020Rotor',0,-1,0)
 ring(rotor,anodized,0,-3,0,27,19,6,'y',48)
 ring(rotor,steel,0,-5,0,27.3,1.5,1,'y',48)
 for(let j=0;j<8;j++)disc(rotor,silver,24*cos(j*PI/4),-6,24*sin(j*PI/4),1.6,1,'y',8)
 deck(yaw,black,0,2,0,90,6,82)
 box(yaw,edge,28,10,34,12,12,13,2)
 disc(yaw,rubber,35,10,34,5.5,5,'x')
 // F009/F282/F434: the bundled loops behind the cheek pivot with the
 // neck. They fan out around the cover and return to the strain relief
 // on the pitch axis, outside the sweep of the moving side plate.
 const harness=group(yaw,'TdtNeckHarness')
 wire(harness,black,[[28,10,34],[20,22,30],[14,38,25],[9,56,34],[-11,71,39]],2.6)
 for(const k of sides){
  wire(harness,black,[[-29,6,27+k*4],[-43,26,19+k*5],[-53,54,20+k*5],[-50,69,37+k*2],
    [-36,67,38+k*1.6],[-11,71+k*4,39]],2.2)
 }
 box(harness,black,-30,7,28,11,8,12)
 box(harness,edge,-50,50,23,11,4,23)
 box(harness,edge,-11,71,39,9,10,5)
 // F009 shows the outer C. Hidden ducts are a visual reconstruction,
 // joining on the roll, trim and pitch axes in their own local frames.
 const curve=points=>new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
 function duct(parent,name,points,radius=10){
  const part=group(parent,name)
  geo(part,edge,new T.TubeGeometry(curve(points),32,radius,12))
  return part
 }
 const outlet=duct(back,'TdtBayOutlet',[[-126,84,0],[-126,65,0],[-117,54,0],[-110,52,0],[-103,52,0]],11)
 ring(outlet,satin,-126,84,0,15,5,6,'y')
 duct(roll,'TdtRollChute',[[-64,0,0],[100,0,0],[154,0,0],[169,5,0],[176,20,0],[176,76,0]])
 const throat=duct(yaw,'TdtFeedThroat',[[0,0,0],[0,8,0],[0,15,6],[0,17,13],[0,17,18]])
 ring(throat,satin,0,17,15,12,3,6)
 ring(yaw,edge,0,100,39,9.2,.6,8)
 const feedChain=group(yaw,'TdtFeedChain')
 const balls=group(feedChain,'TdtFeedBalls')
 const ball=new T.MeshStandardMaterial({name:'TdtBall17',color:0xbaff52,metalness:0,roughness:.48})
 const path=curve([[0,17,18],[0,17,36],[-7,18,48],[-17,24,52],
   [-27,38,54],[-32,60,54],[-27,84,54],[-18,96,54],[-12,99,54],[-6,100,52],[-1.6,100,48],[0,100,42]])
 const count=Math.floor(path.getLength()/17.5)
 // Rotate the slotted carbon cheeks with the local feed direction.
 function section(t){
  const p=path.getPointAt(t),axis=path.getTangentAt(t)
  const side=new T.Vector3().crossVectors(axis,new T.Vector3(p.x,p.y-59,0)).normalize()
  const radial=new T.Vector3().crossVectors(side,axis)
  return {p,axis,side,radial}
 }
 for(let j=0;j<count;j++){
  const {p}=section((j+.5)/count)
  geo(balls,ball,new T.SphereGeometry(8.4,12,8),...p.toArray())
 }
 for(let j=0;j<=count;j++){
  const {p,axis,side,radial}=section(j/count)
  for(const k of sides){
   const q=p.clone().addScaledVector(radial,k*10.4)
   rod(feedChain,black,q.clone().addScaledVector(side,-10).toArray(),q.clone().addScaledVector(side,10).toArray(),1.2)
   for(const h of sides){
    const head=q.clone().addScaledVector(side,h*11)
    rod(feedChain,satin,head.toArray(),head.addScaledVector(side,h*.8).toArray(),1.55)
   }
   const bridge=box(feedChain,carbon,...p.clone().addScaledVector(side,k*10.4).toArray(),2,21,2.2)
   bridge.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(axis,radial,side))
  }
 }
 for(const k of sides)for(const h of sides){
  const vertices=[]
  let prev
  for(let i=0;i<=count*6;i++){
   const {p,side,radial}=section(i/(count*6))
   const corners=[[9.4,7],[11.4,7],[11.4,12],[9.4,12]].map(([u,v])=>
    p.clone().addScaledVector(side,k*u).addScaledVector(radial,h*v).toArray())
   if(prev)for(let j=0;j<4;j++){
    const n=(j+1)%4
    const tri=[prev[j],prev[n],corners[n],prev[j],corners[n],corners[j]]
    vertices.push(...(k*h>0?tri.reverse():tri).flat())
   }
   prev=corners
  }
  const rail=new T.BufferGeometry()
  rail.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  rail.computeVertexNormals()
  geo(feedChain,carbon,rail)
 }
 // Roll rotates about +X to -90 degrees. Local -Z is the side that drops.
 // Keep the optical and pitch frames right-handed and reflect only the neck.
 const neck=group(yaw,'TdtNeck')
 neck.scale.z=-1
 const cheek=group(neck,'TdtNeckOuter')
 plate(cheek,carbon,0,0,47,[[-39,0],[31,0],[32,35],[17,68],[22,102],[10,122],[-19,122],[-29,94],[-25,65],[-39,39]],6,
   [[-3,34,21],[-6,75,8],[0,100,11]])
 // The inner cheek steps inward below the pitch bearing to clear the can.
 plate(neck,carbon,0,0,-1.55,[[-39,0],[31,0],[31,37],[12,65],[-21,65],[-39,40]],6,
   [[-3,34,19]])
 plate(neck,carbon,0,0,34,[[-24,64],[13,64],[21,101],[10,122],[-19,122],[-27,94]],5,
   [[-6,75,8],[0,100,11]])
 for(const u of [-30,24]){
  box(neck,edge,u,6,22,8,6,49,1)
  disc(neck,steel,u,9,21,2.4,2,'y',8)
  for(const z of [-5,51])bolt(z>0?cheek:neck,u,7,z,2.2)
 }
 for(const u of [-18,10]){
  box(neck,anodized,u,65,16,6,4,38,1)
  disc(neck,steel,u,65,40,3,10)
  bolt(cheek,u,65,51,2)
 }
 // F885 and the marked four pivots. Equal cranks keep the coupler
 // parallel to the fixed centre line throughout the pitch stroke.
 const motor=group(neck,'Tdt4310',-3,34,0)
 // 4310 减速机-rau 3505 3d-20250718.stp: axial stations 0, 6.5, 42.55 mm.
 // Fixed can between inner faces z=1.45 and 44. Only the output crosses the cheek.
 housing4310(group(motor,'Tdt4310Housing',0,0,1.45))
 function housing4310(can){
 disc(can,black,0,0,21.275,28.5,42.55,'z',48)
 for(const t of [1.65,6.5,38,41])ring(can,anodized,0,0,t,28.65,1,1,'z',48)
 ring(can,satin,0,0,6.5,28.7,1,.5,'z',48)
 disc(can,anodized,0,0,-.7,18,1.5)
 ring(can,steel,0,0,-1.5,14,1,1)
 disc(can,black,0,0,-1.6,9,2)
 for(const t of [0,PI/2,PI,3*PI/2])disc(can,satin,12*cos(t),12*sin(t),-2,1.5,1,'z',8)
 box(can,edge,-27,0,9,6,14,12,1)
 }
 wire(neck,rubber,[[-33,34,10],[-43,33,10],[-44,19,13],[-32,7,13]],2)
 disc(motor,edge,0,0,47,20.5,6)
 ring(motor,satin,0,0,50,19,1,1)
 ring(motor,black,0,0,50,15,3,1)
 for(let i=0;i<10;i++){
  const a=i*turn/10
  disc(motor,rubber,17*cos(a),17*sin(a),50.3,1.6,1,'z',10)
  if(i%2===0)disc(motor,silver,17*cos(a),17*sin(a),50.8,1.2,.6,'z',6)
 }
 disc(neck,black,0,100,40,15,21)
 ring(neck,satin,0,100,50,14,3,2)
 const lower=group(motor,'TdtPitchDrive')
 const upper=group(neck,'TdtPitchOutput',0,100,0)
 const pinX=-15,pinY=-17
 for(const crank of [lower,upper]){
  disc(crank,steel,0,0,crank===lower?49:41,7,crank===lower?10:26)
  disc(crank,anodized,0,0,52,10,3)
  plate(crank,edge,0,0,52.5,[[-6,5],[6,-5],[-12,-20],[-18,-14]],3)
  disc(crank,satin,pinX,pinY,53,5,4)
  disc(crank,black,0,0,54,6,2)
  if(crank===upper){
   disc(crank,satin,0,0,57,5,4)
   disc(crank,black,0,0,59,3,2,'z',6)
  }else bolt(crank,0,0,55,3)
  for(let i=0;i<4;i++)bolt(crank,7*cos(i*PI/2),7*sin(i*PI/2),54,1.4)
 }
 const link=group(lower,'TdtPitchLink',pinX,pinY,56)
 const dx=upper.position.x-motor.position.x,dy=upper.position.y-motor.position.y
 const beam=group(link)
 beam.rotation.z=-atan2(dx,dy)
 const length=hypot(dx,dy)
 plate(beam,anodized,0,0,0,[[-5,0],[-3,12],[-3,length-12],[-5,length],[5,length],[3,length-12],[3,12],[5,0]],3)
 box(beam,steel,0,length/2,1.6,1,length-18,.5)
 for(const y of [0,length]){
  disc(beam,edge,0,y,0,5,3)
  disc(beam,silver,0,y,-1,3,6)
  disc(beam,black,0,y,2.6,2,1.2,'z',6)
 }
 for(const q of [0,1]){
  wire(neck,black,[[-17+q*12,3,19],[-39,16,22+q*10],[-41,44,23+q*10],[-43,81,31+q*9],[-32,119,37+q*7],[-5,127,23]],3.5)
  box(cheek,green,13,59+q*17,51,8,3,2)
 }
 wire(neck,black,[[-19,4,26],[-42,16,43],[-40,64,42],[-38,103,40],[-18,113,30]],3.5)
 wire(neck,steel,[[-19,1,39],[-38,54,40],[-26,87,40]],2)
 wire(neck,black,[[-14,0,-13],[-36,45,-27],[-26,98,-28]],4)
 const pitch=group(yaw,'Pitch',0,100,0)
 const inlet=duct(pitch,'TdtLauncherInlet',[[0,0,37],[0,0,24],[-7,3,13],[-8,8,5],[0,10,0],[6,10,0]])
 ring(inlet,satin,0,0,33.5,13,4,5)
 plate(pitch,black,0,0,0,[[-50,12],[-41,40],[-5,40],[4,31],[4,-32],[-14,-32],[-26,-23],[-43,-9]],62)
 plate(pitch,carbon,0,0,0,[[-51,20],[-40,55],[-27,66],[12,65],[18,56],[4,50],[4,14],[-45,12]],56)
 deck(pitch,edge,-6,66,0,48,3,55)
 // Compact TDT trial rig, centred on the game barrel's +X axis.
 const station=23
 for(const side of sides){
  const flange=station+side*19
  ring(pitch,edge,flange,10,0,29,18,4,'x')
  ring(pitch,steel,flange,10,0,29.5,2,2,'x')
 }
 ring(pitch,black,56,10,0,18,7,29,'x')
 for(const x of [46,66])ring(pitch,edge,x,10,0,20,3,5,'x')
 for(let i=0;i<3;i++){
  const mount=group(pitch,'TdtRollerMount'+i,station,10,0)
  mount.rotation.x=i*turn/3
  const wheel=group(mount,'TdtFriction'+i,0,25,0)
  ring(wheel,cream,0,0,0,16.5,5,13)
  disc(wheel,steel,0,0,0,11.6,13)
  for(const side of sides){
   disc(wheel,silver,0,0,7*side,10.5,2)
   disc(wheel,black,0,0,8*side,2.6,2)
   for(let j=0;j<5;j++)disc(wheel,black,6*cos(turn*j/5),6*sin(turn*j/5),8.1*side,1.5,1,'z',8)
  }
  disc(mount,black,0,25,14,11,10)
  disc(mount,edge,0,25,19,8,2)
  for(const side of sides){
   const z=side*10.5
   plate(mount,edge,0,0,z,[[-20,19],[-12,19],[-6,23],[6,23],[12,19],[20,19],[20,26],[7,31],[-7,31],[-20,26]],3)
   for(const x of [-16,16])bolt(mount,x,23,z+side*2,2)
  }
  disc(mount,steel,0,25,-10,6,4)
  bolt(mount,0,25,-13)
 }
 for(const s of sides){
  for(const j of [-1,1])bolt(pitch,-21+j*18,21,s*33)
  box(pitch,edge,-21,15,32*s,44,19,3,1)
  for(let i=0;i<4;i++)box(pitch,black,-34+i*9,15,34*s,4,14,1).rotation.z=-.42
  if(s>0){
   // Return the pitch lead to two seats on the moving cover.
   disc(pitch,edge,-24,-6,32,4,3,'z',10)
   disc(pitch,edge,-40,10,34,3,2,'z',10)
   wire(pitch,black,[[-24,-6,33],[-35,-7,35],[-44,-3,35],[-47,5,35],[-40,10,34]],2.3)
  }
 }
 camera(pitch,155,-29,0)
 for(const s of sides)for(const x of [80,127]){
  box(pitch,edge,x,-33,s*21,12,17,4)
  disc(pitch,steel,x,-33,s*28,2,2,'z',10)
 }
 barrel(pitch,70,10,0,80)
 for(const s of sides){
  const z=s*25
  if(s>0)plate(pitch,carbon,0,0,z,[[-38,12],[4,24],[4,-27],[42,-27],[42,7],[137,7],[137,-43],[23,-45],[-39,-21]],4,
    [[-23,7,8],[59,-22,9],[84,-22,9],[105,-22,9],[124,-22,6]])
  else plate(pitch,carbon,0,0,z,[[42,7],[137,7],[137,-43],[70,-43],[42,-24]],4,
    [[59,-18,8],[84,-22,9],[105,-22,9],[124,-22,6]])
  rod(pitch,edge,[s>0?46:55,s>0?-39:-31,z],[68,-6,z],2.3)
  for(const x of [73,94,118])rod(pitch,edge,[x,-39,z],[x+16,-6,z],2.3)
  for(const x of s>0?[12,46,131]:[72,131])bolt(pitch,x,-39,z+s*3)
  box(pitch,blue,78,8,s*23,11,4,4)
  box(pitch,green,-9,-10,s*31,8,5,2)
 }
 return ({f,a,e,t,wheels:w})=>{
  // 32.63–33.07 s. Keep the downward sightline, then roll away from the camera.
  // The intermediate rotations fit the visible silhouette, not measured motor angles.
  const track=1-smooth(f/.33),scan=sin(t*turn/3.6)
  // Timing knots follow the changing silhouette across source frames 979–991.
  const q=f*6,j=Math.min(5,Math.floor(q)),phase=[0,.23,.44,.55,.67,.78,1]
  const progress=phase[j]+(phase[j+1]-phase[j])*(q-j)
  const split=.28-.20*smooth(-e/(12*deg))
  big.rotation.y=(a*(1-split)+.76*scan)*track
  yaw.rotation.y=(a*split+.29*sin(t*turn/1.8))*track-deg*13*smooth((f-.22)/.68)
  pitch.rotation.z=-deg*10+Math.max(0,Math.min(45*deg,e+.29*scan))*track
  lower.rotation.z=upper.rotation.z=pitch.rotation.z
  link.rotation.z=-pitch.rotation.z
  roll.rotation.x=-(PI/2)*smooth(progress)+.18*sin(t*turn/1.8)*track
  input.rotation.x=roll.rotation.x*input.userData.rollRatio
  wheels.forEach((o,i)=>o.rotation.z=w[i])
 }
}
export const njArm=128
function njust(root,b){
 // F701 underside, F1259 extended corners and F1424 two-tier guard.
 // The main shell stops behind the four shoulder axes.
 deck(b,black,0,-1,0,302,86,282,126)
 plate(b,carbon,0,52,0,oct(154,144,119),18,[[0,0,68]]).rotation.x=PI/2
 deck(b,carbon,0,-46,0,309,6,285,123)
 drive(b,red,'3',191,-4,181)
 for(const s of sides){
  deck(b,carbon,0,52,149*s,122,5,37,6)
  plate(b,yellow,0,56,159*s,[[-56,-11],[-34,-11],[-34,5],[34,5],[34,-11],[56,-11],[56,11],[-56,11]].map(([x,z])=>[x,z*s]),3,
   [[-46,0,3],[46,0,3]]).rotation.x=PI/2
  for(const k of sides)disc(b,silver,k*46,58,s*159,2.3,2,'y')
  deck(b,carbon,118*s,63,0,99,4,104,11)
  deck(b,black,121*s,66,0,88,2,91,6)
  for(const z of [-45,45])for(const x of [83,153])disc(b,steel,s*x,66,z,2,2,'y',8)
  // Two paired tracks of small belly rollers, above the wheel contact plane.
  for(const offset of [-11,11]){
   const z=s*(70+offset)
   rod(b,steel,[-90,-59,z],[90,-59,z],3,8)
   for(let i=-4;i<=4;i++)disc(b,cream,19*i,-59,z,10,17,'x',12)
   for(const x of [-89,89])box(b,edge,x,-55,z,4,16,16,2)
  }
  for(let i=-2;i<=2;i++){
   box(b,carbon,33*i,-51,s*32,3,4,40)
   for(const dir of sides)box(b,carbon,33*i,-52,s*32,38,3,3).rotation.y=dir*.94
  }
  box(b,red,0,-52,s*103,81,4,5)
 }
 ring(b,edge,0,-51,0,29,5,4,'y')
 disc(b,steel,0,-54,0,15,4,'y',16)
 const corners=[]
 for(const s of sides)for(const k of sides){
  const idx=corners.length
  const pivot=group(b,'Shoulder'+idx,s*99,14,k*99)
  pivot.rotation.y=-atan2(k,s)
  const fork=group(pivot,'Fork'+idx)
  // A pair of fixed cheeks around the driven upper pivot. The lower
  // pivots carry the parallel links and the fork stays level.
  for(const q of sides){
   plate(pivot,carbon,0,0,33*q,[[-36,-38],[-10,-38],[11,-27],[13,20],[6,33],[-36,33]],5,
    [[0,-20,6],[0,20,8],[-19,0,9]])
   disc(pivot,edge,0,20,36*q,13,3)
   disc(pivot,steel,0,-20,36*q,9,3)
   for(const y of [-29,26])disc(pivot,silver,-19,y,37*q,2,4,'z',8)
  }
  hub(pivot,0,20,0,21,48)
  disc(pivot,steel,0,-20,0,8,75)
  const arms=[]
  for(const h of [-20,20]){
   const arm=group(pivot,'Bar'+idx+(h>0?'Top':'Bottom'),0,h)
   arms.push(arm)
   for(const q of sides){
    const z=42*q
    plate(arm,carbon,0,0,z,[[-9,-5],[-4,-10],[14,-10],[30,-6],[98,-6],[114,-10],[132,-10],[137,-5],[137,5],[132,10],[114,10],[98,6],[30,6],[14,10],[-4,10],[-9,5]],5,
     [[0,0,5],[njArm,0,5],[15,0,2.5],[njArm-15,0,2.5]])
    for(const x of [0,njArm]){
     disc(arm,edge,x,0,41*q,8,8)
     disc(arm,steel,x,0,46*q,6,2)
     disc(arm,black,x,0,48*q,3.6,2,'z',6)
     disc(arm,silver,x,0,49*q,1.8,1,'z',6)
    }
    box(arm,edge,64,0,39*q,72,4,2)
   }
   rod(arm,black,[94,0,-40],[94,0,40],3)
   if(h>0){
    plate(arm,carbon,51,7,0,oct(25,39,4),3,[[-14,0,6],[5,0,6]]).rotation.x=PI/2
    for(const q of sides)for(const x of [31,71])disc(arm,steel,x,9,q*33,1.6,2,'y',8)
   }
  }
  box(fork,black,3,0,0,35,58,61,4)
  for(const q of sides){
   panel(fork,carbon,1,0,33*q,36,60,5,5)
   for(const h of [-20,20])disc(fork,steel,0,h,36*q,8,5)
  }
  disc(fork,edge,23,0,0,26,6,'x')
  deck(fork,black,3,31,0,41,4,74,4)
  for(const q of sides)for(const x of [-12,17])for(const z of [15,31])
   disc(fork,steel,x,34,q*z,1.8,2,'y',8)
  const mount=group(fork,'WheelBase'+idx,48)
  mount.rotation.y=PI/2
  const tyre=wheel(mount,'Omni'+idx,65,43)
  ring(tyre,yellow,0,0,22,39,3,4)
  const guard=group(fork,'NjustGuard'+idx)
  // One continuous U per layer. The rear lugs bolt to the fork on
  // the wheel side of the two parallel links.
  const path=[[14,35],[14,58],[27,80],[73,80],[93,59],[93,-59],[73,-80],[27,-80],[14,-58],[14,-35],
    [24,-35],[24,-54],[32,-69],[68,-69],[82,-54],[82,54],[68,69],[32,69],[24,54],[24,35]]
  for(const y of [-11,1])plate(guard,black,0,y,0,path,10).rotation.x=PI/2
  for(const q of sides){
   box(guard,edge,19,-5,44*q,9,24,18,2)
   for(const [x,z] of [[19,48],[34,74],[66,74],[87,49]]){
    disc(guard,edge,x,-5,q*z,3.5,2,'y',10)
    disc(guard,steel,x,7,q*z,2,2,'y',8)
   }
  }
  corners.push({s,k,fork,tyre,arms})
 }
 // F195, F947 and F1244. Keep the game pivot and the moving optical centre.
 // The outer shells follow the video silhouettes. Internal clearances are model dimensions.
 pivot(b,0,57,0,66,24)
 const yaw=group(b,'Yaw',0,71)
 const head=group(yaw,'HeadFrame')
 ring(head,steel,0,2,0,68,8,4,'y')
 deck(head,carbon,-31,7,0,218,6,246,33)
 deck(head,black,-24,11,0,184,2,208,24)
 for(const s of sides){
  const z=-6+s*75
  plate(head,carbon,0,0,z,[[-40,12],[76,12],[76,24],[57,64],[48,72],[35,72],[9,40],[-40,27]],4,
   [[43,56,10],[36,32,8],[57,26,6],[-12,22,5]])
  box(head,edge,14,15,z+s*5,116,6,7)
  for(const x of [-32,0,29,62])disc(head,silver,x,19,z+s*6,2,2,'y',8)
  // Outboard pitch bearing and motor end cap. No axle through the wheel channel.
  ring(head,steel,43,56,z+4*s,14,5,4)
  disc(head,black,43,56,z+12*s,16,12)
  disc(head,edge,43,56,z+19*s,14,2)
  disc(head,silver,43,56,z+21*s,5,2)
  for(let j=0;j<6;j++)disc(head,silver,43+11*cos(j*PI/3),56+11*sin(j*PI/3),z+21*s,1.4,2,'z',8)
  const bay=group(head,'',11,26,s*111-6)
  box(head,carbon,10,10,s*109-6,100,5,31)
  deck(bay,black,0,0,0,98,27,27,6)
  deck(bay,carbon,0,15,0,100,3,29,5)
  for(let j=-3;j<=3;j++)box(bay,edge,12*j,0,14*s,5,19,2).rotation.z=-.36
  wire(head,black,[[35,55,z+18*s],[8,46,z+24*s],[-19,44,z+30*s],[-51,35,z+20*s]],2)
 }
 // Offset slotted camera cage, supported from the side rail.
 const optic=group(head,'OpticFrame',146,71.5,61)
 camera(optic,31,-1,0)
 deck(optic,black,-9,-21,0,92,2,45,2)
 for(const k of sides){
  box(optic,black,-9,19,k*20,92,2,5)
  box(optic,edge,-48,-41,k*16,9,38,4)
  box(optic,black,-48,0,k*21,6,38,3)
 }
 for(let j=0;j<7;j++)box(optic,black,-52+14*j,19,0,6,2,36)
 box(head,carbon,92,9,61,50,7,51)
 const status=group(head,'HeadStatus',70,23,-6)
 box(status,black,0,0,0,14,20,44,2)
 for(let j=-2;j<=2;j++){
  box(status,j%2?green:blue,8,4*j,0,2,2,10)
  box(status,j%2?steel:blue,8,4*j,17,2,2,5)
  box(status,ice,8,4*j,-6,2,3,2)
 }
 // F1244: the computer and feed cover have separate outlines and finishes.
 const rear=group(yaw,'RearElectronics')
 const pc=group(rear,'NjustComputer')
 const twill=carbon.clone()
 twill.name='NjustTwill'
 twill.color.setHex(0x323237)
 deck(pc,black,-115,40,71,149,54,121,9)
 deck(pc,edge,-115,68,71,151,2,123,8)
 plate(pc,twill,0,71,0,[[-190,10],[-53,10],[-39,20],[-39,124],[-46,134],[-184,134],[-192,127],[-192,17]],4).rotation.x=PI/2
 deck(pc,black,-173,74,72,34,2,123,3)
 for(const x of [-149,-103,-47])for(const z of [17,126]){
  ring(pc,edge,x,73.4,z,2.8,1,.8,'y')
  disc(pc,silver,x,73.6,z,1.7,1.2,'y',8)
 }
 for(let j=0;j<9;j++)box(pc,edge,-143+j*11,43,132,5,32,2,1).rotation.z=-.27
 const shield=group(rear,'NjustFeedCover')
 deck(shield,black,-112,41,-48,130,55,102,6)
 // The return along the lamp rail leaves the charging window uncovered.
 const cap=[[-179,4],[-49,4],[-46,-22],[-34,-30],[-34,-74],[-12,-74],[-12,-90],[28,-90],[37,-105],[37,-129],[27,-137],[-63,-137],[-74,-105],[-86,-99],[-170,-99],[-179,-89]]
 plate(shield,black,0,72,0,cap,6).rotation.x=PI/2
 box(shield,carbon,-111,75.5,-80,131,1,31)
 box(shield,black,-44,55,-116,5,29,30)
 box(shield,black,13,55,-112,4,29,29)
 for(const x of [-167,-48])for(const z of [-89,-5])disc(shield,edge,x,75.8,z,1.8,1.6,'y',8)
 for(const s of sides){
  wire(rear,black,[[-69,61,42*s],[-36,61,45*s],[-22,48,39*s],[-15,27,31*s]],2.3)
 }
 const tray=group(rear,'NjustUwb')
 for(const s of sides){
  const z=-119+s*11
  box(tray,carbon,-134,61,z,158,6,6,1)
  box(tray,edge,-134,65,z,158,2,3)
  for(const x of [-184,-110,-77])disc(tray,steel,x,67,z,2,2,'y',8)
 }
 for(const x of [-176,-127,-89])box(tray,black,x,61,-119,8,5,18)
 wire(tray,black,[[-214,66,-119],[-170,65,-119],[-122,67,-118],[-89,66,-114],[-75,57,-91]],2)
 deck(tray,carbon,-216,65,-119,55,4,50,8)
 deck(tray,black,-216,73,-119,47,12,43,9)
 deck(tray,edge,-216,80,-119,42,2,38,8)
 deck(tray,black,-216,82,-119,38,2,34,7)
 plate(tray,edge,-217,83,-119,[[-15,7],[-6,14],[14,8],[8,4],[-11,0]],1).rotation.x=PI/2
 for(const s of sides)disc(tray,silver,-216+s*22,68,-119,1.7,2,'y',8)
 lightBar(yaw,red,-12,44,-166,PI,-.40)
 for(const k of sides){
  box(yaw,edge,-12+k*52.5,17,-134,15,8,56,3)
  disc(yaw,steel,-12+k*52.5,22,-128,3,3,'y')
 }
 const pitch=group(head,'Pitch',43,56,-6)
 const shell=white.clone()
 shell.name='WheelCover'
 shell.color.setHex(0xbcc0c1)
 const cradle=group(pitch,'WheelHousing')
 for(const k of sides){
  const z=36.75*k
  const drive=group(pitch,'Drive'+(k>0?'Right':'Left'),-12,11,z)
  ring(drive,rubber,0,0,0,30,10,22,'y')
  disc(drive,edge,0,0,0,20,21,'y')
  disc(drive,steel,0,-17,0,20.9,12,'y')
  disc(drive,steel,0,10,0,10,2,'y')
  disc(drive,silver,0,11.5,0,8,1,'y')
  // Two different guard outlines. Leave the shaft and a band of the
  // moving tyre visible through each opening, including in the game LOD.
  const rim=k<0?[[-33,-13],[-33,22],[-24,34],[18,34],[33,19],[33,-10]]
   :[[-33,-14],[-33,6],[-28,20],[-17,30],[-6,34],[11,34],[24,27],[32,14],[33,-13]]
  const lip=[]
  const cut=k<0?18:19
  for(let i=0;i<=20;i++){
   const a=PI*i/20
   lip.push([cut*cos(a),cut*sin(a)-(k<0?6:2)])
  }
  const top=[...rim,[cut,-12],...lip,[-cut,-12]]
  plate(cradle,shell,-12,29,z,top.map(([x,v])=>[x,k*v]),2).rotation.x=PI/2
  const cap=group(pitch,k>0?'NjustHubRight':'NjustHubLeft',-12,0,z)
  const radius=k>0?13:9
  disc(cap,steel,0,24,0,radius,2,'y',32)
  disc(cap,silver,0,26,0,radius-1,2,'y',32)
  disc(cap,edge,0,28,0,4.5,2,'y',12)
  disc(cap,silver,0,29,0,3,1,'y',8)
  for(let j=0;j<3;j++)disc(cap,black,(radius-4)*cos(j*turn/3),27.5,(radius-4)*sin(j*turn/3),1.45,1,'y',10)
  // Vertical returns follow the perimeter only.
  for(let i=1;i<rim.length;i++){
   const [x,v]=rim[i-1],[u,w]=rim[i]
   box(cradle,shell,-12+(x+u)/2,11,z+k*(v+w)/2,hypot(u-x,w-v)+.5,34,2).rotation.y=-atan2(k*(w-v),u-x)
  }
  ring(cradle,black,-12,-8,z,34,12,3,'y')
  for(const [x,v] of [[-26,1],[0,27],[26,2]])disc(cradle,edge,-12+x,31,z+k*v,2,2,'y',8)
  disc(cradle,steel,0,0,72*k,6,6)
  box(cradle,edge,0,0,k*69,12,12,3,2)
  box(cradle,shell,21,10,k*27,4,35,5,2)
  box(cradle,shell,21,11,k*17,4,16,16,1)
  box(cradle,edge,-45,11,k*23,4,32,25,1)
  box(cradle,edge,-45,29,16*k,5,4,8)
  box(cradle,edge,17,29,16*k,6,4,8)
 }
 ring(cradle,steel,-54,11,0,12,3,18,'x')
 ring(cradle,shell,21,11,0,11,2,5,'x')
 // A window through the yellow bridge exposes the feed connection.
 for(const s of sides)box(cradle,yellow,-22,32,13*s,85,3,5)
 box(cradle,yellow,-62,32,0,5,3,21)
 box(cradle,yellow,1,32,0,39,3,21)
 for(const x of [-58,-32,14])for(const s of sides)disc(cradle,black,x,34,13*s,1.55,1,'y',8)
 const charging=group(pitch,'NjustCharge')
 const violet=ice.clone()
 violet.name='ChargeLight'
 violet.color.setHex(0xaca9ff)
 violet.emissive.setHex(0x4945ff)
 violet.emissiveIntensity=1.65
 deck(charging,edge,-51,24.5,0,56,3,20,2)
 box(charging,glass,-71,26,0,13,5,25,2)
 box(charging,violet,-72,29,0,8,1.5,23)
 for(const s of sides)box(charging,silver,-72,27,13*s,13,6,2,1)
 for(const s of sides){
  box(charging,silver,-47,28,9*s,40,4,2)
  box(charging,violet,-50,28,6*s,31,3,3)
  box(charging,violet,-68,26,9*s,5,5,5,1)
 }
 box(charging,glass,-46,27,0,37,2,8)
 for(const x of [-54,-33]){
  box(charging,steel,x,29,0,5,2,19)
  for(const s of sides)disc(charging,black,x,30,6*s,1.3,1,'y',8)
 }
 const tube=group(pitch,'Shroud',0,11,0)
 speed17(tube,134,0,0)
 for(const [j,m] of [black,yellow,copper].entries())
  wire(pitch,m,[[21,33-j,-21],[32,32-j*3,-32],[43,17-j*4,-36],[50,5-j*4,-26],[49,3-j*4,-23]],1.25)
 box(pitch,black,21,32,-20,5,3,6,1)
 box(pitch,black,49,0,-24,7,10,4,1)
 // A short parallel linkage carries the slender raised sight. Its offset is independent of the camera.
 const scope=group(pitch,'Sight')
 deck(scope,black,-1,-vt03Lens[1]-1.5,0,85,3,41,3)
 populateVT03(group(scope,'VT03',40.5-vt03Lens[0],-vt03Lens[1],0))
 const rods=[],linkLength=39,rootZ=-26
 for(const x of [78,118]){
  // The two pins run along X outside the speed windows. Equal offsets
  // at both ends retain the measured VT03 path.
  box(tube,black,x,-24,-33,12,6,22,2)
  box(tube,steel,x,-21,-18,12,5,15)
  box(tube,black,x,-19.5,0,12,4,27,1)
  for(const side of sides)box(tube,steel,x+side*6,-24,-46,2,7,9)
  const link=group(pitch,x===78?'SightRear':'SightFront',x,-13,rootZ-22)
  plate(link,silver,0,0,0,[[-4,0],[-2,20],[-3.8,33],[-4,39],[4,39],[3.8,35],[2,17],[4,0]],3)
  for(const y of [0,linkLength]){
   disc(link,edge,0,y,0,4,7,'x')
   disc(link,silver,0,y,0,2,14,'x')
  }
  for(const side of sides)box(scope,black,x-98+side*6,-25,-22,2,17,8,1)
  rods.push(link)
 }
 return ({f,a,e,t,wheels,sight,suspension})=>{
  const spin=sin(turn*t/3)*sin(PI*t/3),lift=Math.abs(spin)
  b.position.y=155-70*(suspension??f)-36*lift
  for(const [i,j] of corners.entries()){
   const height=b.position.y+14-65-(lift+spin*j.s*j.k)*22
   const reach=Math.sqrt(njArm**2-height**2)
   j.fork.position.set(reach,-height,0);j.tyre.rotation.z=wheels[i]
   for(const o of j.arms)o.rotation.z=-atan2(height,reach)
  }
  yaw.rotation.y=a*(1-f)
  // The raised barrel lies above the fixed camera. It levels out for travel.
  pitch.rotation.z=(e+.14*(1-clamp(e>0?e/(24*deg):-e/(12*deg))))*(1-f)
  // Fold the same 39 mm links past horizontal to clear the existing roof.
  const stow=-Math.acos((37.19247055-20-(37.55-vt03Lens[1]))/linkLength)
  const angle=stow+(Math.asin((-8-rootZ)/linkLength)-stow)*(sight??1)*(1-f)
  for(const o of rods)o.rotation.x=angle
  scope.position.set(98,20+linkLength*cos(angle),rootZ+linkLength*sin(angle))
 }
}
export function build(index){
 const info=data[index],{root,body}=rig(info.key.toUpperCase())
 const update=[ecust,tdt,njust][index](root,body)
 batch(root)
 const flex=index===1?bindTdtLoom(root,1):null
 const trim=index===1?root.getObjectByName('TrimYaw'):null
 function pose({fold=0,yaw=0,pitch=0,special=0,spin=[0,0,0,0],sight,suspension}={}){
  update({f:clamp(fold),a:yaw,e:pitch,t:special,wheels:spin,sight,suspension})
  if(flex)flex(trim.rotation.y)
  root.updateMatrixWorld(true)
 }
 pose()
 return {info,root,body,pose}
}
