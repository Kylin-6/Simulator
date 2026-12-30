// Large yaw in the photographs on pp. 27, 35 of the Taurus report.
// X points forward. Y is relative to the lower pitch axis. -Z is vehicle left.
import {group,lightBar,disc,box,panel,ring,rod,wire,oct,sides,PI,turn,black,carbon,edge,steel,silver,rubber,white,blue,yellow} from '../tunnel_trio/parts.mjs'
import {profile} from './fabrication.mjs'
import {CatmullRomCurve3,TubeGeometry,Vector3} from 'three'
import {geo} from '../tunnel_trio/parts.mjs'

const flat=(p,m,x,y,z,w,d,h,c=4)=>panel(p,m,x,y,z,w,d,h,c).rotateX(PI/2)
const skin=(p,m,y,d,pts,holes=[],r=3)=>profile(p,m,0,y,0,pts,d,holes,r).rotateX(PI/2)
const slot=(x,z,a,b,c=2)=>oct(a,b,c).map(([u,v])=>[x+u,z+v])
function screw(p,x,y,z,r=2.4){
  disc(p,steel,x,y+.7,z,r,1.5,'y',9)
  disc(p,black,x,y+1.55,z,r*.51,.38,'y',6)
}
export function taurusLink(hinge,s,h){
  const z=46*s
  // Two continuous webs join the bearing bosses. Leave solid lands at the
  // drive pin and the two saddle attachments on the feed side.
  profile(hinge,carbon,0,0,z,[[-21,-7],[-7,-14],[7,-13],[14,-4],[13,8],
    [1,37],[-5,63],[-6,84],[1,102],[14,h-7],[15,h+6],[6,h+15],
    [-9,h+15],[-32,h-3],[-38,91],[-39,62],[-35,38],[-25,15]],7,
    [[[-17,20],[1,17],[-6,35],[-23,48]],
     [[-28,57],[-10,44],[-12,73],[-29,89]],
     [[-26,96],[-12,82],[-5,102],[-16,110]]],3)
  profile(hinge,edge,0,0,z+4*s,[[-24,17],[-20,17],[-30,48],[-32,86],
    [-27,112],[-31,111],[-36,87],[-36,60],[-33,39]],1,[],1)
  if(s<0)for(const y of [h*.29,h*.7]){
    // Clamp lands at the inboard tangent of each FeedSpine collar.
    box(hinge,edge,-18,y,-57,16,6,15,1)
    disc(hinge,steel,-24,y,-64,2.3,2,'z',6)
  }
  for(const y of [0,h]){
    const r=y?16:14
    ring(hinge,edge,0,y,z+6*s,r,3,3,'z',32)
    ring(hinge,steel,0,y,z+8*s,r-1,1.2,1,'z',32)
  }
  for(const [x,y] of [[-17,8],[-34,64],[-24,111]])
    disc(hinge,steel,x,y,z+4*s,2.4,2,'z',6)
}

// Fixed lower fork and self-levelling upper fork. Keep the tie at z=65
// outside both bearing seats, with only the journal crossing the gap.
export function taurusFork(az,level,hx,mount){
  const foot=group(az,'',hx,mount,0)
  for(const upper of [false,true]){
    const p=upper?level:foot
    for(const side of sides){
      const z=side>0?57:-35
      const plate=upper
        ?[[-39,-8],[-28,-12],[4,-12],[12,-5],[12,5],[5,12],[-13,12],[-39,7]]
        :[[-47,-20],[20,-20],[19,-11],[9,9],[1,13],[-26,11],[-45,-7]]
      const cut=upper?[[-23,-4],[-12,-6],[-12,6],[-23,4]]
        :[[-31,-12],[-13,-12],[-15,3],[-23,3]]
      profile(p,edge,0,0,z,plate,4,[cut],2)
      ring(p,steel,0,0,z+side*2,11,2,1,'z',28)
      if(!upper){
        box(p,black,-13,-20,z,70,5,10,1)
        for(const x of [-42,16])disc(p,steel,x,-17,z,2.5,2,'y',6)
      }
    }
    disc(p,steel,-25,0,60,5,7,'z',20)
    disc(p,black,0,0,54,7,6,'z',20)
    disc(p,steel,0,0,60,4,3,'z',6)
  }
  // Motor end bells bolt to the rear of the fork, behind the swept crank.
  for(const side of sides){
    const z=side>0?57:-35
    const inner=side>0?24:-14
    for(const y of [-10,6]){
      disc(foot,edge,-66,y,(z+inner)/2,3.5,Math.abs(z-inner),'z',12)
      disc(foot,steel,-66,y,z+side*2,2,2,'z',6)
    }
    profile(foot,carbon,0,0,z,[[-71,-16],[-35,-19],[-35,-4],[-59,10],[-71,10]],4,
      [[[-60,-10],[-46,-12],[-46,-7],[-60,1]]],2)
  }
}

