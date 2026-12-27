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
 const outline=[[-225,-166],[-187,-208],[77,-208],[111,-172],[111,172],[77,208],[-187,208],[-225,166]]
 const layer=(g,m,y,t,points)=>plate(g,m,0,y,0,points.map(([x,z])=>[x,-z]),t).rotation.x=-PI/2
 layer(roof,anodized,103,6,outline)
 // Twin vent banks and captive screws on the moving cover (F885).
 for(const k of sides){
  deck(roof,edge,-60,106.5,k*148,187,1,61,7)
  deck(roof,black,-60,107.2,k*148,184,1,58,6)
  for(let j=0;j<13;j++){
   const u=-132+12*j
   box(roof,rubber,u,108,k*148,7,1,40).rotation.y=.39*k
   box(roof,anodized,u+4,108.4,k*148,2,1.5,41).rotation.y=.39*k
  }
  for(const [u,w] of [[-204,151],[-176,194],[-50,194],[71,194],[99,158],[99,68]]){
   disc(roof,black,u,106.4,w*k,4,1,'y',12)
   disc(roof,satin,u,107,w*k,2.7,1,'y',12)
   disc(roof,rubber,u,107.6,w*k,1.4,.45,'y',6)
  }
 }
 layer(skin,carbon,94,12,outline)
 // Open the left front corner under the roof for the transverse roll motor.
 layer(skin,black,74,29,[[-225,-166],[-187,-208],[77,-208],[111,-172],[111,-126],[58,-126],[58,-50],[-73,-50],[-73,50],[111,50],[111,172],[77,208],[-187,208],[-225,166]])
 const belly=group(back,'ElectricalBay')
 deck(belly,black,-125,35,0,102,53,214,24)
 deck(belly,edge,-125,10,0,101,5,215,24)
 for(const k of sides){
  const relief=k<0?52:0
  deck(belly,carbon,-20-relief/2,40,89*k,254-relief,43,73,15)
  deck(belly,black,-20-relief/2,22,89*k,254-relief,6,75,14)
  deck(belly,edge,-19-relief/2,58,89*k,259-relief,5,74,16)
  const face=group(skin,'',-54,82,k*207)
  const width=253
  panel(face,anodized,0,0,0,width,40,7,5)
  for(let j=0;j<15;j++){
   const cx=-(width/2)+17+j*15
   box(face,rubber,cx,0,k*4,9,28,3,1).rotation.z=-.62
   box(face,edge,cx+3,0,k*5,1.7,26,2).rotation.z=-.62
  }
  for(const q of sides)disc(face,silver,(width/2-6)*q,0,k*5,2.1,2,'z',9)
  heatsink(belly,-107,43,k*124,94,26,12)
  box(skin,black,-221,80,k*52.5,24,37,18,3)
  for(const a of [-189,-144,-86,-41,18,78])disc(skin,silver,a,107,k*104,2,2,'y',8)
  const board=group(belly,'',8,41,k*132)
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
 // Position reconstructed from the marked folded overhead view, independent of the roll shaft.
 const x=0
 const dome=group(big,'Dome',189,73,104)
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
 const cradle=group(big,'RollStand')
 deck(cradle,black,x,8,9,132,12,93)
 deck(cradle,anodized,x,14,8,120,4,87)
 for(const k of sides){
  box(cradle,carbon,x+k*43,28,0,18,45,73,5)
  box(cradle,edge,x+k*43,29,37,14,31,4,2)
  disc(cradle,black,x+k*44,52,0,34,24,'x')
  disc(cradle,steel,x+k*56,52,0,29,3,'x')
  disc(cradle,edge,x+k*59,52,0,22,4,'x')
  for(let j=0;j<8;j++)disc(cradle,silver,x+k*62,52+19*cos(j*PI/4),19*sin(j*PI/4),1.7,2,'x',7)
  rod(dome,edge,[k*14-35,-67,-56],[k*14-22,-18,-18],5)
  disc(dome,edge,k*14-22,-19,-18,6,3,'y')
 }
 // Concentric roll shaft, front output and secondary yaw bearing are separate parts.
 const roll=group(big,'Roll',x,52,0)
 const outputX=176
 const lever=group(roll,'OutputYoke',outputX,0,0)
 ring(roll,edge,46,0,0,16,5,180,'x')
 for(const a of [77,105])ring(roll,steel,a,0,0,22,6,6,'x')
 // F254/F885: motor and shaft are parallel to X. In this plane local +u
 // points towards -Z, +v up. Pulley proportions are a visual fit only.
 const transmission=group(big,'TdtRollTransmission',119,52,0)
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
 const output=group(roll,'TdtRollOutput',transmission.position.x,0,0)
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
 wire(yaw,black,[[28,10,34],[26,9,24],[28,12,15],[33,23,13],[31,48,16],
   [11,67,18],[-18,78,23],[-29,93,30],[-16,100,36],[0,100,36]],3.6)
 disc(yaw,edge,0,100,34,7,7,'z')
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
 wire(neck,black,[[-19,4,26],[-42,16,43],[-42,64,48],[-44,103,47],[-18,113,30]],3.5)
 wire(neck,steel,[[-19,1,39],[-38,54,45],[-26,87,44]],2)
 wire(neck,black,[[-14,0,-13],[-36,45,-27],[-26,98,-28]],4)
 const pitch=group(yaw,'Pitch',0,100,0)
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
  if(s>0)wire(pitch,black,[[-3,-22,s*34],[-29,-31,s*44],[-59,2,s*40],[-48,26,s*34]],3)
 }
 camera(pitch,101,-29,0,11)
 box(pitch,steel,121,-29,0,8,32,37,3)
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
  yaw.rotation.y=(a*split+.29*sin(t*turn/1.8))*track-deg*3*smooth((f-.22)/.78)
  pitch.rotation.z=-deg*10+Math.max(0,Math.min(45*deg,e+.29*scan))*track+deg*smooth((f-.65)/.35)
  lower.rotation.z=upper.rotation.z=pitch.rotation.z
  link.rotation.z=-pitch.rotation.z
  roll.rotation.x=-(PI/2)*smooth(progress)+.18*sin(t*turn/1.8)*track
  input.rotation.x=roll.rotation.x*input.userData.rollRatio
  wheels.forEach((o,i)=>o.rotation.z=w[i])
 }
}
export const njArm=128
function njust(root,b){
 deck(b,carbon,0,0,0,313,90,293,63)
 deck(b,black,0,-46,0,320,6,288,61)
 drive(b,red,'3',191,-4,181)
 for(const s of sides){
  box(b,yellow,0,52,159*s,115,5,22)
  box(b,carbon,0,56,150*s,90,4,32)
  for(const k of sides)disc(b,silver,k*51,55,s*161,2.3,3,'y')
  deck(b,black,-89,52,63*s,125,16,111)
  cover(b,-92,62,65*s,109,93)
  for(const k of sides){
   box(b,black,80*k,26,128*s,28,43,13,3)
   for(let j=0;j<3;j++)disc(b,silver,k*(70+10*j),36,s*136,2.4,3,'z',6)
  }
  heatsink(b,116,49,67*s,60,13,74)
  for(let i=-2;i<=2;i++){
   disc(b,cream,i*36,-58,84*s,14,22)
   disc(b,steel,i*36,-58,84*s,5,32)
  }
  box(b,red,0,-49,s*36,118,3,6)
 }
 const corners=[]
 for(const s of sides)for(const k of sides){
  const idx=corners.length
  const pivot=group(b,'Shoulder'+idx,s*99,14,k*99)
  pivot.rotation.y=-atan2(k,s)
  const fork=group(pivot,'Fork'+idx)
  hub(pivot,0,0,0,32,71)
  disc(pivot,edge,0,0,39,19,8)
  const arms=[]
  for(const h of [-20,20]){
   const arm=group(pivot,'Bar'+idx+(h>0?'Top':'Bottom'),0,h)
   arms.push(arm)
   for(const q of sides){
    plate(arm,carbon,njArm/2,0,29*q,oct(njArm/2+10,11,7),8,[[-33,0,6],[0,0,6],[33,0,6]])
    for(const x of [0,njArm]){
     disc(arm,edge,x,0,33*q,10,6)
     disc(arm,silver,x,0,37*q,4,3,'z',6)
    }
   }
   rod(arm,edge,[44,0,-30],[44,0,30],4)
  }
  box(fork,black,0,0,0,44,58,51,5)
  disc(fork,steel,21,0,0,30,12,'x')
  const mount=group(fork,'WheelBase'+idx,48)
  mount.rotation.y=PI/2
  const tyre=wheel(mount,'Omni'+idx,65,43)
  ring(tyre,yellow,0,0,22,39,3,4)
  for(const q of sides){
   box(fork,carbon,42,-5,77*q,100,21,7,3)
   rod(fork,edge,[0,-4,29*q],[4,-4,q*79],6)
   box(fork,black,91,-5,q*54,9,21,54,2).rotation.y=q*.39
   disc(fork,silver,33,6,q*77,3.6,3,'y',6)
  }
  box(fork,black,101,-5,0,10,21,66)
  corners.push({s,k,fork,tyre,arms})
 }
 // Centre bearing on the original chassis. The optical frame and trunnions have
 // their own group, separate from the light bar, aft enclosures and fixed deck.
 pivot(b,0,61,0,75,18)
 const yaw=group(b,'Yaw',0,71)
 const head=group(yaw,'HeadFrame')
 // Keep the large deck. F195 and F226 show relatively small and offset front apertures.
 pivot(head,0,6,0,76,12)
 ring(head,edge,0,13,0,68,4,4,'y')
 deck(head,black,18,22,0,188,6,253,29)
 for(const s of sides){
  const side=group(head,'',0,0,s*73-6)
  plate(side,carbon,0,0,0,[[-69,19],[84,19],[88,28],[68,43],[55,65],[42,73],[24,70],[-11,44],[-60,38]],4,
    [[-42,29,7],[-18,30,8],[7,37,8],[43,55,14],[68,29,5]])
  for(const x of [-55,-21,12,72])disc(side,silver,x,24,s*2,1.7,3,'z',8)
  hub(head,43,56,s*64-6,17,15)
  ring(head,steel,43,56,s*73-6,15,2,3)
  for(let j=0;j<6;j++)disc(head,silver,43+12*cos(j*PI/3),56+12*sin(j*PI/3),s*76-6,1.4,2,'z',7)
  deck(head,edge,-14,27,s*104,98,4,39,5)
  wire(head,black,[[-54,26,s*73],[-61,41,s*83],[-12,55,s*83],[22,53,s*75]],2)
 }
 // Separate lateral ends. A small opening and fasteners remain visible below the left cage.
 for(const s of sides){
  const wing=group(head,'',45,32,112*s-11)
  box(wing,black,0,0,0,93,33,38,4)
  plate(wing,carbon,48,0,0,oct(21,19,4),4,[[-2,-3,7]]).rotation.y=PI/2
  for(const q of sides){
   disc(wing,steel,51,13,q*15,1.9,3,'x',8)
   box(wing,edge,-15,-14,q*17,52,4,4,1)
  }
  for(let j=0;j<5;j++)box(wing,edge,-31+13*j,3,20*s,5,17,3).rotation.z=-.4
  if(s<0){
   box(wing,black,14,1,22*s,55,29,13,2).rotation.x=.39
   wire(wing,black,[[-34,2,-15],[-50,-3,-19],[-48,-12,0],[8,-7,18]],3)
  }
 }
 // The front photo places the optical axis about 58 px from the bore on a 390 px track.
 const optic=group(head,'OpticFrame',139,71.5,53)
 plate(optic,carbon,-5,19.5,0,oct(42,20,2),2,[-36,-21,-6,9,24].map(x=>[x,0,5.5])).rotation.x=PI/2
 deck(optic,black,-5,-21,0,84,2,40,2)
 for(const k of sides){
  plate(optic,carbon,0,0,k*19,[[-47,-21],[36,-21],[36,19],[29,19],[29,-16],[-41,-16],[-41,19],[-47,19]],1.7)
  rod(optic,edge,[30,18,k*18],[14,-17,k*18],1.4)
  disc(optic,silver,35,-.5,k*19,1,40,'y',8)
  box(optic,black,-36,-32,k*16,18,23,4)
  for(const x of [-41,31])disc(optic,steel,x,20.5,k*15,1.6,1,'y',8)
 }
 box(optic,black,-15,-1,0,49,30,29,3)
 disc(optic,edge,15,-3,0,15,18,'x')
 ring(optic,black,25,-3,0,14,4,13,'x')
 ring(optic,steel,31,-3,0,13,1,2,'x')
 disc(optic,rubber,30,-3,0,11.5,1,'x')
 disc(optic,glass,31,-3,0,6.2,1,'x')
 disc(optic,ice,32,-1,2,1,1,'x')
 wire(head,black,[[96,53,63],[82,40,73],[10,47,84],[-55,55,84],[-85,52,48]],2.6)
 const status=group(head,'HeadStatus',103,11,-13)
 box(status,black,0,0,0,18,20,50,2)
 for(let j=-2;j<=2;j++){
  box(status,j%2?green:blue,10,4*j,0,2,2,10)
  box(status,j%2?steel:blue,10,4*j,20,2,2,5)
  box(status,ice,10,4*j,-6,2,3,2)
 }
 // F000, F945 and F1244. The full lamp is parallel to the barrel on local -Z.
 const rear=group(yaw,'RearElectronics')
 cassette(rear,-116,42,44,98,56,111)
 cassette(rear,-108,43,-58,92,53,79)
 deck(rear,carbon,-111,74,44,106,4,113)
 for(const k of sides){
  rod(rear,edge,[-84,18,k*87],[-164,38,k*115],5)
  box(rear,black,-149,42,k*52.5,21,27,16,2)
  wire(rear,black,[[-121,71,k*22],[-83,82,k*25],[-55,74,k*35],[-39,62,k*45]],3)
 }
 lightBar(yaw,red,-12,44,-166,PI,-.40)
 for(const k of sides){
  box(yaw,edge,-12+k*52.5,30,-128,15,16,60,3)
  disc(yaw,steel,-12+k*52.5,39,-128,3,3,'y')
 }
 const pitch=group(head,'Pitch',43,56,-6)
 // Low centre body and two flat drive discs visible on either side of the yellow upper plate.
 plate(pitch,steel,0,0,0,[[-66,-8],[-35,-23],[43,-23],[59,-13],[59,13],[48,24],[-48,24],[-66,15]],55)
 deck(pitch,black,4,-22,0,70,4,56)
 for(const k of sides){
  const drive=group(pitch,'Drive'+(k>0?'Right':'Left'),6,0,38*k)
  disc(drive,steel,0,0,0,25,39,'y',32)
  ring(drive,black,0,-16,0,25.5,3,4,'y')
  disc(drive,silver,0,20,0,22,2,'y',32)
  disc(drive,edge,0,22,0,12,3,'y')
  disc(drive,silver,0,24,0,6,3,'y')
  for(let j=0;j<6;j++)disc(drive,black,17*cos(j*PI/3),22,17*sin(j*PI/3),1.8,2,'y',8)
  box(pitch,edge,-36,6,k*29,32,31,9,3)
 }
 const tube=group(pitch,'Shroud',0,11,0)
 speed17(tube,134,0,0)
 for(const k of sides){
  disc(tube,steel,54,0,21*k,15,7,'z')
  disc(tube,black,54,0,25*k,10,3,'z')
  for(const q of sides)disc(tube,silver,54,10*q,25*k,1.8,2,'z',8)
 }
 // Plate cutout and connector are visible from above at 41.509 s.
 plate(pitch,yellow,-18,26,0,[[-46,-20],[-20,-20],[-20,-24],[41,-24],[46,-17],[46,16],[34,23],[-46,23]],4,
  [[-39,-14,2],[-12,-15,2],[23,-16,2],[28,16,2],[-39,17,2]]).rotation.x=PI/2
 box(pitch,black,-41,28,0,39,2,21)
 for(let j=0;j<4;j++)box(pitch,j?steel:blue,-56+8*j,30,0,4,3,15)
 wire(pitch,black,[[-49,22,20],[-27,33,39],[5,21,57],[23,1,55]],1.7)
 for(const [j,m] of [black,yellow,copper].entries()){
  wire(pitch,m,[[-27,21,-24],[-10,34-j*4,-38],[14,34-j*4,-52],[32,18-j*3,-67],[38,-1-j*3,-53],[49,-3-j*3,-27]],1.4)
 }
 // A short parallel linkage carries the slender raised sight. Its offset is independent of the camera.
 const scope=group(pitch,'Sight')
 deck(scope,black,-1,-vt03Lens[1]-1.5,0,85,3,41,3)
 populateVT03(group(scope,'VT03',40.5-vt03Lens[0],-vt03Lens[1],0))
 const rods=[],linkLength=39,rootZ=-26
 for(const x of [78,118]){
  disc(tube,black,x,-4,-22,7,8,'z')
  const link=group(pitch,x===78?'SightRear':'SightFront',x,7,rootZ)
  plate(link,silver,0,0,0,[[-5,0],[-3,20],[-7,33],[-6,39],[6,39],[5,35],[3,17],[5,0]],5)
  plate(link,steel,0,0,0,[[-4,0],[4,0],[4,15],[7,32],[4,39],[-4,39],[-1,31],[-3,18]],4,[[0,10,1.5],[1,20,1.5]]).rotation.y=PI/2
  for(const y of [0,linkLength]){
   disc(link,edge,0,y,0,6,9,'x')
   disc(link,silver,0,y,0,3,10,'x')
  }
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
