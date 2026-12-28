import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {lodKey} from './robotLod';
import {bindTrimLoom,routeA234} from './a234Loom';

// Display-only fittings in mm. Keep the authored yaw, fold, pitch and bore frames.
// These index spans are complete solids from the prepared A234 display export.
const cuts:[string,number,number,number,...number[]][]=[
  ['GunPitch_Carbon',861927438,12630,15102], // old side guards
  ['Turret_Purple',1849504025,0,4164],       // motor pulley and deck risers
  ['Turret_MachinedAlloy',3431742504,0,1236,1920,2433,2814,4713], // retain MID360 cage posts
  ['Turret_Carbon',3934814822,3216,24891],   // retain the tilted MID360 pads
  ['Turret_Steel',3940757645,0,11307],       // deck fittings and feed housing
  ['Turret_Black',4022721270,1767,3717],     // enclosed rear bay
  ['SmallYaw_Purple',1926026787,0,2745],     // output pulley and pivot
  ['SmallYaw_Carbon',1532300029,0,4293],     // distorted pivot cradle
  ['SmallYaw_Steel',1863067480,0,714],
  ['FoldArm_Carbon',2956142986,0,474],
  ['SmallYaw_Black',557922335,0,828],        // lower elbow
  ['FoldArm_Purple',195906848,0,12135],      // riser, pivots and motor cheek
  ['FoldArm_Steel',1423608929,0,768],
  ['FoldArm_Black',3117763256,0,5796],
  ['SmallYaw_MachinedAlloy',2468866502,0,228],
  ['GunPitch_Black',63598174,5835,6906],     // upper elbow
  ['MID360_0_1',382927020,834,1146],         // cable tails beyond the plugs
  ['MID360_1_1',273747807,834,1140],
];
const violet=0x9061cd,edge=0xb08ae4,carbon=0x292938,steel=0xb9bdcc,black=0x171821,alloy=0x56586b;
const pi=Math.PI,tau=2*pi;
const point=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);

// Batch each rigid piece in its own joint frame, including the fasteners.
function batch(parent:T.Object3D,name:string){
  const pieces:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,colour:number,x=0,y=0,z=0){
    const mesh=g;
    mesh.deleteAttribute('uv');
    mesh.translate(x,y,z);
    const n=mesh.getAttribute('position').count,rgb=new Float32Array(n*3),c=new T.Color(colour);
    if(!mesh.index)mesh.setIndex(Array.from({length:n},(_,i)=>i));
    for(let i=0;i<n;i++)c.toArray(rgb,i*3);
    mesh.setAttribute('color',new T.BufferAttribute(rgb,3));
    pieces.push(mesh);
  }
  function ring(x:number,y:number,z:number,inner:number,outer:number,height:number,colour:number,side=false,count=48){
    // Separate faces give the rim sharp normals without faceting the barrel.
    const faces=[
      new T.RingGeometry(inner,outer,count).rotateX(pi/2),
      new T.RingGeometry(inner,outer,count).rotateX(-pi/2).translate(0,height,0),
      new T.CylinderGeometry(outer,outer,height,count,1,true).translate(0,height/2,0),
      new T.CylinderGeometry(inner,inner,height,count,1,true).translate(0,height/2,0),
    ];
    const inside=faces[3],index=inside.index!.array;
    for(let i=0;i<index.length;i+=3)[index[i],index[i+1]]=[index[i+1],index[i]];
    inside.computeVertexNormals();
    for(const g of faces){
      if(side)g.rotateX(pi/2);
      add(g,colour,x,y,z);
    }
  }
  function finish(){
    const geometry=mergeGeometries(pieces).scale(.001,.001,.001);
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.33}));
    mesh.name=name;
    parent.add(mesh);
    return mesh;
  }
  return {add,ring,finish};
}