export function taurusHarness(tie,az,level,hx,mount,h){
  profile(tie,edge,0,0,0,[[-11,-5],[-4,-10],[5,-10],[11,-4],[11,h+5],
    [4,h+10],[-5,h+10],[-11,h+4]],7,[slot(0,24,5,10,2),slot(0,h/2,5,15,2),slot(0,h-24,5,10,2)],3)
  for(const y of [0,h]){
    disc(tie,black,0,y,0,10.5,12,'z',24)
    ring(tie,steel,0,y,6,9,2,2,'z',24)
    disc(tie,silver,0,y,7,4,2,'z',6)
  }
  // XT30 and CAN share one jacket on the opposite side from FeedSpine. Each end
  // bends into the tie pivot so the stationary plugs stay level in the GLB.
  const loom=group(tie,'TaurusSleeves')
  const path=new CatmullRomCurve3([[0,0,18.6],[0,1,24],[0,7,26],[0,22,26],[0,h/2,23.5],
    [0,h-22,26],[0,h-7,26],[0,h-1,24],[0,h,18.6]].map(v=>new Vector3(...v)))
  geo(loom,rubber,new TubeGeometry(path,64,5,12))
  for(const y of [14,h-14])disc(loom,black,0,y,26.65,5.55,7,'y',16)
  for(const y of [39,h-39]){
    box(loom,black,0,y,11,18,6,16,1)
    box(loom,edge,0,y,23,19,5,12,2)
    for(const x of sides)disc(loom,steel,x*7,y,29,1.6,1,'z',6)
  }
  for(const upper of [false,true]){
    const end=group(upper?level:az,upper?'TaurusUpperPlug':'TaurusLowerPlug',
      (upper?0:hx)-25,upper?0:mount,65)
    disc(end,black,0,0,12.5,7,8.5,'z',16)
    ring(end,edge,0,0,16,7.4,1.2,2,'z',16)
    box(end,carbon,21,0,8,17,20,3,1)
    box(end,edge,27,upper?8:0,5,4,4,6,1)
    for(const [power,y,r] of [[true,5,3.4],[false,-5,2.5]]){
      wire(end,rubber,[[0,0,12],[5,y,12],[10,y,12],[15,y,12]],r)
      disc(end,edge,12,y,12,r+.6,4,'x',12)
      box(end,power?yellow:black,19,y,12,10,power?8:7,9,1)
      box(end,black,26,y,12,5,9,10,1)
      box(end,power?black:steel,20,y,16.6,2,5,1)
    }
  }
}

