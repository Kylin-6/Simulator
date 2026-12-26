import * as T from 'three'
import {PI,turn,sides,sin,cos,atan2,hypot,black,carbon,edge,silver,steel,white,rubber,cream,orange,yellow,glass,copper,blue,red,green,ice,
group,geo,box,disc,ring,rod,wire,oct,plate,panel,bolt,hub,armor,lightBar,camera,barrel,wheel,shield,rig,batch} from './parts.mjs'
import fit from './fit.json' with {type:'json'}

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
 // The overhanging rear shell stays on the large yaw bearing throughout roll.
 // A separate collar carries the small yaw axis at the front of the shaft.
 plate(big,black,0,1,0,[[-170,-93],[-150,-112],[149,-112],[170,-91],[170,59],[132,59],[120,41],[46,41],[22,112],[-150,112],[-170,93]],9).rotation.x=-PI/2
 // The rear load bay and electronics share a chamfered shell, independently of the roll cradle.
 const back=group(big,'RearBay')
 // Main shell. The long bearing is carried by the centre of the yaw platform.
 // Cross sections are in X,Z; the lower storey straddles the bearing tunnel.
 const skin=group(back,'Hull')
 const roof=group(skin,'Roof')
 const outline=[[-225,-166],[-187,-208],[77,-208],[111,-172],[111,172],[77,208],[-187,208],[-225,166]]
 const layer=(g,m,y,t,points)=>plate(g,m,0,y,0,points.map(([x,z])=>[x,-z]),t).rotation.x=-PI/2
 layer(roof,black,103,6,outline)
 layer(skin,carbon,94,12,outline)
 layer(skin,black,74,29,[[-225,-166],[-187,-208],[77,-208],[111,-172],[111,-50],[-73,-50],[-73,50],[111,50],[111,172],[77,208],[-187,208],[-225,166]])
 const belly=group(back,'ElectricalBay')
 deck(belly,black,-125,35,0,102,53,214,24)
 deck(belly,edge,-125,10,0,101,5,215,24)
 for(const k of sides){
  deck(belly,carbon,-20,40,89*k,254,43,73,15)
  deck(belly,black,-20,22,89*k,254,6,75,14)
  deck(belly,edge,-19,58,89*k,259,5,74,16)
  const face=group(skin,'',-54,82,k*207)
  const width=253
  panel(face,black,0,0,0,width,40,7,5)
  for(let j=0;j<15;j++){
   const cx=-(width/2)+17+j*15
   box(face,rubber,cx,0,k*4,9,28,3,1).rotation.z=-.62
   box(face,edge,cx+3,0,k*5,1.7,26,2).rotation.z=-.62
  }
  for(const q of sides)disc(face,silver,(width/2-6)*q,0,k*5,2.1,2,'z',9)
  heatsink(belly,-107,43,k*124,94,26,12)
  box(skin,black,-221,80,k*52.5,24,37,18,3)
  for(const a of [-189,-144,-86,-41,18,78])disc(skin,silver,a,107,k*104,2,2,'y',8)
  for(let j=0;j<6;j++)box(skin,edge,-165+j*13,106,k*170,5,1,29).rotation.y=-.43
  const board=group(belly,'',8,41,k*132)
  panel(board,black,0,0,0,121,43,9,5)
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
 deck(cradle,edge,x,14,8,120,4,87)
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
 disc(roll,edge,77,0,0,16,154,'x')
 for(const a of [77,105,126])ring(roll,steel,a,0,0,22,6,6,'x')
 for(const a of [outputX-30,outputX+30]){
  disc(lever,black,a-outputX,0,0,28,10,'x')
  disc(lever,edge,a-outputX,0,0,21,12,'x')
  for(let j=0;j<6;j++)disc(lever,silver,a-outputX+7,16*cos(j*PI/3),16*sin(j*PI/3),2,2,'x',8)
 }
 box(lever,black,0,11,0,51,45,64,6)
 pivot(lever,0,35,0,40,20)
 const yaw=group(roll,'TrimYaw',outputX,46,0)
 deck(yaw,black,0,3,0,90,9,82)
 for(const z of [32,47]){
  plate(yaw,carbon,0,0,z,[[-35,0],[26,0],[29,28],[14,66],[26,103],[9,127],[-24,123],[-32,90],[-27,61],[-42,32]],6,
   [[-6,22,12],[-12,49,9],[-6,75,8],[-3,99,12]])
  for(const k of sides)rod(yaw,edge,[k*22,10,z],[k*15,93,z],3)
 }
 hub(yaw,-3,34,41,25,21)
 hub(yaw,0,100,42,28,24)
 for(const q of [0,1]){
  wire(yaw,black,[[-17+q*12,3,19],[-43-q*9,16,28],[-48-q*5,81,34],[-32,119,37+q*7],[-5,127,23]],4)
  box(yaw,green,13,59+q*17,51,8,3,2)
 }
 wire(yaw,black,[[-19,-8,26],[-46,16,45],[-52,64,47],[-51,103,47],[-18,113,30]],4)
 wire(yaw,steel,[[-19,1,39],[-38,54,45],[-26,87,44]],2)
 wire(yaw,black,[[-14,0,-13],[-36,45,-27],[-26,98,-28]],4)
 const pitch=group(yaw,'Pitch',0,100,0)
 panel(pitch,black,-7,4,0,86,73,62,12)
 plate(pitch,carbon,0,0,0,[[-51,20],[-40,55],[-27,66],[12,65],[27,54],[36,24],[18,14],[-45,12]],56)
 deck(pitch,edge,-6,66,0,48,3,55)
 for(const s of sides){
  disc(pitch,black,36,13,s*19,19,17)
  disc(pitch,steel,36,13,s*20,16,14)
  for(let k=0;k<6;k++)disc(pitch,black,36+9*cos(k*PI/3),13+9*sin(k*PI/3),s*28,2,4)
 }
 for(const s of sides){
  for(const j of [-1,1])bolt(pitch,-16+j*26,21,s*35)
  box(pitch,edge,-15,15,35*s,53,19,3,1)
  for(let i=0;i<5;i++)box(pitch,black,-34+i*9,15,37*s,4,14,1).rotation.z=-.42
  wire(pitch,black,[[-3,-22,s*34],[-29,-31,s*44],[-59,2,s*40],[-48,26,s*34]],3)
 }
 camera(pitch,101,-29,0,11)
 box(pitch,steel,121,-29,0,8,32,37,3)
 barrel(pitch,38,10,0,112)
 for(const s of sides){
  const z=s*25
  plate(pitch,carbon,0,0,z,[[-38,12],[33,34],[53,10],[137,7],[137,-43],[23,-45],[-39,-21]],4,
    [[-23,7,8],[24,-12,9],[49,-22,9],[74,-22,10],[100,-22,10],[124,-22,6]])
  for(const x of [37,64,91,118])rod(pitch,edge,[x,-39,z],[x+16,-6,z],2.3)
  for(const x of [12,46,131])bolt(pitch,x,-39,z+s*3)
  box(pitch,blue,66,11,s*24,11,4,3)
  box(pitch,green,12,-10,s*31,8,5,2)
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
  pitch.rotation.z=-deg*19+(e+.29*scan)*track+deg*10*smooth((f-.65)/.35)
  roll.rotation.x=-(PI/2)*smooth(progress)+.18*sin(t*turn/1.8)*track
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
 // The outer shroud and the visible aperture are separate. Keep the inner circle dark.
 const tube=group(pitch,'Shroud',0,11,0)
 panel(tube,black,90,0,0,88,31,35,4)
 deck(tube,edge,91,15,0,68,2,26,3)
 box(tube,black,85,18,0,31,4,13,1)
 ring(tube,black,134,0,0,13,4,3,'x')
 const bore=new T.MeshStandardMaterial({name:'Bore',color:0x020204,roughness:1,metalness:0})
 disc(tube,bore,134.3,0,0,9,1,'x')
 box(tube,black,88,-17,0,76,9,30,3)
 box(tube,steel,124,-17,-3,2,4,8,1)
 for(const k of sides){
  box(tube,edge,106,0,18*k,46,9,1)
  for(let j=0;j<9;j++)box(tube,copper,87+5*j,0,18.6*k,3,6,1)
  for(const x of [65,129])disc(tube,silver,x,0,19*k,1.3,1,'z',8)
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
 deck(scope,black,-1,-13,0,85,3,41,3)
 box(scope,black,0,0,0,78,23,35,3)
 box(scope,edge,38,0,0,3,22,35,2)
 box(scope,glass,40,0,0,1,15,26,1)
 for(const s of sides)for(let j=0;j<5;j++)box(scope,edge,-29+7*j,0,s*17.5,2,9,1)
 for(let j=0;j<5;j++)box(scope,edge,-25+7*j,11,0,3,1.5,28)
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
  const angle=-PI/2+(PI/2+Math.asin((-8-rootZ)/linkLength))*(sight??1)*(1-f)
  for(const o of rods)o.rotation.x=angle
  scope.position.set(98,20+linkLength*cos(angle),rootZ+linkLength*sin(angle))
 }
}
export function build(index){
 const info=data[index],{root,body}=rig(info.key.toUpperCase())
 const update=[ecust,tdt,njust][index](root,body)
 batch(root)
 function pose({fold=0,yaw=0,pitch=0,special=0,spin=[0,0,0,0],sight,suspension}={}){
  update({f:clamp(fold),a:yaw,e:pitch,t:special,wheels:spin,sight,suspension})
  root.updateMatrixWorld(true)
 }
 pose()
 return {info,root,body,pose}
}
