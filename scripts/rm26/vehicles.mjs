// Millimetres, +X forward, +Y up. Dimensions, sources and fit notes in README.md.
import * as T from 'three'
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {speed17,armor,gamePlates,lightBar,group,geo,disc,box,ring,plate,oct,panel,wire,hub,rod,bolt,camera,
  carbon,black,edge,silver,steel,rubber,white,blue,glass,copper,sides,PI,turn} from '../tunnel_trio/parts.mjs'
import {honeycomb,truss,profile,conduit,optics} from './fabrication.mjs'
import {bitLift} from './dreamChaser.mjs'
import {taurusYaw,taurusFork,taurusLink,taurusHarness,taurusPitch} from './taurus.mjs'
import {legMounts} from './legMounts.mjs'
import {dressChassis,bitWheelWell,rearOmniLight,legSuspension} from './chassisDetails.mjs'
import parts from './tcr.json' with {type:'json'}
import {computerBay} from './tcrBay.mjs'

export const alignment=.12
const tcrGeometry={arm:98.842084,offset:-15.173744,reach:200.28}
// All TCR meshes stay in their measured assembly frame. The installed
// lower pivot sits 10/17 mm lower than the original two game mounts.
const tcrCad={...tcrGeometry,deck:96,hinge:169,base:136,cover:192}
const tcrRim={radius:131,top:64}
export const vehicles=[
  {slot:2736,key:'Taurus3',name:'华农 Taurus 过洞步兵',focus:'单大 Yaw，俯仰支架前置，云台向后收进两侧背舱之间',family:'taurus',r:77.5,axle:182.71,track:178.71,deck:111,hinge:182,arm:123,offset:0,low:219,reach:164,forward:106,seconds:.8,limits:[-20,60]},
  {slot:2737,key:'TCR4',name:'嘉庚 TCR 折叠全向步兵',focus:'开源版，滑轨悬挂、八角防撞框与直驱折叠云台',family:'tcr',r:76.5,axle:173.25465,track:173.22774,deck:96,hinge:159,...tcrGeometry,low:204,seconds:.8,limits:[-12,24]},
  {slot:2738,key:'TCR4Leg',name:'嘉庚 TCR 四腿压缩步兵',focus:'四个单关节摆臂外展，麦轮贴地，云台同时收低',family:'legs',r:64,deck:170,hinge:218,...tcrGeometry,low:198,forward:44,seconds:.75,limits:[-12,24]},
  {slot:2775,key:'Taurus7',name:'华农 Taurus 过洞哨兵',focus:'大 Yaw 左置灯条，前侧单雷达，前置小 Yaw 带动云台向后收拢',family:'taurus',r:77.5,axle:182.71,track:178.71,deck:111,hinge:182,arm:123,offset:0,low:219,reach:164,forward:106,seconds:.8,limits:[-20,60]},
  {slot:2776,key:'DreamChaser7',name:'北理工追梦变形哨兵',focus:'双丝杆带动云台下沉 128 mm，170 mm 连杆将轴距从 400 mm 展至 467.8 mm。左侧装甲上方为血量灯条',family:'bit',r:75,axle:200,track:182,deck:106,hinge:257.65,arm:49,offset:0,low:178.65,reach:192,seconds:1.05,limits:[-12,24]},
]
const ivory=white.clone(),loom=black.clone()
ivory.color.setHex(0xe3e1cf);loom.color.setHex(0x253d82)
function cad(p,id,m,x=0,y=0,z=0,fit){
  const [points,indices]=parts[id],g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points.map(n=>n*.01),3))
  g.setIndex(indices)
  if(fit)fit(g.attributes.position)
  return geo(p,m,toCreasedNormals(g,Math.PI/5),x,y,z)
}
const flat=(p,m,x,y,z,w,d,h,c=9)=>panel(p,m,x,y,z,w,d,h,c).rotateX(PI/2)
function bearing(p,x,y,z,r){
  disc(p,black,x,y,z,r,16,'y',44)
  ring(p,steel,x,y+8,z,r,5,3,'y',44)
  for(let k=0;k<16;k++)disc(p,silver,x+(r-9)*Math.cos(k*PI/8),y+9,z+(r-9)*Math.sin(k*PI/8),1.7,2,'y',6)
}
function brace(p,x,y,z,a,b,h,d,m=carbon){
  const bar=group(p,'',x,y,z)
  bar.rotation.z=Math.atan2(b,a)
  panel(bar,m,Math.hypot(a,b)/2,0,0,Math.hypot(a,b)+h*.66,h,d,h*.22)
}
function spring(p,x,y,z,h){
  disc(p,steel,x,y,z,4,h,'y',8)
  const points=Array.from({length:49},(_,i)=>new T.Vector3(x+7*Math.cos(i*PI/4),y+h*(i/48-.5),z+7*Math.sin(i*PI/4)))
  geo(p,silver,new T.TubeGeometry(new T.CatmullRomCurve3(points),48,1.55,5))
  for(const sign of sides)disc(p,edge,x,y+sign*h/2,z,9,6,'y',10)
}
function tire(g,r,tcr,bit){
  if(tcr)for(const id of [478,498,502])cad(g,id,carbon)
  for(const sign of sides){
    const z=sign*(tcr?11.5:10)
    ring(g,black,0,0,z,r-9,10,9)
    ring(g,edge,0,0,z,r-16,2.5,11)
    for(let i=0;i<14;i++){
      const a=(i+sign*.25)*turn/14
      const roller=group(g,'',(r-9.5)*Math.cos(a),(r-9.5)*Math.sin(a),z)
      roller.rotation.z=a
      const h=(r-9.5)*PI/14-1
      geo(roller,bit?steel:ivory,new T.LatheGeometry([[0,-h],[7,-h],[9,-h+3],[9.5,0],[9,h-3],[7,h],[0,h]].map(v=>new T.Vector2(...v)),8))
      disc(roller,steel,0,0,0,2.6,2*h+3,'y',6)
      if(i%2===0)brace(g,0,0,z-4*sign,(r-14)*Math.cos(a),(r-14)*Math.sin(a),11,5)
      disc(roller,steel,-9,0,sign*6,2.2,3,'z',6)
    }
  }
  hub(g,0,0,0,30,34)
}
function mecanum(g,s,r){
  hub(g,0,0,0,28,48)
  for(const z of [-23,23]){
    ring(g,carbon,0,0,z,53,12,4)
    for(let j=0;j<10;j++){
      const a=j*turn/10
      brace(g,0,0,z,49*Math.cos(a),49*Math.sin(a),9,4,edge)
      disc(g,silver,47*Math.cos(a),47*Math.sin(a),z,2.4,7,'z',6)
    }
  }
  for(let j=0;j<10;j++){
    const o=group(g,'',(r-12)*Math.cos(j*turn/10),(r-12)*Math.sin(j*turn/10),0)
    o.rotation.order='ZXY';o.rotation.z=j*turn/10;o.rotation.x=s*PI/4
    geo(o,rubber,new T.LatheGeometry([[0,-32],[6,-32],[10,-19],[12,0],[10,19],[6,32],[0,32]].map(v=>new T.Vector2(...v)),10))
    disc(o,steel,0,0,0,3,71,'y',7)
  }
}
function fourLegs(root,deck,m,poses){
  // Hip, short upright and the silver sprung trailing link in BV1sqLB6xEME, 14 s.
  for(let i=0;i<4;i++){
    const sx=i<2?-1:1,sz=i%2?-1:1
    const wheel=group(root,'Wheel_'+i,0,m.r,sz*202)
    mecanum(wheel,sx*sz,m.r)
    poses.push(legSuspension(deck,wheel,m,i,sx,sz))
  }
  for(const x of sides)for(const z of sides){
    box(deck,black,x*198,0,z*109,52,116,56,5)
    for(let i=0;i<7;i++)box(deck,black,x*226,0,z*(85+i*8),12,109,6,2)
  }
}