// Report pp. 14–18 and final revision p. 27. The offsets here are fitted
// to the model, in mm. Both drives work in the plane normal to the pitch axis.
function actuator(p,x,y,r,inset=0){
  const motor=group(p,'',x,y,0)
  disc(motor,black,0,0,inset/2,r,36-inset,'z',36)
  for(const s of sides){
    const end=group(motor,'',0,0,s<0?inset:0)
    disc(end,edge,0,0,s*18,r-.5,3,'z',32)
    ring(end,steel,0,0,s*20,r-2,1.4,1,'z',32)
    disc(end,black,0,0,s*21,r*.55,3,'z',24)
    for(let i=0;i<6;i++)disc(end,silver,(r-5)*Math.cos(i*PI/3),(r-5)*Math.sin(i*PI/3),s*20,1.25,2,'z',6)
    panel(end,carbon,0,-2,s*23,2*r,2*r-3,3,5)
  }
  disc(motor,steel,0,0,26,5,6,'z',16)
}
function lever(p,len,z,width,depth,mat){
  const r=width/2
  const body=group(p,'',0,0,z)
  if(len<0)body.rotation.z=PI
  const l=Math.abs(len)
  profile(body,mat,0,0,0,[[-r,-.5*r],[-.5*r,-r],[r,-r],[l*.5,-r*.66],
    [l-r,-r],[l+r*.5,-r],[l+r,-r*.5],[l+r,r*.5],[l+r*.5,r],
    [l-r,r],[l*.5,r*.66],[r,r],[-.5*r,r],[-r,r*.5]],depth,
    l>25?[slot(l/2,0,(l-14)/2,1,.5)]:[],1)
  for(const x of [0,l]){
    ring(body,black,x,0,depth/2,r,1.2,1,'z',18)
    disc(body,silver,x,0,depth/2+.6,r*.51,1.5,'z',6)
  }
}
export function taurusPitch(az,hinge,level,head,hx,mount,poses){
  const base=group(az,'TaurusLiftMotor',hx-57,mount-2,0)
  actuator(base,0,0,17,10)
  const crank=group(base,'TaurusLiftCrank'),rodLink=group(base,'TaurusLiftRod')
  const radius=16.5,length=Math.hypot(45,15)-radius
  lever(crank,radius,28,9,4,edge)
  lever(rodLink,length,36,8,4,steel)
  disc(crank,black,radius,0,32,3,6,'z',16)
  disc(hinge,edge,-12,13,40,4,7,'z',16)
  ring(hinge,steel,-12,13,50,5,1.4,2,'z',24)
  disc(hinge,black,-12,13,51,3,2,'z',6)
  poses.push(()=>{
    const a=hinge.rotation.z,c=Math.cos(a),s=Math.sin(a)
    const x=57-12*c-13*s,y=2+13*c-12*s,d=Math.hypot(x,y)
    const b=Math.atan2(y,x)-Math.acos(Math.min(1,(d*d+radius*radius-length*length)/(2*d*radius)))
    crank.rotation.z=b
    rodLink.position.set(radius*Math.cos(b),radius*Math.sin(b),0)
    rodLink.rotation.z=Math.atan2(y-rodLink.position.y,x-rodLink.position.x)
  })
  // The final small pitch uses a balanced, two-ended mount and a link.
  const upper=group(level,'TaurusPitchMotor',-33,0,0)
  actuator(upper,0,0,14.5)
  for(const s of sides){
    panel(upper,edge,0,-6,s*23,18,8,3,3)
    // Standoffs are aft of the upper crank and its moving coupler.
    const end=s>0?55:-33
    disc(upper,black,-1,-5,(s*24+end)/2,3,Math.abs(end)-24,'z',12)
  }
  const input=group(upper,'TaurusPitchCrank')
  const output=group(head,'TaurusPitchOutput')
  const link=group(output,'TaurusPitchRod',0,12,0)
  for(const node of [input,output]){
    const horn=group(node);horn.rotation.z=PI/2
    lever(horn,12,25,8,3,edge)
    disc(horn,steel,12,0,28,2.5,5,'z',12)
  }
  disc(upper,black,0,0,24,4,4,'z',16)
  disc(output,steel,0,0,30,5,20,'z',20)
  ring(output,edge,0,0,33,9,3,3,'z',24)
  lever(link,-33,30,7,3,steel)
  poses.push(()=>{input.rotation.z=head.rotation.z;link.rotation.z=-head.rotation.z})
}

export function taurusYaw(p,m,sentry){
  if(m.regional){
    // STEP 5, end caps 282 / 289 in the chassis frame. The face points
    // equally forward and up. Convert from the two diagonals of the end caps.
    const rise=6.118,depth=223.957
    return lightBar(p,blue,(depth-rise)/Math.SQRT2,(rise+depth)/Math.SQRT2-110.5,0,PI/2,-PI/4)
  }
  foundation(p,m,sentry)
  computer(m.national?group(p,'TaurusComputer'):p,sentry||m.national)
  electronics(p,sentry)
  rightWing(p,sentry)
  return lampBrackets(p,sentry)
}