function guards(head:T.Object3D,plate:T.Mesh,guide:T.Mesh){
  const shield=batch(head,'A234WheelGuards');
  const left=head.getObjectByName('LeftRoller')!,right=head.getObjectByName('RightRoller')!;
  const seats=[left,right].map(n=>n.position.clone().multiplyScalar(1000));
  // Recess the underside only at the two raised 3508 bosses.
  const p=plate.geometry.getAttribute('position');
  for(let i=0;i<p.count;i++){
    if(Math.abs(p.getY(i)-.0248)>.00001)continue;
    if(seats.some(c=>Math.hypot(p.getX(i)*1000-c.x,p.getZ(i)*1000-c.z)<30))p.setY(i,.0262);
  }
  // Relieve the guide cheeks symmetrically at the nip. Retain the top and bottom lugs.
  const q=guide.geometry.getAttribute('position'),mid=(seats[0].z+seats[1].z)/2;
  for(const i of new Set(guide.geometry.index!.array.slice(0,1842))){
    const dx=Math.abs(q.getX(i)*1000-seats[0].x);
    if(dx>=30)continue;
    const z=q.getZ(i)*1000-mid;
    const limit=5+dx*dx/72;
    if(Math.abs(z)>limit)q.setZ(i,(mid+Math.sign(z)*limit)*.001);
  }
  for(const c of seats){
    const side=Math.sign(c.z-mid);
    // Two open rails and three webs around the outside of the swept tyre.
    const strip=(a:number,span:number,y:number,height:number,colour:number)=>{
      const section=[[31.5,0],[33.3,0],[33.3,height],[31.5,height],[31.5,0]];
      const g=new T.LatheGeometry(section.map(([r,h])=>new T.Vector2(r,h-height/2)),Math.max(2,Math.ceil(span*14)),a-span/2,span);
      if(side<0)g.rotateY(pi);
      shield.add(g,colour,c.x,y,c.z);
    };
    for(const y of [-11.9,12.1])strip(.25*side,1.86,y,3.6,carbon);
    for(const a of [-.65,.18,1.15])strip(a*side,.108,.1,20.4,alloy);
    for(const a of [-.15,1.11]){
      const x=c.x+32.4*Math.sin(a),z=c.z+side*32.4*Math.cos(a);
      shield.add(new T.CylinderGeometry(2.1,2.1,11.1,12),alloy,x,19.25,z);
    }
  }
  shield.finish().material.side=T.DoubleSide;
}

// The original motor barrel spans x=65.151..122.043, z=35.182..92.140.
// The driven shaft is the SmallYaw joint itself. Both share a single belt plane.
const motorX=93.597,motorZ=63.661,radius=41.25;
function transmission(major:T.Object3D,minor:T.Object3D){
  const centre=minor.position.clone().multiplyScalar(1000);
  const dx=motorX-centre.x,dz=motorZ-centre.z,angle=Math.atan2(dz,dx);
  function pulley(parent:T.Object3D,name:string,input:boolean){
    const b=batch(parent,name),bore=input?6:12;
    b.ring(0,0,0,bore,17,6.8,violet);
    b.ring(0,.7,0,33,radius,5.4,violet);
    b.ring(0,0,0,32,radius+.8,.7,edge);
    b.ring(0,6.1,0,32,radius+.8,.7,edge);
    for(let i=0;i<6;i++){
      const a=tau*i/6,x=Math.cos(a),z=Math.sin(a);
      b.add(new T.BoxGeometry(17,4.8,7).rotateY(-a),violet,25*x,3.4,25*z);
      if(input)b.add(new T.CylinderGeometry(1.6,1.6,.9,6),steel,14.5*x,7.15,14.5*z);
    }
    if(input){
      b.ring(0,6.8,0,6,10,.9,steel);
      b.add(new T.CylinderGeometry(5.95,5.95,8,24),alloy,0,4,0);
      b.add(new T.CylinderGeometry(2.8,2.8,.3,6),black,0,8.1,0);
    }
    return b.finish();
  }
  const driver=pulley(major,'A234YawDrive',true);
  driver.position.set(motorX,56.8,motorZ).multiplyScalar(.001);
  pulley(minor,'A234YawOutput',false).position.y=driver.position.y-minor.position.y;
  const belt=batch(major,'A234YawBelt'),length=Math.hypot(dx,dz);
  // Build an open belt from two tangents and two semicircles.
  const track=(r:number)=>{
    const path=new T.Path();
    path.absarc(0,0,r,pi/2,3*pi/2,false);
    path.absarc(length,0,r,-pi/2,pi/2,false);
    path.closePath();
    return path;
  };
  const shape=new T.Shape(track(radius+1.65).getPoints(24));
  shape.holes.push(track(radius+.12));
  belt.add(new T.ExtrudeGeometry(shape,{depth:5,bevelEnabled:false,curveSegments:24})
    .rotateX(pi/2).rotateY(-angle),black,centre.x,62.7,centre.z);
  // Reuse the idler seat from the alloy bracket, tangent to the inside run.
  const ix=87.9,iz=5.7,ir=radius-((ix-centre.x)*dz-(iz-centre.z)*dx)/length;
  belt.add(new T.CylinderGeometry(ir,ir,8,24),alloy,ix,60,iz);
  belt.ring(ix,64,iz,1.6,ir,.8,steel,false,24);
  belt.add(new T.CylinderGeometry(1.55,1.55,1.2,6),black,ix,64.6,iz);
  belt.finish();
  // The witness stripes stay on this tangent throughout the ±10° trim.
  const marks=batch(major,'A234BeltMarks');
  for(const d of [-2,2]){
    const offset=-(radius+1.7),run=length/2+d;
    marks.add(new T.BoxGeometry(1.35,4.8,.18).rotateY(-angle),steel,
      centre.x+run*Math.cos(angle)-offset*Math.sin(angle),60.2,
      centre.z+run*Math.sin(angle)+offset*Math.cos(angle));
  }
  marks.finish().userData.travel=[-radius*.001*dx/length,-radius*.001*dz/length];
}