function omni(root,deck,m,frames){
  const c=m.family==='tcr',b=m.family==='bit',t=m.family==='taurus'
  for(let i=0;i<4;i++){
    const sx=i<2?-1:1,sz=i%2?-1:1
    const host=b?frames[i<2?0:1]:root
    const frame=group(host,'Axle'+i,m.axle*sx,m.r-(b?m.deck:0),m.track*sz)
    frame.rotation.y=Math.atan2(sx,sz)
    const wheel=group(frame,'Wheel_'+i)
    tire(wheel,m.r,c,b)
    if(c){
      for(const id of [338,339,340,342,343,406,407,408,409,410,411,421,422])
        cad(frame,id,[338,340,342,421].includes(id)?steel:carbon)
      spring(frame,-sx*sz*56,23,-41,70)
      disc(frame,black,0,0,-54,25,50)
      ring(frame,steel,0,0,-41,26,3,3)
      continue
    }
    disc(frame,black,0,0,-55,26,54)
    ring(frame,steel,0,0,-41,27,3,4)
    for(const side of sides){
      const x=side*(b?67:50)
      spring(frame,x,16,-40,71)
      brace(frame,x,0,-32,-side*14,59,12,8)
      panel(frame,carbon,x,43,-46,24,38,12)
      if(b){
        disc(frame,loom,x,52,-40,10,8,'y')
        panel(frame,black,x,13,-53,15,83,9)
        wire(frame,black,[[x,44,-54],[x+side*4,60,-51],[x+side*19,48,-39],[x+side*29,28,-27]],2)
      }
    }
    if(b){
      // Open arc at each corner with shallow guard wings. The mainspring stays visible.
      wire(frame,black,[[-105,-12,-33],[-84,-12,28],[-60,-12,41],[60,-12,41],[84,-12,28],[105,-12,-33]],5)
      for(const s of sides){
        brace(frame,s*84,-12,-38,-s*15,36,13,6)
        rod(frame,steel,[s*84,-12,-38],[s*84,-12,25],4)
        disc(frame,silver,s*84,-8,23,3,3,'y',8)
      }
    }else if(t){
      flat(frame,carbon,0,83,-37,144,110,4)
      for(const x of sides)for(const z of sides)disc(frame,steel,x*59,86,-37+z*41,2.6,2,'y',8)
    }
  }
  if(c){
    for(const id of [781,864,875,1305,1306,1307,1308])cad(root,id,id===1305?rubber:id===781?black:carbon)
    // Set the hopper's inboard wall back to the yaw recess. Retain the
    // outer tabs and relieve the two lower walls over the front rollers.
    cad(root,1168,carbon,0,m.hinge-tcrCad.hinge,0,rim=>{
      for(let k=0;k<rim.count;k++){
        const x=rim.getX(k),z=rim.getZ(k),a=Math.abs(z)
        if(x<160&&a<=105)rim.setX(k,x+(tcrRim.radius-93)*(160-x)/67)
        if(a>92&&a<=105)rim.setZ(k,z-2*Math.sign(z)*Math.min(1,(a-92)/10.5))
      }
    })
    for(const side of sides){
      box(deck,steel,side*75,-26,0,30,40,475)
      box(deck,steel,0,-26,side*70,475,40,20)
      for(const a of [0,PI/2]){
        if(side===-1&&a===0)continue // The rear handle is replaced by the LI01 bracket.
        const mount=group(deck);mount.rotation.y=a
        const tab=group(mount,'',side*208,64,0);tab.rotation.x=PI/2
        // The white grip has full-width mounting ears and a narrow central slot.
        const grip=[[-34,-75],[34,-75],[34,-49],[27,-45],[27,45],[34,49],[34,75],
          [-34,75],[-34,49],[-27,45],[-27,-45],[-34,-49]]
        profile(tab,white,0,0,0,grip,4,[oct(10,38,4)],2)
        for(const k of sides)box(mount,steel,side*218,48,k*56,9,29,8)
      }
    }
  }
}
function forwardRadar(yaw,m){
  // This single inclined scanner shares the large yaw, outside the folding slot.
  const mount=group(yaw,'Radar',166,m.hinge-m.deck+22,134)
  const seat=group(mount,'',0,-24,0);seat.rotation.x=PI/2
  profile(seat,carbon,0,0,0,[[-45,-35],[26,-35],[40,-18],[34,13],[13,37],[-46,40]],5)
  for(const s of sides){
    brace(mount,-38,-20,s*19,35,8,10,6,black)
    disc(mount,steel,-36,-17,s*21,3,2,'y',8)
  }
  const stand=group(mount);stand.rotation.y=-.55;stand.rotation.z=-.39
  const dome=glass.clone();dome.color.setHex(0x252c39);dome.roughness=.19;dome.metalness=.37
  disc(stand,black,0,-9,0,32,24,'y',32)
  disc(stand,edge,0,0,0,36,12,'y',40)
  ring(stand,silver,0,7,0,36,6,4,'y',40)
  disc(stand,black,0,9,0,30,5,'y',36)
  geo(stand,dome,new T.SphereGeometry(26,32,14,0,turn,0,PI/2),0,10,0)
  for(let k=0;k<16;k++){
    const a=k*PI/8
    box(stand,steel,33*Math.sin(a),0,33*Math.cos(a),4,11,4)
    disc(stand,black,33*Math.sin(a),9,33*Math.cos(a),1.5,1,'y',6)
  }
  wire(mount,black,[[-70,-28,-10],[-50,-9,-32],[-12,-10,-18],[0,-6,0]],3)
}
function bitChassis(deck){
  // The base is open under the yaw motor throughout the lift stroke.
  const sockets=[]
  for(const s of sides)for(const k of sides){
    sockets.push(oct(9,8,2).map(([x,z])=>[x+48*s,z+72*k]))
  }
  // Extend the yaw opening locally for both retracting rigid screens.
  const opening=[[-78,-31],[-69,-40],[58,-40],[58,-62],[68,-62],[68,-40],[69,-40],[78,-31],
    [78,31],[69,40],[68,40],[68,62],[58,62],[58,40],[-69,40],[-78,31]]
  profile(deck,black,0,-40,0,oct(90,83,12),8,[...sockets,opening],.4).rotation.x=PI/2
  const halves=sides.map((s,i)=>{
    const frame=group(deck,i?'FrontFrame':'RearFrame')
    for(const side of sides){
      const tray=group(frame,'',s*169,s>0?30:37,side*83)
      if(s<0)tray.rotation.y=PI
      const linkLane=s>0&&side>0
      if(s>0)honeycomb(tray,0,0,side*(linkLane?41:29),138,linkLane?64:88,12)
      bitWheelWell(tray,side*s,s>0,linkLane)
      rod(tray,edge,[-68,-56,0],[-87,-56,0],linkLane?4:7)
      wire(tray,rubber,[[14,-12,54],[-12,-9,58],[-45,-10,55],[-65,-24,45]].map(([x,y,z])=>[x,y,s>0?side*z:z]),4)
      // The two side tongues telescope past one another. Their vertical
      // separation keeps the surfaces distinct in the full-length overlap.
      const cheek=group(frame,(side>0?'Right':'Left')+(s>0?'FrontTongue':'RearTongue'),s*42,s>0?54:45,side*134)
      honeycomb(cheek,0,0,0,188,64,11)
      for(const k of sides){
        box(cheek,black,0,-2,k*29,188,5,5,1)
        box(cheek,edge,s*82,-5,k*23,12,12,8,1)
        disc(cheek,steel,-s*81,2,k*23,2.2,3,'y',8)
      }
      if(s>0){
        // The front return wraps outside the lower tongue's full stroke.
        box(cheek,edge,0,-2,side*34,187,4,9,1)
        box(cheek,black,0,-13,side*37,187,23,8,2)
      }else box(cheek,black,0,-15,side*14,187,19,8,2)
      for(let j=0;j<2;j++)box(cheek,steel,-s*36,-14,side*(s>0?43:8),98,4,4,1).translateY(j*7-3.5)
      const boss=linkLane?111:95
      honeycomb(frame,s*99,50,side*boss,34,32,10)
      box(frame,edge,s*99,44,side*(boss-3),34,11,12)
      box(frame,black,s*96,10,side*boss,30,58,30,4)
    }
    const base=group(frame,'',s*160,-36,0)
    if(s<0)base.rotation.y=PI
    profile(base,carbon,0,0,0,[[-58,-151],[0,-151],[58,-93],[58,93],[0,151],[-58,151]],9).rotation.x=PI/2
    for(const z of sides)box(frame,steel,s*136,-39,z*91,181,13,13)
    return frame
  })
  for(const side of sides){
    const rail=group(deck,side>0?'RightGuide':'LeftGuide',0,0,side*112)
    box(rail,carbon,0,-3,0,166,84,8,5)
    box(rail,black,0,-38,side*2,196,13,26,3)
    box(rail,edge,0,33,0,173,10,24)
    const beam=group(rail,'UpperBeam'+rail.name,0,129,-side*16)
    plate(beam,silver,0,0,0,oct(83,11,4),6,[-44,-22,0,22,44].map(x=>[x,0,7.5])).rotation.x=PI/2
    for(const s of sides){
      box(beam,edge,s*77,-42,9*side,10,78,8,2)
      disc(beam,steel,s*77,4,8*side,4,2,'y',12)
    }
    for(const s of sides){
      // The tee flange (74..78 from centre) is captured inside the web.
      // Its stem slides in the 10.6 mm gap between the two retaining lips.
      const post=group(rail,s>0?'ForwardGuide'+rail.name:'AftGuide'+rail.name,s*48,0,0)
      const slot=[[-11,-8],[-5.3,-8],[-5.3,-5.8],[-7.8,-5.8],[-7.8,-.2],[7.8,-.2],[7.8,-5.8],[5.3,-5.8],[5.3,-8],[11,-8],[11,5],[-11,5]]
      profile(post,edge,0,22,-33*side,slot,152,[],.4).rotation.x=side*PI/2
      // Keep the link lane clear between the guide and the outboard web.
      box(post,black,0,4,-26*side,17,60,4,1)
      box(post,black,0,4,-10*side,17,60,16,2)
      box(post,black,0,72,-26*side,23,43,4,2)
      for(const k of sides)box(post,black,k*12,72,-32*side,2,43,15,1)
      for(const y of [58,86])disc(post,silver,0,y,-25*side,2.3,2,'z',8)
      box(post,edge,0,110,-side*26,17,33,4,1)
      box(post,edge,0,125,-side*18,17,2,20,1)
      box(rail,black,s*65,-11,side*28,21,55,73,3)
      box(rail,steel,s*65,16,side*32,11,5,70)
    }
    honeycomb(rail,0,-36,side*86,126,130,12)
    for(const s of sides)box(rail,steel,s*59,-29,side*84,7,8,128)
    // A single sleeve protects the cable below the fixed side cover.
    wire(rail,rubber,[[-94,0,side*54],[-64,12,side*53],[50,12,side*54],[94,0,side*51]],5)
    for(const x of [-53,53])box(rail,black,x,12,side*54,9,13,14,2)
  }
  return halves
}
function rear(p,m,sentry){
  if(m.family==='taurus')return taurusYaw(p,m,sentry)
  if(m.family==='tcr')return rearOmniLight(p)
  const l=m.family==='legs',x=l?-240:-189,y=l?92:66
  const bar=lightBar(p,blue,x,y,0,-PI/2,-.23)
  for(const s of sides){
    if(l){
      // Rise behind the transverse computer bay, clear of its folding arc.
      profile(p,edge,0,0,s*56.5,[[-213,41],[-198,41],[-198,52],[-223,64],
        [-229,75],[-229,93],[-237,93],[-237,61],[-213,49]],5)
      box(p,black,-233,89,s*56.5,8,17,9)
      disc(p,steel,-206,48,s*59.5,2.8,2,'z',8)
      continue
    }
    box(p,edge,x+10,y-10,s*56.5,19,24,6)
    box(p,carbon,x+29,y-24,s*56.5,58,7,7)
  }
  return bar
}
function driveHead(head,m){
  const t=m.family==='taurus'
  const x=m.reach
  const f=60
  for(const s of sides){
    const z=s*32
    disc(head,edge,f,0,z,25,34,'y')
    ring(head,rubber,f,0,z,26,5,12,'y')
    disc(head,black,f,17,z,18,4,'y')
    disc(head,steel,f,20,z,8,2,'y',12)
    flat(head,black,x*.53,-19,s*18,x*.84,31,3)
    // The cantilever runs outside the wheel rim, then steps in to the
    // underside of the camera deck. Keep the two sight apertures open.
    profile(head,carbon,0,0,s*62,[[43,20],[52,5],[82,-15],[113,-15],
      [125,-6],[125,18],[110,21]],4,
      [[[54,14],[83,-8],[93,-8],[78,14]],[[86,14],[102,-8],[115,-6],[115,14]]],2)
    for(const j of [52,84,119]){
      disc(head,steel,j,16,s*64,2.2,1.6,'z',6)
      box(head,edge,j,18,s*58,8,5,6,1)
    }
    box(head,edge,98,-14,s*47,32,5,29,1)
  }
  speed17(head,x,0,0)
  group(head,'Bore',x,0,0)
  optics(head,[x-9,2,74],[x-3,1,-75],true)
  const cap=group(head,'',0,22,0)
  cap.rotation.x=PI/2
  const w=96
  const cover=[[5,-37],[8,-39],[24,-55],[x-88,-w],[x-9,-w],[x-9,-47],[x-37,-38],[x-24,-15],[x-24,15],[x-37,38],[x-9,47],[x-9,w],[x-88,w],[24,55],[8,39],[5,37]]
  const cuts=[]
  for(const s of sides){
    cuts.push([[x-77,57*s],[x-35,51*s],[x-19,57*s],[x-19,(w-9)*s],[x-77,(w-9)*s]])
    cuts.push([[10,13*s],[26,14*s],[31,39*s],[10,33*s]])
    cuts.push([[87,12*s],[115,10*s],[105,31*s],[88,41*s]])
  }
  cuts.push([[34,-8],[69,-8],[80,0],[69,8],[34,8]])
  profile(cap,carbon,0,0,0,cover,4,cuts,3)
  for(const s of sides){
    for(const j of [12,x-81,x-16])disc(cap,steel,j,j===12?s*39:s*(w-6),-3,2.6,2,'z',6)
    panel(head,black,13,0,s>0?18:-28,40,32,5)
    wire(head,black,[[3,10,s*28],[34,16,s*56],[56,12,s*66],[86,7,s*72]],2.3)
    for(let k=0;k<3;k++)bolt(head,k*13,9,s>0?21:-31)
  }
  if(t){
    const vents=[]
    for(const s of sides)for(let j=0;j<5;j++){
      vents.push(oct(1.6,11,1).map(([u,v])=>[-12+j*6+u,16*s+v]))
    }
    profile(cap,edge,24,0,-3.5,oct(18,36,4),3,vents,1)
    profile(cap,black,82,0,-3.5,oct(32,12,3),3,
      [-19,-6,7,20].map(x=>oct(3,7,1).map(([u,v])=>[x+u,v])),1)
  }
}
function tcrDeck(deck,m,legs){
  const x=m.forward??0,r=tcrRim.radius
  const seat=tcrRim.top-(tcrCad.cover-tcrCad.base)
  const floor=seat-10
  const opening=Array.from({length:56},(_,i)=>[x+r*Math.cos(turn*i/56),r*Math.sin(turn*i/56)])
  // Neck the two deck sheets inboard at the tilted side plates.
  const waist=(a,b,c,z)=>{
    const side=[[-a,b-c],[-a+c,b],[-98,b],[-79,z],[79,z],[98,b],[a-c,b],[a,b-c]]
    return [...side,...side.map(([u,v])=>[-u,-v])]
  }
  const stock=legs?waist(199,135.5,35,133.5):oct(165.5,159,35)
  const cover=legs?waist(208.5,144.5,30,132.5):oct(171.5,173,30)
  // Pocket through both the cover and the equipment case. The top of the
  // stepped bearing meets the original yaw plate, without moving the optics.
  flat(deck,black,0,(floor-49.5)/2,0,legs?398:331,legs?271:318,floor+49.5,35)
  profile(deck,black,0,(39+floor)/2,0,stock,39-floor,[opening],0).rotation.x=PI/2
  profile(deck,carbon,0,42,0,cover,6,[opening],0).rotation.x=PI/2
  disc(deck,black,x,floor+3,0,87,6,'y',48)
  disc(deck,edge,x,seat-2,0,81,4,'y',48)
  ring(deck,steel,x,seat-3,0,84,3,2,'y',48)
  // The front lip leaves a shallow running seam. Its open back frees the
  // UWB coupler and the computer bay throughout the rearward fold.
  const angle=(legs?72:105)*PI/180
  const arc=radius=>Array.from({length:33},(_,i)=>{
    const a=angle*(i/16-1)
    return [radius*Math.cos(a),radius*Math.sin(a)]
  })
  const lip=[...arc(r),...arc(r+7).reverse()]
  profile(deck,black,x,52,0,lip,14,[],0).rotation.x=PI/2
  profile(deck,carbon,x,60,0,lip,2,[],0).rotation.x=PI/2
  for(let j=-4;j<=4;j++){
    const a=angle*j/4.25
    disc(deck,steel,x+(r+3.5)*Math.cos(a),61.4,(r+3.5)*Math.sin(a),1.85,1.2,'y',8)
  }
}
function tcrArm(yaw,hinge,level,head,m,poses){
  const offset=[m.offset,m.hinge+m.arm]
  const add=(p,ids,mat,x=0,y=0)=>{for(const id of ids)cad(p,id,mat,-x,-y)}
  // Set the covered turntable level with the armour, independently of the
  // link pivot. The bearing, the motor and the feed keep their shared axis.
  const drop=m.cover-m.deck+yaw.position.y-tcrRim.top
  const collar=group(yaw,'RecessedBase',0,-drop,0)
  add(collar,[1267,1284,1285,1286],edge,0,m.deck)
  add(collar,[1276,1300],black,0,m.deck)
  add(collar,[1299],carbon,0,m.deck)
  add(yaw,[1263],edge,0,m.deck)
  add(yaw,[1273],black,0,m.deck)
  const shoe=m.base-m.deck+4
  disc(collar,black,0,shoe+drop/2,0,24,drop,'y',32)
  for(const z of [-33,66])box(collar,edge,0,shoe+drop/2,z,50,drop,12,2)
  add(hinge,[1264,1274,1275,1290,1296,1297],edge,0,m.hinge)
  add(hinge,[1298],carbon,0,m.hinge)
  const base=group(yaw,'FeedBase'),feed=group(hinge,'FeedSpine'),upper=group(head,'FeedUpper')
  add(base,[1175,1184],black,0,m.deck)
  add(feed,[1178,1182],edge,0,m.hinge)
  add(upper,[1177,1180,1279],edge,...offset)
  // 1179 has a 28 mm square spigot inside 1279. Its inner race and retainer
  // turn with the tube. Index the matching holes on their 12 mm bolt circle.
  add(upper,[1179],steel,...offset)
  const retainer=group(upper)
  retainer.rotation.z=Math.atan2(8.485281,-8.485281)-Math.atan2(3.145190,-11.580491)
  add(retainer,[1185],steel,...offset)
  add(head,[1213,1270,1271],carbon,...offset)
  add(head,[1202,1214,1215,1216,1217,1258,1259,1260,1266,1268],steel,...offset)
  add(head,[1193,1198,1199,1203,1272],black,...offset)
  add(head,[1187,1196],rubber,...offset)
  computerBay(head,...offset)
  const shaft=group(yaw,'UwbCoupler',-42.286168,153.609094-m.deck,0)
  const tray=group(hinge,'UwbTray',-45.658417,132.345415,0)
  add(shaft,[1278],edge,-42.286168,153.609094)
  add(tray,[1265,1287,1293],steel,-45.658417,301.345415)
  add(tray,[1280,1289],black,-45.658417,301.345415)
  poses.push(()=>{shaft.rotation.z=hinge.rotation.z;tray.rotation.z=level.rotation.z})
  // The inner rim of 1200 is concentric with the 1272 upper pitch axis.
  group(head,'Bore',m.reach,0,0)
  optics(head,[183.314,9.55,94.872],[190.958,9,-77.642])
  speed17(head,m.reach,0,0)
}
function turret(deck,m,sentry,poses){
  const t=m.family==='taurus',c=m.family==='tcr',l=m.family==='legs'
  const yaw=group(deck,'Turret'),mount=m.hinge-m.deck
  const x=m.forward??0
  const az=t&&sentry?group(yaw,'SmallYaw',x,0,0):yaw
  // Both installations use the same lower and upper pivots in CAD space.
  const source=c||l?tcrCad:m
  const pivot=source.hinge-source.deck
  if(c||l)yaw.position.set(x,mount-pivot,0)
  const hx=az===yaw&&!l?x:0
  const bar=rear(t?group(yaw,'AftBay',0,mount,0):deck,m,sentry)
  const hinge=group(az,'ElevationLink',hx,pivot,0)
  const level=group(hinge,'LevelCarrier',m.offset,m.arm,0)
  const head=group(level,'GunPitch')
  if(c||l)tcrArm(yaw,hinge,level,head,source,poses)
  else{
    bearing(yaw,0,mount-18,0,63)
    if(t&&sentry){
      forwardRadar(yaw,m)
      disc(yaw,black,x,mount-12,0,42,14,'y')
      ring(az,steel,0,mount-3,0,38,4,3,'y',36)
      for(let j=0;j<9;j++)disc(az,black,31*Math.cos(j*turn/9),mount,31*Math.sin(j*turn/9),2.3,3,'y',8)
    }
    taurusFork(az,level,hx,mount)
    for(const s of sides){
      const z=s*46
      taurusLink(hinge,s,m.arm)
      hub(hinge,0,0,z,13,17)
      hub(hinge,0,m.arm,z,15,14)
      if(t&&s===1){
        const tie=group(az,'PitchTie',hx-25,mount,65)
        taurusHarness(tie,az,level,hx,mount,m.arm)
        poses.push(()=>{tie.rotation.z=hinge.rotation.z})
      }
    }
    if(t&&sentry){
      // The inlet sweeps across the bearing seat with the forward yaw.
      const bridge=group(az,'FeedBridge')
      wire(bridge,black,[[-x,mount-12,0],[-96,mount-10,-22],[-80,mount-9,-29],
        [-36,mount-9,-29],[-20,mount-7,-22],[0,mount-8,0]],10.5)
    }
    conduit(az,hinge,head,{x:hx,y:mount,h:m.arm,z:-67,base:t?12:25})
    driveHead(head,m)
    if(t)taurusPitch(az,hinge,level,head,hx,mount,poses)
  }
  const initial=Math.atan2(m.arm,m.offset),radius=Math.hypot(m.arm,m.offset)
  const end=PI-Math.asin((m.low-m.hinge+(l?65:0))/radius)
  poses.unshift(t=>{
    const f=Math.max(0,Math.min(1,(t-alignment)/(1-alignment)))
    hinge.rotation.z=(end-initial)*f
    level.rotation.z=-hinge.rotation.z
  })
  return {bar,yaw,head}
}
export function build(m){
  gamePlates()
  const root=group(null,m.key),deck=group(root,'Chassis',0,m.deck,0)
  const sentry=m.slot===2775||m.slot===2776,legs=m.family==='legs',t=m.family==='taurus',c=m.family==='tcr'
  deck.userData.foldAlignment=alignment;deck.userData.rm27=m.key;deck.userData.sentryBadge=sentry
  const poses=[]
  const bit=m.family==='bit',frames=bit?bitChassis(deck):null
  const dx=t?267:legs?238:c?255:270,dz=t?263:legs?158:c?255:260
  if(!bit){
    if(c||legs)tcrDeck(deck,m,legs)
    else flat(deck,black,0,-8,0,331,318,83,35)
    for(const s of sides){
      if(t&&s>0){
        // The quick-release bearing sits inside the upper panel (report p. 36).
        profile(deck,carbon,0,42,0,oct(171.5,173,30),6,[oct(69,69,34)],3).rotateX(PI/2)
      }else if(s<0||(!c&&!legs))flat(deck,carbon,0,s*42,0,legs?417:343,legs?289:346,6,30)
      box(deck,edge,0,c||legs?-19:1,s*109,c?390:dx*1.6,41,13)
      if(!legs)box(deck,edge,s*105,c?-19:1,0,14,43,c?400:dz*1.63)
      const tray=group(deck,'',legs?-136:0,47,s*(legs?74:c?153:115));tray.rotation.x=PI/2
      const half=legs?52:75
      const slots=Array.from({length:5},(_,i)=>oct(8,c?9:15,4).map(([x,y])=>[x+(legs?16:24)*(i-2),y]))
      profile(tray,edge,0,0,0,oct(half,c?14:24,8),3,slots)
      for(const side of sides)disc(tray,steel,(half-10)*side,0,-2,2,2,'z',8)
      flat(deck,black,-93,48,117*s,30,39,7,4)
      wire(deck,loom,[[-98,49,s*112],[-107,51,s*119],[-121,51,s*116],[-147,37,s*84]],2)
    }
  }
  const plates=[]
  for(const [i,[x,z,a]] of [[dx,0,PI/2],[0,-dz,PI],[-dx,0,-PI/2],[0,dz,0]].entries()){
    const host=bit&&(i===0||i===2)?frames[i===0?1:0]:deck
    // Lower the front mount as a unit to clear the recessed bore and lens.
    const dy=bit?(i===0?-22:z?12:0):0
    const stand=group(host,'Support'+i,x,dy,z);stand.rotation.y=a
    const flank=legs&&z!==0
    if(flank)box(stand,black,0,-21,-42,133,48,67,5)
    else if(legs&&x>0)box(stand,black,0,0,-32,133,90,47,5)
    else if(bit&&i===0)box(stand,black,0,0,-34.5,133,90,52,5)
    else box(stand,black,0,0,-42,133,90,67,5)
    for(const s of sides){
      if(flank)panel(stand,edge,s*68,0,-20,7,91,12)
      else if(bit&&z!==0)panel(stand,edge,s*68,6,-32,7,79,26)
      else panel(stand,edge,s*68,0,-32,7,91,26)
      for(const h of [-31,31]){
        if(flank&&h>0)box(stand,steel,s*67,h,-18,6,7,18)
        else box(stand,steel,s*67,h,-44,6,7,70)
      }
    }
    const p=armor(host,blue,legs?'4':'',x,dy,z,a)
    plates.push(p.children[0])
  }
  if(legs){
    fourLegs(root,deck,m,poses)
    legMounts(deck)
  }
  else omni(root,deck,m,frames)
  const {bar,yaw,head}=bit?bitLift(deck,m,poses,frames):turret(deck,m,sentry,poses)
  dressChassis({root,deck,m,legs,bit,t,c})
  // Bring the lower roller tangent to the driving plane at the neutral wheel phase.
  root.updateMatrixWorld(true)
  const wheel=root.getObjectByName('Wheel_0')
  const radius=wheel.getWorldPosition(new T.Vector3()).y-new T.Box3().setFromObject(wheel,true).min.y
  for(let i=0;i<4;i++)root.getObjectByName('Wheel_'+i).scale.set(m.r/radius,m.r/radius,1)
  function pose(t){
    deck.position.y=m.deck-(legs?65*t:0)
    for(const f of poses)f(t)
    root.updateMatrixWorld(true)
  }
  pose(0)
  return {root,deck,pose,plates,bar,yaw,head}
}