// The quick-release photo shows a thin curved nose, a straight light bracket,
// and separate flat-sided boxes on top. Only the under-deck bearing is round.
function foundation(p,m,sentry){
  const radius=Math.hypot(m.axle,m.track)
  const edgeZ=Math.sqrt(radius**2-128**2)
  const perimeter=[[-186,-129],[-151,-163],[-115,-183],[125,-183],[157,-151],[157,-103],
    [172,-90],[188,-63],[197,-34],[200,0],[197,35],[184,71],[168,94],
    ...(sentry?[[184,135],[164,166],[117,188]]:[[156,163],[107,201]]),
    [26,213],[-103,213],[-128,edgeZ],[-185,161]]
  const opening=[[-50,-41],[-30,-83],[1,-96],[120,-96],[153,-77],[158,-53],
    [158,54],[143,88],[121,95],[-26,95],[-50,66]]
  const cuts=[opening]
  for(const s of sides){
    const side=pts=>pts.map(([x,z])=>[x,s*z])
    cuts.push(side([[160,20],[188,20],[180,55],[166,72]]),
      side([[-177,71],[-153,98],[-150,131],[-175,119]]))
    for(const x of [116,129,142])cuts.push(slot(x,102*s,3,4.6,1))
  }
  skin(p,black,-3.5,4.5,perimeter,cuts,3)
  for(const x of [-13,15]){
    flat(p,edge,179,-.7,x,26,8,1.2,2)
    screw(p,186,-.1,x,2)
  }
  // Cross member underneath the front pivot. It meets the bearing seat
  // on the centreline and is relieved under the two swinging arms.
  skin(p,carbon,-9,7,[[-79,-69],[-18,-79],[-8,-70],[-6,-64],[-2,-27],
     [140,-27],[157,-58],[170,-53],[170,53],[155,62],[140,27],[84,27],[77,22],[32,22],[26,27],
     [-2,27],[-6,65],[-18,86],[-65,66]],[],4)
  for(const s of sides){
    for(const [x,z] of [[-160,73],[-161,116],[-52,113],[45,124],[148,112],[179,49]]){
      if(sentry&&x===148&&s===1)continue
      screw(p,x,-1.25,z*s)
    }
    wire(p,rubber,[[150,-1,s*54],[153,3,s*85],[124,3,s*102],[76,6,s*107]],3)
    for(const [x,z] of [[149,91],[141,98]])box(p,edge,x,4,z*s,4,6,9,1).rotation.y=.5*s
  }
}
function lampBrackets(p,sentry,span=103){
  // Positive Z points to the robot's right. The infantry looks rearward.
  const bracket=group(p,'',sentry?0:-203,31,sentry?-207:0)
  bracket.rotation.y=sentry?PI:-PI/2
  for(const s of sides){
    const bracketSide=group(bracket,'',s*span,0,0)
    bracketSide.rotation.y=PI/2
    profile(bracketSide,edge,0,0,0,[[9,-7],[14,-21],[24,-37],[49,-37],[49,-32],
      [34,-28],[20,-7],[20,11],[11,13]],5,[[[19,-21],[30,-30],[24,-30]]],2)
    box(bracket,black,s*span,1,-15,15,20,8,2)
    disc(bracket,steel,s*span,-34,-39,3,6,'y',8)
  }
  return lightBar(p,blue,bracket.position.x,31,bracket.position.z,bracket.rotation.y,-.19)
}
function computer(p,sentry){
  const d=sentry?182:176
  const opening=slot(-115,0,44,66,6)
  const top=[[-d,-101],[-166,-117],[-85,-117],[-62,-92],[-60,91],[-85,106],[-d,106]]
  skin(p,black,17,46,top)
  skin(p,carbon,43,4,top,[opening])
  flat(p,rubber,-115,41,0,91,139,4,7)
  flat(p,edge,-115,46,0,84,126,6,6)
  flat(p,black,-115,49.6,0,82,123,1.6,5)
  // Low rear computer, recessed latches and a paper service label.
  flat(p,white,-116,50.75,9,64,83,.6,2)
  for(let k=0;k<14;k++)box(p,rubber,-137+k*2,51.2,-12,k%3?1:1.6,.4,21)
  for(let k=0;k<4;k++)box(p,steel,-116,51.2,12+k*6,38-(k%2)*9,.4,1.3)
  for(const s of sides){
    for(const x of [-164,-71])screw(p,x,45,77*s)
    for(const x of [-141,-90])screw(p,x,50.5,55*s,2)
    box(p,edge,-114,46.6,71*s,36,5,7,1)
    for(let k=0;k<3;k++){
      const z=s*(12+k*22)
      box(p,rubber,-d-.8,21,z,2,16,17,1)
      box(p,steel,-d-2,22,z,1.5,11,14)
      box(p,black,-d-3,22,z,1.6,8,10)
    }
  }
  wire(p,rubber,[[-161,43,-82],[-169,45,-71],[-164,51,-36],[-169,39,6],[-d-4,24,11]],3.3)
}