export function bindA234Drive(root:T.Object3D){
  const driver=root.getObjectByName('A234YawDrive'),mark=root.getObjectByName('A234BeltMarks');
  if(!driver||!mark)return;
  const [x,z]=mark.userData.travel;
  const flex=bindTrimLoom(root);
  return (yaw:number)=>{
    flex?.(yaw);
    driver.rotation.y=yaw;
    mark.position.set(x*yaw,0,z*yaw);
  };
}

// Rebuild the load-bearing silhouettes with planar stock, using the outline
// stations of the display mesh. All coordinates below are Turret-local mm.
function carrier(major:T.Object3D){
  const frame=batch(major,'A234Carrier');
  const profile=(outline:number[][],depth:number,windows:number[][][]=[])=>{
    const loop=(points:number[][])=>points.map(([x,y])=>new T.Vector2(x,y));
    const shape=new T.Shape(loop(outline));
    for(const hole of windows)shape.holes.push(new T.Path(loop(hole)));
    return new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth});
  };
  const deck=(outline:number[][],y:number,h:number,c:number)=>{
    frame.add(profile(outline,h).rotateX(pi/2),c,0,y+h,0);
  };
  const bolt=(x:number,y:number,z:number)=>{
    frame.add(new T.CylinderGeometry(2.65,2.65,1.4,12),steel,x,y+.7,z);
    frame.add(new T.CylinderGeometry(1.32,1.32,.18,6),black,x,y+1.47,z);
  };
  // Main yaw flange, bearing lip and the twin risers under the drive deck.
  frame.ring(0,0,0,16,134.2,5,carbon,false,96);
  frame.ring(0,5,0,16,34,3,alloy);
  frame.ring(0,8,0,16,26,1.6,steel);
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    bolt(125*Math.cos(a),5,125*Math.sin(a));
  }
  const cheek=[[-8.4,5],[51.6,5],[51.6,46],[46,52.4],[-8.4,52.4]];
  const opening=[[0,13],[40,13],[42,15],[42,18],[6,42],[0,42]];
  for(const sign of [-1,1]){
    frame.add(profile(cheek,6.4,[opening]),violet,0,0,sign*55.2-3.2);
    for(const x of [-2,44])for(const y of [10,46])
      frame.add(new T.CylinderGeometry(2.5,2.5,1.6,12).rotateX(pi/2),steel,x,y,sign*59.2);
  }
  deck([[-8.4,-68.6],[55,-68.6],[64,-63],[125,35],[130.6,48],[130.6,80],
    [115,99],[95,105.4],[76,103],[-8.4,68]],52.4,3.2,carbon);
  frame.ring(30,55.6,0,12,21,1.2,alloy);
  frame.ring(motorX,55.6,motorZ,6,18,1.2,alloy);
  for(const x of [0,44])for(const z of [-55.2,55.2])bolt(x,55.6,z);

  // Keep the exported MID360 pads and cages. Derive the support tops from
  // each tilted pad plane, and the feet from the circular deck.
  for(const name of ['MID360_0','MID360_1']){
    const sensor=major.getObjectByName(name)!;
    const normal=point(0,1,0).applyQuaternion(sensor.quaternion);
    const origin=sensor.position.clone().multiplyScalar(1000).addScaledVector(normal,-29.6);
    const sign=Math.sign(origin.z);
    const foot=point(origin.x,0,origin.z).setLength(107);
    const yAt=(x:number,z:number)=>origin.y-((x-origin.x)*normal.x+(z-origin.z)*normal.z)/normal.y;
    for(const side of [-1,1]){
      const x=foot.x+side*14;
      const a=foot.z-sign*10,b=foot.z+sign*10;
      const p=origin.z-sign*24,q=origin.z+sign*15;
      // Local sketch coordinates are (-Z,Y). Both feet sit on Y=5.
      const section=[[-a,5],[-b,5],[-b,25],[-q,yAt(x,q)-10],[-q,yAt(x,q)],
        [-p,yAt(x,p)],[-p,yAt(x,p)-9],[-a,24]];
      frame.add(profile(section,4).rotateY(pi/2),0x9399a7,x-2,0,0);
      for(const z of [a,b])bolt(x,10,z);
    }
    frame.add(new T.BoxGeometry(40,5,26),alloy,foot.x,7.5,foot.z);
    frame.add(new T.BoxGeometry(32,4,38).applyQuaternion(sensor.quaternion),alloy,
      origin.x,origin.y-1.8,origin.z);
  }
  // Two stepped trays with a closed, chamfered perimeter. Separate the lip
  // from the lid so that even grazing views have no coincident faces.
  const tray=[[-44.8,-166.8],[-121.4,-119.2],[-166.8,-39.2],[-166.8,39.2],[-121.4,119.2],[-44.8,166.8]];
  // Stop at the inner face of the angled LI01 housing.
  const bay=[[-44.8,-234.2],[-128.4,-203.6],[-181.3,-142.2],[-181.3,142.2],[-128.4,203.6],[-44.8,234.2]];
  const shell=(outline:number[][],y:number,h:number)=>{
    deck(outline,y,2,alloy);
    deck(outline,y+2,h-4,carbon);
    deck(outline,y+h-2,2,0x383948);
    for(let i=0;i<outline.length;i++){
      const [x,z]=outline[i],[u,v]=outline[(i+1)%outline.length];
      const length=Math.hypot(u-x,v-z),a=Math.atan2(v-z,u-x);
      for(const d of [5,length-5]){
        const cx=x+d*Math.cos(a),cz=z+d*Math.sin(a);
        frame.add(new T.BoxGeometry(5,h-4,1.5).rotateY(-a),alloy,cx,y+h/2,cz);
      }
    }
  };
  shell(tray,52.4,33.2);
  shell(bay,85.6,45.8);
  for(const s of [-1,1]){
    for(const [x,z] of [[-53,221],[-123,196],[-173,139],[-173,65],[-53,90]])bolt(x,131.4,z*s);
    for(let i=0;i<6;i++)frame.add(new T.BoxGeometry(1,13,3),black,-44.1,110,(144+i*6)*s);
  }
  // Circular feed housing and the transfer under the lower tray.
  frame.add(new T.CylinderGeometry(46,46,47.4,48),0x424451,-74,28.7,12);
  for(const y of [5,42.4])frame.ring(-74,y,12,45.9,47,4,alloy);
  const line=new T.CubicBezierCurve3(point(-40,30,12),point(-6,30,12),point(30,24,0),point(30,55.6,0));
  frame.add(new T.TubeGeometry(line,18,11.6,16,false),alloy);
  frame.finish();
}

