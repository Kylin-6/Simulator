// The chassis is a video fit. Only the ten goose-neck parts come from
// the read-only ARTINX assembly. All dimensions below are in game millimetres.
import * as T from 'three'
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {speed17,group,geo,disc,box,ring,oct,rod,carbon,black,edge,silver,steel,rubber,sides,PI} from '../tunnel_trio/parts.mjs'
import {profile,truss,aimCamera,transmitter} from './fabrication.mjs'
import parts from './gooseneck.json' with {type:'json'}

function joint(p,id,material){
  const [points,indices]=parts[id],g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points.map(n=>n*.01),3))
  g.setIndex(indices)
  return geo(p,material,toCreasedNormals(g,Math.PI/5))
}

// Visual drive layout. Motor envelope follows the team's J4310P STEP.
// Both drives use local +Z as the output axis, with the belt centred at z=0.
function drive(base,output,span,small,large,face){
  const motor=group(base,'',-span,0,face)
  disc(motor,black,0,0,-21,28.5,42,'z',36)
  for(const z of [-40,-5])ring(motor,edge,0,0,z,28.7,3,3,'z',36)
  ring(motor,steel,0,0,0,24,3,1.5)
  disc(motor,steel,0,0,-face/2,8,-face)
  for(let j=0;j<8;j++){
    const a=j*PI/4
    disc(motor,steel,24*Math.sin(a),24*Math.cos(a),-42,1.6,2,'z',8)
  }
  for(const [parent,x,r] of [[base,-span,small],[output,0,large]]){
    ring(parent,black,x,0,0,r,r-6,10,'z',48)
    for(const s of sides)ring(parent,edge,x,0,s*5,r+1.5,r-5,1.5,'z',48)
    for(let j=0;j<6;j++){
      const a=j*PI/3,u=x+.69*r*Math.cos(a),v=.69*r*Math.sin(a)
      disc(parent,steel,u,v,6,1.55,1.8,'z',8)
    }
  }
  // Exact external tangents and both wrap arcs in one closed belt.
  const a=Math.acos((small-large)/span)
  function loop(path,d){
    path.absarc(0,0,large+d,-a,a,false)
    path.absarc(-span,0,small+d,a,2*PI-a,false)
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
  // The curved channel turns upwards between the cheek plates. Pins and
  // slotted blocks move with the upper pivot. There is no second elbow outside.
  const path=new T.CatmullRomCurve3([[0,-m.arm,0],[-9,-36,0],[-17,-23,0],[-16,-10,0],[-10,-2,0],[0,0,0]].map(a=>new T.Vector3(...a)))
  geo(curve,black,new T.TubeGeometry(path,18,10.8,12))
  for(const s of sides){
    profile(curve,edge,0,0,s*13,[[-13,-47],[12,-47],[16,-33],[24,-14],[17,15],[-4,21],[-25,10],[-32,-12],[-28,-31]],4,
      [[[-24,-21],[-17,-31],[-9,-31],[-17,-12],[-25,-9]]])
    profile(frame,carbon,0,0,s*31,[[-37,-47],[19,-47],[28,-29],[15,8],[6,15],[-16,14],[-26,-12]],5,
      [[[-24,-37],[12,-37],[6,-17],[-12,-13]]],3)
    box(frame,black,-8,-44,s*27,53,8,14,2)
    disc(frame,edge,0,0,s*34,14,6,'z',24)
    disc(frame,steel,0,0,s*37,9,2,'z',20)
    disc(frame,black,0,0,s*38,5,3,'z',12)
    for(let j=0;j<5;j++)disc(frame,silver,11*Math.cos(j*2*PI/5),11*Math.sin(j*2*PI/5),s*37,1.4,2,'z',6)
  }
  for(const id of [0,4,3,19,7,12,5])joint(out,id,steel)
  for(const id of [1,2])joint(out,id,black)
  joint(out,131,edge)
  for(const s of sides){
    profile(frame,carbon,0,0,s*27,[[-88,-13],[-75,-26],[-28,-26],[-14,-11],[-18,10],[-56,26],[-76,24],[-88,12]],4,
      [[[-77,-8],[-69,-16],[-54,-16],[-46,-8],[-46,8],[-54,16],[-69,16],[-77,8]]])
    ring(frame,edge,-63,0,s*24,24,5,4)
    for(const k of sides)disc(frame,steel,-63,k*21,s*29,2,3,'z',8)
  }
  const mount=group(frame,'Pitch4310',0,0,46)
  const driven=group(head,'PitchPulley',0,0,46)
  disc(driven,steel,0,0,-11,6,35,'z',20)
  drive(mount,driven,63,12,20,-24)
}

function launcher(head,m){
  const x=m.reach
  // SM01 LED extent + cheek thickness + VT03 front mounting ear.
  const cheek=3,txOffset=22.35+cheek+30.212
  for(const s of sides){
    disc(head,black,64,0,s*31,26,33,'y',30)
    ring(head,rubber,64,0,s*31,26.5,5,18,'y',36)
    disc(head,edge,64,-19,s*31,14,6,'y',24)
    disc(head,edge,64,17,s*31,19,6,'y',24)
    disc(head,steel,64,21,s*31,8,3,'y',12)
    const plate=group(head,'',0,s*24,0);plate.rotation.x=PI/2
    profile(plate,carbon,0,0,0,[[-6,-25],[53,-59],[93,-59],[99,-63],[124,-63],[131,-56],[131,56],[124,63],[99,63],[93,59],[47,56],[-7,22]],4,[
      [[13,-19],[50,-43],[37,-13]],[[13,16],[41,16],[53,42]],[[55,-8],[86,-8],[97,7],[49,7]],
      [[87,-45],[99,-46],[108,-21],[93,-17]],[[76,13],[108,15],[93,39]],
      [[96,-9],[121,-9],[121,9],[104,9]]
    ])
    for(const z of sides){
      for(const u of [8,82,121])disc(plate,steel,u,(u===8?18:42)*z,-3*s,2.1,3,'z',6)
      const h=z>0?3.5:s>0?2:5
      box(head,edge,121,s*(22-h/2),z>0?42.5:-txOffset,16,h,26,1)
    }
    for(const z of sides)box(head,edge,115,s*20,z*15,25,4,7,1)
  }
  // The two short cheeks clamp all three front modules to the launch plate.
  // Viewed from +X: aim camera, bore, inverted VT03. Keep its optical frame upright.
  speed17(head,x,0,0)
  group(head,'Bore',x,0,0)
  aimCamera(head,[x-1,0,42.5],true).rotation.x=PI
  transmitter(head,[x-1,0,-txOffset])
  const vents=[-13.5,-4.5,4.5,13.5].map(y=>oct(21,1.5,1).map(([u,v])=>[u,v+y]))
  profile(head,black,x-57,0,67,oct(29,19,4),2.5,vents,1)
  for(const s of sides)box(head,black,x-57,s*19,62.5,51,2,9,1)
  box(head,edge,x-58,0,22,24,30,4,1)
  box(head,edge,x-58,0,-22.35-cheek/2,24,30,cheek,1)
  // Bring the loom through the rear opening beside the transmitter.
  const sheath=new T.CatmullRomCurve3([[113,8,-txOffset],[102,10,-39],[98,17,-35],[98,24,-35],[92,31,-36],[75,31,-39],[47,31,-36],[17,29,-25],[-7,19,-23],[-19,4,-23],[-17,-15,-20]].map(v=>new T.Vector3(...v)))
  geo(head,rubber,new T.TubeGeometry(sheath,42,5.1,12))
  for(const q of [.05,.94]){
    const a=sheath.getPointAt(q),d=sheath.getTangentAt(q)
    rod(head,black,a.clone().addScaledVector(d,-3).toArray(),a.clone().addScaledVector(d,3).toArray(),6.4,12)
  }
  for(const [u,z] of [[75,-39],[47,-36]]){
    box(head,black,u,37,z,6,2,15,1)
    for(const s of sides){
      box(head,black,u,31,z+s*6.5,6,11,2,1)
      box(head,black,u,27,z+s*9,6,2,6,1)
      disc(head,steel,u,28,z+s*9.5,1.4,1.5,'y',8)
    }
  }
}

// Fixed to the two side armour carriers. The laser windows stay above the
// shields when the longitudinal carriages separate and the turret descends.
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

export function bitLift(deck,m,poses,bar){
  sideScanners(deck)
  // Four tee runners slide between the lips of the fixed C guides in frameSlides.
  // The transverse plate, yaw bearing, goose neck and camera move together.
  const platform=group(deck,'LiftTable',0,m.hinge-m.deck,0)
  const yaw=group(platform,'Turret')
  const head=group(yaw,'GunPitch',0,m.arm,0)
  for(const s of sides){
    const bridge=group(platform,'Bridge'+(s>0?'R':'L'),0,-32,s*66)
    truss(bridge,steel,0,0,0,118,21,7,4)
    for(const k of sides){
      const runner=group(bridge,k>0?'FrontRunner'+bridge.name:'RearRunner'+bridge.name,k*48,0,0)
      box(runner,black,0,-1,-s*2,21,28,12,2)
      box(runner,steel,0,-38.5,s*4,9,103,8,1)
      box(runner,edge,0,-38.5,s*10,14,103,4,1)
      for(const y of [-11,9])disc(runner,silver,0,y,s*4,2,1.5,'z',8)
    }
    truss(platform,carbon,0,-24,s*57,117,30,5)
    for(const k of sides){
      box(platform,edge,k*36,-30,s*60,11,11,15,1)
      const gusset=group(platform,'',k*19,-30,s*55)
      gusset.rotation.y=s*PI/2
      profile(gusset,edge,0,0,0,[[0,0],[19,0],[19,-4],[5,-14],[0,-14]],5,[],1)
      disc(platform,steel,k*19,-24,s*49,2.4,2,'y',8)
    }
  }
  const pan=group(platform,'',0,-27,0);pan.rotation.x=PI/2
  profile(pan,carbon,0,0,0,[[-83,-14],[-59,-38],[-59,-52],[-49,-62],[49,-62],[59,-52],[59,52],[49,62],[-49,62],[-59,52],[-59,38],[-83,14]],6,[
    [[-50,-50],[-26,-50],[-41,-31],[-50,-23]],[[26,-50],[50,-50],[50,-23],[41,-31]],
    [[-50,50],[-26,50],[-41,31],[-50,23]],[[26,50],[50,50],[50,23],[41,31]]
  ])
  const mount=group(platform,'Yaw4310',0,-10,0)
  const driven=group(yaw,'YawPulley',0,-10,0)
  mount.rotation.x=driven.rotation.x=-PI/2
  drive(mount,driven,46,12,30,-20)
  ring(platform,steel,-46,-24,0,14,5,3,'y',32)
  disc(platform,edge,0,-22,0,30,4,'y',40)
  disc(yaw,black,0,-9,0,6,22,'y',40)
  ring(yaw,edge,0,-18,0,23,17,4,'y',32)
  ring(yaw,steel,0,-3,0,16,10,2.5,'y',32)
  disc(yaw,black,0,-1,0,44,2,'y',40)
  ring(yaw,steel,0,1,0,44.5,4,3,'y',40)
  for(let i=0;i<12;i++)disc(yaw,steel,40*Math.sin(i*PI/6),2,40*Math.cos(i*PI/6),2,2,'y',8)
  neck(yaw,head,m)
  launcher(head,m)
  poses.push(t=>{
    const v=Math.min(1,Math.max(0,(t-.13)/.87))
    const descend=v*v*(3-2*v)
    platform.position.y=m.hinge-m.deck-(m.hinge+m.arm-m.low)*descend
  })
  return {bar,yaw,head}
}