// The display sits below the rim on one side. The opposite side has the
// white circular marking and a separate truncated outer shell (Taurus 20 s).
function electronics(p,sentry){
  const side=[[-166,-152],[-144,-181],[113,-181],[129,-162],[124,-113],[99,-104],
    [-80,-104],[-99,-122],[-156,-122]]
  const bezel=slot(46,-143,48,29,4)
  skin(p,black,20,49,side)
  skin(p,carbon,47,4,side,[bezel])
  flat(p,rubber,46,45,-143,94,57,2)
  flat(p,edge,46,46,-143,86,51,1.2,2)
  flat(p,black,55,47,-142,53,38,1.6,2)
  const display=steel.clone();display.color.setHex(0x25455a)
  flat(p,display,55,48,-142,47,32,1.5,2)
  for(let k=0;k<3;k++){
    box(p,steel,52,48.9,-151+k*7,31-k*6,.35,1)
    disc(p,rubber,16,47.5,-156+k*12,3,2,'y',9)
  }
  for(const [x,z] of [[-140,-141],[-116,-173],[-77,-112],[-63,-172],[-10,-174],[-9,-113],
    [104,-114],[110,-171],[119,-141]])screw(p,x,49,z)
  // Short air outlets with a recessed darker liner. The ports and the
  // sloping front bracket remain visible through the open side of the seat.
  const vents=Array.from({length:6},(_,i)=>slot(-93+i*11,-148,2.1,14,1))
  skin(p,black,50.5,2.2,[[-111,-170],[-21,-170],[-21,-120],[-119,-120],[-119,-158]],vents,1)
  for(const x of [-107,-27])for(const z of [-163,-126])screw(p,x,51.6,z,2)
  const lip=group(p,'',123,22,-147)
  lip.rotation.y=PI/2
  panel(lip,black,0,0,2.5,64,49,5,5)
  for(let k=0;k<5;k++)box(lip,edge,-20+k*10,3,6,4,33,3,1)
  for(const s of sides)disc(lip,steel,26*s,-15,6,2.1,3,'z',8)
  if(!sentry){
    profile(p,black,-3,20,-184,oct(114,22,6),5,[],3)
    for(const s of sides){
      panel(p,carbon,s*57,21,-187,105,39,3,6)
      for(const j of sides)disc(p,steel,s*57+42*j,32,-189,2,2,'z',6)
    }
  }
}
function rightWing(p,sentry){
  const shell=[[-103,108],[-66,101],[76,101],...(sentry?[[100,114],[113,174],[76,202]]:[[134,102],[145,153],[99,197],[66,205]]),
     [-76,205],[-111,175]]
  const cover=[[-105,105],[-69,99],[77,99],...(sentry?[[103,113],[116,176],[78,207]]:[[138,100],[150,155],[101,202],[69,210]]),
     [-78,210],[-114,176]]
  skin(p,black,20,50,shell)
  skin(p,carbon,48.5,4.5,cover)
  // Separate shallow outboard cover, with a visible step at the bottom.
  skin(p,rubber,26,36,[[-95,188],[-72,201],[64,201],[62,209],[-77,209],[-100,192]])
  panel(p,black,-9,26,210,133,39,3,4)
  // Recess the dark side windows between the protruding end fasteners.
  for(const x of [-40,21]){
    panel(p,rubber,x,26,212,56,32,2,3)
    panel(p,carbon,x,26,213.2,51,27,1,3)
  }
  for(const x of [-69,51])for(const y of [12,40])disc(p,steel,x,y,212,2,2,'z',7)
  for(const s of sides){
    for(const z of [110,197])screw(p,63*s,50.8,z,2.2)
    screw(p,-91,50.8,143+21*s)
  }
  screw(p,sentry?94:130,50.8,136)
  // Offset the two plates and break the long seam as in the folded photo.
  skin(p,black,51.6,1.5,[[-64,106],[2,106],[2,199],[-64,199],[-83,178],[-83,122]],[],3)
  disc(p,white,40,51.45,151,26,1.2,'y',40)
  disc(p,steel,40,52.2,151,3,.7,'y',9)
  for(const x of [-72,-8])for(const z of [123,179])screw(p,x,52.35,z,1.9)
  // Overhanging left-hand side of the photograph: low wing, electrical
  // fittings below, two standoffs. The antenna is distinct from the scanner.
  const tail=[[-186,81],[-82,86],[-81,114],[-113,123],[-115,171],[-93,192],
    [-105,211],[-150,201],[-186,160]]
  // Lower the original tray for the 33.5 mm UW01 on both aft bays.
  const drop=9
  skin(p,carbon,37-drop,4,tail)
  for(const [x,z] of [[-177,133],[-131,173],[-122,105]]){
    disc(p,black,x,16-drop/2,z,5.5,42-drop,'y',8)
    screw(p,x,39-drop,z)
  }
  const outlet=group(p,'',-140,20-drop/2,184)
  outlet.rotation.y=.22
  panel(outlet,black,0,0,0,66,30-drop,23,3)
  for(let k=0;k<7;k++)box(outlet,edge,-25+k*8,0,12,3,21-drop,3)
  p.userData.uw01Seat=[-147,39-drop,146,PI/2]
  wire(p,rubber,[[-169,21,120],[-155,10,103],[-97,10,92],[-61,6,92]],4)
  for(const s of sides){
    wire(p,s<0?rubber:edge,[[-75,7,98+s*3],[-61,15,92+s*3],[-61,12,70+s*3],[-35,4,51+s*3]],2.5)
  }
}