function armHardware(arm:T.Object3D,head:T.Object3D){
  const bracket=batch(arm,'A234ArmDrive'),pivot=batch(head,'A234PitchSeats');
  const rise=head.position.y*1000;
  const plate=new T.Shape();
  plate.absarc(0,0,22,pi,2*pi,false);
  plate.absarc(0,rise,22,0,pi,false);
  plate.closePath();
  for(const y of [0,55.9,rise]){
    const cut=new T.Path();
    cut.absarc(0,y,13,0,tau,true);
    plate.holes.push(cut);
    bracket.ring(0,y,34.6,12,17,2,violet,true);
    bracket.add(new T.CylinderGeometry(12,12,11,36).rotateX(pi/2),alloy,0,y,36.5);
    for(let i=0;i<6;i++){
      const a=tau*i/6;
      bracket.add(new T.CylinderGeometry(1.7,1.7,1.1,6).rotateX(pi/2),steel,18.6*Math.cos(a),y+18.6*Math.sin(a),36.1);
    }
  }
  bracket.add(new T.ExtrudeGeometry(plate,{depth:5.4,bevelEnabled:false,curveSegments:24}),violet,0,0,36.6);
  for(const y of [55.9,rise]){
    bracket.add(new T.CylinderGeometry(27,27,42.8,48).rotateX(pi/2),black,0,y,63.4);
    bracket.ring(0,y,84.8,9,26.6,2.2,carbon,true);
    bracket.ring(0,y,87,19.5,20.4,.4,alloy,true);
    bracket.add(new T.CylinderGeometry(9,9,3.4,32).rotateX(pi/2),alloy,0,y,86.5);
    for(let i=0;i<4;i++){
      const a=tau*i/4+pi/4;
      bracket.add(new T.CylinderGeometry(1.8,1.8,.9,6).rotateX(pi/2),steel,16*Math.cos(a),y+16*Math.sin(a),87.45);
    }
  }
  bracket.finish();
  for(const z of [-51.2,22]){
    pivot.ring(0,0,z,12.4,20,7.8,violet,true);
    for(const sign of [-1,1]){
      pivot.add(new T.BoxGeometry(19,9.6,7.8),violet,0,sign*20,z+3.9);
      pivot.add(new T.BoxGeometry(51,3.8,7.8),violet,0,sign*22.9,z+3.9);
    }
    for(let i=0;i<8;i++){
      const a=tau*i/8;
      pivot.add(new T.CylinderGeometry(1.55,1.55,.9,6).rotateX(pi/2),steel,16.4*Math.cos(a),16.4*Math.sin(a),z+8.2);
    }
  }
  pivot.add(new T.CylinderGeometry(12,12,13,36).rotateX(pi/2),alloy,0,0,25.5);
  pivot.finish();
}

function feed(minor:T.Object3D,arm:T.Object3D,head:T.Object3D){
  // Each elbow ends on the rotation axis. The circular couplings stay seated
  // when yaw, fold and pitch are scrubbed independently, in either direction.
  const lower=batch(minor,'A234FeedLower'),riser=batch(arm,'A234FeedRiser'),upper=batch(head,'A234FeedUpper');
  const height=arm.position.y*1000,rise=head.position.y*1000;
  const bore=head.getObjectByName('Bore')!.position.clone().multiplyScalar(1000);
  // Flat fork cheeks with circular seats concentric with the fold shaft.
  lower.ring(0,2.6,0,12,33,3.8,carbon);
  for(const x of [-21,21])lower.add(new T.BoxGeometry(10,3.8,93.8),carbon,x,4.5,-7.1);
  for(const z of [-54,30.8]){
    const outline=new T.Shape([[-31,6.4],[31,6.4],[31,14],[16,44],[11,49],
      [-11,49],[-16,44],[-31,14]].map(([x,y])=>new T.Vector2(x,y)));
    const hole=new T.Path();
    hole.absarc(0,height,13,0,tau,true);
    outline.holes.push(hole);
    lower.add(new T.ExtrudeGeometry(outline,{depth:3.6,bevelEnabled:false,curveSegments:18}),carbon,0,0,z);
    lower.add(new T.BoxGeometry(62,4,22),carbon,0,8.4,z<0?-43:23.4);
    for(const x of [-25,25]){
      lower.add(new T.CylinderGeometry(3,3,1.8,12).rotateX(pi/2),steel,x,13,z<0?z-.9:z+4.5);
    }
  }
  lower.add(new T.BoxGeometry(3.8,24,81.2),carbon,-24.1,18.4,-9.8);
  lower.add(new T.CylinderGeometry(12,12,5,36).rotateX(pi/2),violet,0,height,28.5);
  // Return the cross brace onto the clamp and the motor plate.
  riser.add(new T.BoxGeometry(4,12,118.6),carbon,-26.8,36,-22.7);
  riser.add(new T.BoxGeometry(16,6,7),alloy,-19.8,28.5,-82);
  riser.add(new T.BoxGeometry(4,10,7),carbon,-26.8,32,-82);
  riser.add(new T.BoxGeometry(12,12,4),carbon,-18.8,36,34.6);
  function pipe(b:ReturnType<typeof batch>,points:T.Vector3[],colour:number){
    const path=new T.CurvePath<T.Vector3>();
    for(let i=1;i<points.length;i+=3)path.add(new T.CubicBezierCurve3(points[i-1],points[i],points[i+1],points[i+2]));
    b.add(new T.TubeGeometry(path,points.length*2,11.6,20,false),colour);
    const liner=new T.TubeGeometry(path,points.length*2,9.1,16,false);
    const index=liner.index!.array;
    for(let i=0;i<index.length;i+=3)[index[i],index[i+1]]=[index[i+1],index[i]];
    liner.computeVertexNormals();
    b.add(liner,black);
  }
  pipe(lower,[point(0,0,0),point(0,21,0),point(0,height,-8),point(0,height,-27),
    point(0,height,-34),point(0,height,-44),point(0,height,-59.4)],carbon);
  lower.ring(0,6.4,0,9.1,13,3.6,alloy);
  lower.ring(0,height,-59.8,9.1,15.8,5.8,steel,true);
  lower.finish();
  const z=-82;
  pipe(riser,[point(0,0,-59.8),point(0,0,-72),point(0,10,z),point(0,23,z),
    point(0,42,z),point(0,rise-40,z),point(0,rise-24,z),
    point(0,rise-7,z),point(0,rise,-69),point(0,rise,-51.2)],violet);
  for(const y of [24,32,80,88])riser.ring(0,y,z,11.55,12.65,2,edge,false,24);
  for(const y of [26,82])riser.ring(0,y,z,11.55,13,5,alloy,false,24);
  for(const [y,end] of [[0,-59.8],[rise,-51.2]]){
    riser.ring(0,y,end-5,9.1,14.5,3,violet,true);
    riser.ring(0,y,end-2,11.6,14.8,1.6,edge,true);
  }
  riser.finish();
  pipe(upper,[point(0,0,-51.2),point(0,0,-28),point(3,bore.y,bore.z),point(25,bore.y,bore.z),
    point(30,bore.y,bore.z),point(34,bore.y,bore.z),point(38.8,bore.y,bore.z)],carbon);
  upper.ring(0,bore.y,-46,9.1,14,3,steel,true);
  upper.add(new T.CylinderGeometry(12.4,12.4,4,24,1,true).rotateZ(pi/2),alloy,30,bore.y,bore.z);
  upper.finish();
}