// National report pp. 28, 35–36. Eight screws release the yaw cartridge.
// The harness and guard stay with the chassis when the turntable rotates.
export function nationalHub(deck,yaw,mount){
  const joint=group(yaw,'NationalYawCartridge',0,mount-18,0)
  ring(joint,black,0,0,0,63,42,16,'y',48)
  ring(joint,steel,0,8,0,63,6,3,'y',48)
  ring(joint,edge,0,8,0,43,21,5,'y',48)
  disc(joint,black,0,0,0,19,22,'y',32)
  for(let i=0;i<8;i++){
    const a=turn*i/8
    screw(joint,52*Math.cos(a),8,52*Math.sin(a),3)
  }
  const bay=group(deck,'NationalSlipRingBay')
  for(const s of sides){
    flat(bay,steel,s*74,47,0,9,159,4,2)
    for(const z of [-69,69])screw(bay,s*74,49,z)
    flat(bay,edge,s*121,46,0,69,151,2)
    const holes=Array.from({length:6},(_,j)=>slot(s*121,j*19-47.5,22,4,2))
    skin(bay,carbon,49,4,slot(s*121,0,35,76,6),holes,1)
    for(const x of [95,147])for(const z of [-65,65])screw(bay,x*s,51,z)
    for(const j of [-1,0,1]){
      const z=s*(87+j*10)
      box(bay,yellow,49*s,49,z,14,8,8,1)
      wire(bay,rubber,[[0,44,s*(12+j*4)],[9*s,49,s*40],[20*s,49,z],[42*s,49,z]],2.2)
    }
  }
  flat(bay,carbon,0,53,86,57,33,3,3)
  for(const x of [-22,22])screw(bay,x,54.5,86)
}