export function fitA234(root:T.Object3D,part:(g:T.BufferGeometry,indices:number[])=>T.BufferGeometry){
  const get=(name:string)=>root.getObjectByName(name)!;
  const meshes=cuts.map(([name])=>get(name));
  const guide=get('GunPitch_Purple');
  if(!(guide instanceof T.Mesh)||lodKey(guide.geometry)!==3268969401||
     !meshes.every((m,i)=>m instanceof T.Mesh&&lodKey(m.geometry)===cuts[i][1])||
     !get('LeftRoller')||!get('RightRoller'))return;
  for(const [i,m] of (meshes as T.Mesh[]).entries()){
    const [,,...spans]=cuts[i],g=m.geometry;
    const keep=Array.from(g.index!.array).filter((_,j)=>{
      for(let k=0;k<spans.length;k+=2)if(j>=spans[k]&&j<spans[k+1])return false;
      return true;
    });
    if(keep.length)m.geometry=part(g,keep);
    else m.removeFromParent();
  }
  const minor=get('SmallYaw'),head=get('GunPitch');
  guide.geometry=part(guide.geometry,Array.from(guide.geometry.index!.array.slice(0,2286)));
  guards(head,meshes[0] as T.Mesh,guide);
  armHardware(get('FoldArm'),head);
  transmission(get('Turret'),minor);
  carrier(get('Turret'));
  feed(minor,get('FoldArm'),head);
  routeA234(get('Turret'),minor,get('FoldArm'),head);
}
