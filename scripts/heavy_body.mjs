import {fixedShoulder} from './heavy_cad.mjs';
import {feedLengths,feedPoint,H01_BASE,H01_UPPER} from '../frontend/src/heavyFeed.ts';
import {sm11} from '../frontend/src/sm11.ts';
import {vt03Body,vt03Lens,vt03Ears} from './ground_parts.mjs';
import {smallArmor} from './small_armor.mjs';
import {installChassis} from './heavy_chassis.mjs';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const {PI,sin,cos}=Math;
const finish=(color,metalness=.5,roughness=.42)=>new T.MeshStandardMaterial({color,metalness,roughness});
// Linear vertex colours select the same RM27 finishes as the other CAD rigs.
const carbon=finish(0x20232d),black=finish(0x0c0f16),edge=finish(0x404653),alloy=finish(0xc9ccd2);
const white=finish(0xfaf9f2),steel=finish(0x89909c),blue=finish(0x5f508b),rubber=finish(0x11151b);
const group=(parent,x,y,z)=>{const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;};
function mesh(parent,geo,mat,x,y,z){
  const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;
}
const box=(g,m,x,y,z,w,h,d,b=0)=>mesh(g,b?new RoundedBoxGeometry(w,h,d,2,b):new T.BoxGeometry(w,h,d),m,x,y,z);
function disk(g,m,x,y,z,r,len,axis='z',n=32){
  const a=mesh(g,new T.CylinderGeometry(r,r,len,n),m,x,y,z);
  if(axis==='z')a.rotation.x=PI/2;
  if(axis==='x')a.rotation.z=-PI/2;
  return a;
}
function bar(g,m,a,b,r){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),mid=p.clone().lerp(q,.5);
  const s=disk(g,m,...mid.toArray(),r,p.distanceTo(q),'y',12);
  s.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),q.sub(p).normalize());
  return s;
}
function plate(g,m,outline,thickness,z,holes=[]){
  const path=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
  for(const [x,y,r] of holes){const h=new T.Path();h.absarc(x,y,r,0,2*PI,true);path.holes.push(h);}
  const geo=new T.ExtrudeGeometry(path,{depth:thickness,bevelEnabled:false});
  return mesh(g,geo,m,0,0,z-thickness/2);
}
function armor(g,glow,x,y,z,yaw){
  const a=group(g,x,y,z);a.rotation.y=yaw;
  const face=group(a,0,0,0);face.rotation.x=-PI/12;
  const holder=group(face,0,0,0);holder.rotation.y=-PI/2;
  smallArmor(holder,{body:black,panel:carbon,bolts:edge,lamp:glow},1);
  const digit=group(face,0,0,.0006);
  plate(digit,white,[[-.019,.032],[.003,.055],[.018,.055],[.008,-.055],[-.011,-.055],[-.003,.028],[-.019,.015]],.001,0);
}

function chassis(p){
  const g=p.base,glow=p.chassis.lamps;
  const joints=installChassis(p,{carbon,black,edge,alloy,steel,blue,rubber,group,mesh,box,disk,plate,bar});
  const tray=group(g,H01_BASE,.124,0);
  joints.set(tray,'HCFeedTray');
  const diskRoot=group(tray,-.049,0,0);
  joints.set(diskRoot,'HCFeedDisk');
  disk(tray,carbon,-.049,-.025,0,.078,.005,'y',48);
  disk(tray,edge,-.049,-.038,0,.021,.020,'y');
  const hub=group(tray,-.049,0,0);
  collar(hub,steel,0,.078,.073,.045,'y');
  disk(diskRoot,blue,0,0,0,.025,.041,'y');
  for(let i=0;i<6;i++){
    const spoke=group(diskRoot,0,0,0);
    spoke.rotation.y=(i+.5)*PI/3;
    box(spoke,alloy,.047,0,0,.044,.036,.003,.001);
  }
  collar(tray,steel,.0234,.031,.024,.0024,'y');
  for(const s of [-1,1]){
    // Face centres in the vehicle frame, shared with physics::armor_axes.
    armor(g,glow,.049775,.227564,s*.266972,s>0?0:PI);
  }
  armor(g,glow,.305247,.267564,0,PI/2);
  armor(g,glow,-.228697,.172564,0,-PI/2);
  return joints;
}

function detector(parent,glow){
  const g=group(parent,0,0,0);
  sm11(g,.304,edge,carbon,glow);
  return g;
}

// One mirrored pair per wheel. Keep the mount on the stationary frame.
function motorPlate(frame,s){
  const outline=[[-51,-21],[-38,-21],[-22,-16],[-11,-21],[11,-21],[22,-16],
    [38,-23],[56,-23],[56,-10],[46,6],[23,14],[11,21],[-11,21],[-23,14],[-47,7],[-51,3]];
  const path=points=>points.map(([x,y])=>new T.Vector2(x*.001,y*.001));
  const face=new T.Shape(path(outline));
  for(const d of [-1,1]){
    const slot=[[24,6],[35,2],[36,-2],[26,-8],[23,-6],[22,4]];
    face.holes.push(new T.Path(path(slot.map(([x,y])=>[d*x,y]))));
  }
  const panel=new T.ExtrudeGeometry(face,{depth:.006,bevelEnabled:false});
  mesh(frame,panel,edge,0,0,s*.019-.003);
  // Raised lands along the upper edges, clear of the two through windows.
  for(const d of [-1,1]){
    plate(frame,steel,[[d*.018,.013],[d*.022,.011],[d*.042,.004],[d*.041,.007],[d*.022,.014]],.0016,s*.0226);
    for(const [x,y] of [[.043,-.001],[.042,-.013]]){
      disk(frame,steel,d*x,y,s*.0228,.004,.0018,'z',12);
      disk(frame,black,d*x,y,s*.024,.0026,.002,'z',6);
    }
  }
  disk(frame,blue,0,0,s*.022,.020,.002,'z',32);
  disk(frame,steel,0,0,s*.023,.013,.003,'z',24);
  disk(frame,carbon,0,0,s*.0245,.010,.002,'z',24);
  for(let j=0;j<4;j++){
    const a=PI/4+j*PI/2,x=.016*cos(a),y=.016*sin(a);
    disk(frame,alloy,x,y,s*.0235,.0025,.0015,'z',10);
    disk(frame,black,x,y,s*.0245,.0014,.001,'z',6);
  }
  disk(frame,steel,0,0,s*.0155,.006,.003,'z',16);
}

// Three sectors of the guide tube run between the wheel contact windows.
function guideBridge(g,angle){
  const sector=group(g,0,0,0);
  sector.rotation.x=angle;
  function arc(m,inner,outer,half,start,end){
    const path=new T.Shape();
    path.absarc(0,0,outer,-half,half,false);
    path.absarc(0,0,inner,half,-half,true);
    path.closePath();
    const geo=new T.ExtrudeGeometry(path,{depth:end-start,curveSegments:24,bevelEnabled:false});
    // Map the profile's local +X to radial +Y, extrusion +Z to axial +X.
    geo.rotateZ(PI/2).rotateY(PI/2);
    mesh(sector,geo,m,start,0,0);
  }
  arc(steel,.02425,.0275,PI/12,.050,.134);
  arc(edge,.0273,.030,PI/18,.042,.138);
}

function launcher(p){
  const g=p.launcher,adapter=g.getObjectByName('launcher rear adapter');
  const ball=g.getObjectByName('42.5 mm projectile visual');
  if(adapter?.parent!==g||ball?.parent!==g||p.rotors.length!==3)throw Error('Unexpected launcher assembly');
  ball.material=finish(0xffffff,0,.42);
  g.clear().add(ball);
  flange(g);
  collar(g,edge,.030,.059,.027,.025,'x');
  // The fork tips span X = 137–149 mm. Tie all six cheeks into one
  // annular carrier and carry the open bore up to the SM11 rear face.
  collar(g,steel,.0275,.0269,.02425,.045,'x');
  for(let i=0;i<3;i++)guideBridge(g,(2*i+1)*PI/3);
  collar(g,carbon,.143,.052,.029,.012,'x');
  collar(g,steel,.150,.050,.029,.002,'x');
  collar(g,steel,.159,.0295,.02425,.050,'x');
  collar(g,edge,.155,.036,.029,.008,'x');
  collar(g,blue,.160,.032,.029,.002,'x');
  collar(g,carbon,.179,.034,.029,.010,'x');
  collar(g,alloy,.175,.035,.029,.002,'x');
  const urethane=finish(0xe3d6af,.03,.69);
  for(const rotor of p.rotors){
    // Preserve each source wheel's tangent frame. Only the tyre and hub spin.
    const frame=rotor.parent;
    frame.clear().add(rotor);
    g.add(frame);
    rotor.clear();
    const tyre=[[.020,-.013],[.0335,-.013],[.0353,-.0123],[.036,-.0105],
      [.036,.0105],[.0353,.0123],[.0335,.013],[.020,.013],[.020,-.013]];
    mesh(rotor,new T.LatheGeometry(tyre.map(a=>new T.Vector2(...a)),32).rotateX(PI/2),urethane,0,0,0);
    disk(rotor,carbon,0,0,0,.020,.027);
    for(const s of [-1,1]){
      disk(rotor,steel,0,0,s*.014,.012,.002,'z',20);
      // Off-centre hub fasteners make the spin visible without painted stripes.
      for(let j=0;j<3;j++){
        const a=j*2*PI/3;
        disk(rotor,alloy,.016*cos(a),.016*sin(a),s*.014,.0019,.001,'z',8);
      }
      motorPlate(frame,s);
      disk(frame,steel,s*.043,-.001,0,.004,.033,'z',16);
      disk(frame,edge,s*.042,-.013,0,.005,.033,'z',16);
      // Front face screws sit on the same radial lines as the fork cheeks.
      disk(frame,edge,.060,-.016,s*.019,.004,.002,'x',12);
      disk(frame,alloy,.0615,-.016,s*.019,.0025,.0015,'x',6);
    }
    disk(frame,steel,0,0,.024,.007,.003,'z',16);
    disk(frame,black,0,0,.026,.0035,.0015,'z',6);
    disk(frame,carbon,0,0,-.035,.018,.026);
    disk(frame,edge,0,0,-.049,.015,.003);
    for(const z of [-.026,-.044])disk(frame,steel,0,0,z,.0185,.002,'z',24);
    disk(frame,black,0,0,-.051,.010,.002,'z',20);
    disk(frame,steel,0,0,-.053,.005,.002,'z',12);
  }
  return {detector:detector(g,p.chassis.lamps),ball};
}
// Hollow, low-segment races. Positive and negative faces share the same bore.
function collar(g,m,at,r,bore,w,axis,curveSegments=20){
  const a=w/2;
  const shape=new T.Shape();
  shape.absarc(0,0,r,0,2*PI,false);
  const hole=new T.Path();
  hole.absarc(0,0,bore,0,2*PI,true);shape.holes.push(hole);
  const solid=new T.ExtrudeGeometry(shape,{depth:w,curveSegments,bevelEnabled:false});
  solid.translate(0,0,-a).rotateX(-PI/2);
  if(axis==='x')solid.rotateZ(-PI/2);
  if(axis==='z')solid.rotateX(PI/2);
  return mesh(g,solid,m,axis==='x'?at:0,axis==='y'?at:0,axis==='z'?at:0);
}
function flange(g){
  collar(g,steel,.003,.042,.0278,.006,'x');
  collar(g,edge,.010,.034,.0278,.008,'x');
  collar(g,carbon,.015,.054,.0278,.002,'x');
  for(let i=0;i<6;i++){
    const a=i*PI/3;
    disk(g,blue,.018,.048*sin(a),.048*cos(a),.004,.004,'x',8);
  }
}
// 1110v1201 webs are 5 mm thick and run from 36 to 264 mm.
// In this frame +Y is the back, -Y faces the folded wrist.
function armSkins(parent){
  const panel=(s)=>{
    const frame=group(parent,0,s*.0423,0);
    frame.rotation.x=PI/2;
    const corners=[[36,-63],[41,-68],[259,-68],[264,-63]];
    const relief=s<0?[[264,-42],[235,-42],[222,-51],[192,-51],
      [173,-63],[131,-63],[112,-48],[95,-19],[94,-12],[94,12],
      [95,19],[112,48],[131,63],[173,63],[192,51],[222,51],[235,42],[264,42]]:[];
    const outline=[...corners,...relief,[264,73],[259,78],[41,78],[36,73]];
    plate(frame,carbon,outline.map(([x,z])=>[x*.001,z*.001]),.005,0);
    for(const z of [-.068,.078]){
      for(const x of [.052,.086,.201,.249]){
        box(frame,edge,x,z+(z<0?.003:-.003),s*.0055,.014,.006,.006,.001);
        disk(frame,steel,x,z+(z<0?.003:-.003),-s*.0032,.0026,.0014,'z',12);
        disk(frame,black,x,z+(z<0?.003:-.003),-s*.004,.00135,.0004,'z',6);
      }
    }
  };
  panel(1);panel(-1);
}
function redrawArm(p){
  // Retain both detachable tools, their end frames and three locking jaws.
  for(const {g} of p.locks.splice(3))g.removeFromParent();
  const status=p.qc.getObjectByName('QC status ring').material;
  const moving=new Set([p.base,p.yaw,p.j1,p.endPitch,p.pinion,p.qc,p.forearm,p.roll,
    p.wrist,p.tool,p.pulley,p.gripper,p.launcher,...p.locks.map(a=>a.g)]);
  const strip=g=>{
    for(const child of [...g.children]){
      if(moving.has(child))continue;
      if(child.isMesh)child.removeFromParent();
      else strip(child);
    }
  };
  for(const g of [p.body,p.yaw,p.j1,p.endPitch,p.pinion,p.qc,p.forearm])strip(g);
  armSkins(p.j1);
  for(const s of [-1,1]){
    // CAD webs terminate at the second pitch bearing. Tie them to the
    // simulator's interchangeable 118 mm tool head.
    const cheek=group(p.j1,H01_UPPER,0,0);
    collar(cheek,blue,s>0?.081:-.071,.047,.030,.006,'z');
    collar(cheek,edge,s>0?.070:-.063,.035,.029,s>0?.016:.010,'z');

    collar(p.endPitch,steel,s*.052,.039,.030,.007,'z');
    if(s<0)disk(p.endPitch,edge,0,0,-.039,.033,.014);
    for(const y of [-.031,.031])bar(p.endPitch,carbon,[0,y,s*.039],[.085,y,s*.031],.005);
  }
  // The pinion and the output gear rotate in their own pivot frames.
  function gear(g,z,n,phase){
    const r=Math.hypot(p.pinion.position.x-.22,p.pinion.position.y)*n/47;
    collar(g,steel,z,r-.0016,.014,.009,'z');
    disk(g,blue,0,0,z,.014,.011);
    for(let i=0;i<n;i++){
      const a=(i+phase)*2*PI/n;
      box(g,alloy,r*cos(a),r*sin(a),z,.0024,.0024,.008).rotation.z=a;
      if(i%3===0)disk(g,edge,.7*r*cos(a),.7*r*sin(a),z-.005,.002,.001,'z',8);
    }
  }
  gear(p.pinion,-.018,17,.375);
  gear(p.endPitch,-.096,30,.25);
  // Output shaft runs inside the stationary cheek to the 30-tooth hub.
  disk(p.endPitch,edge,0,0,-.06825,.013,.0445);
  // A recessed carrier bolts to the motor-side web. Two ears straddle
  // the pinion outside its tooth circle and support the motor face.
  const carrier=group(p.j1,.25014897,.04985103,0);
  plate(carrier,edge,[[-.062,-.036],[-.012,-.040],[.022,-.023],[.024,.018],
    [.012,.032],[-.030,.032],[-.062,-.009]],.009,-.0785,[[0,0,.016]]);
  for(const [x,y] of [[-.032,0],[-.012,.031]]){
    disk(carrier,steel,x,y,-.094,.0035,.022);
    bar(carrier,edge,[x,y,-.106],[x*.5,y*.5,-.106],.004);
    disk(carrier,alloy,x,y,-.110,.003,.002,'z',8);
  }
  for(const [x,y] of [[-.049,-.015],[-.029,-.028],[.005,-.026]]){
    disk(carrier,alloy,x,y,-.084,.0035,.002,'z',10);
    disk(carrier,black,x,y,-.0852,.0017,.0005,'z',6);
  }
  disk(p.j1,edge,.25014897,.04985103,-.121,.025,.038);
  disk(p.j1,blue,.25014897,.04985103,-.142,.022,.004);

  // Slotted guides expose the moving rounds. Rings and four longitudinal
  // rails share the same centre line as the playback sampler.
  for(const [section,parent] of [p.yaw,p.j1,p.endPitch].entries()){
    if(section===0)continue; // The original 1125 elbow is in the fixed fork.
    const length=feedLengths[section];
    const curve=new T.CatmullRomCurve3(Array.from({length:49},(_,i)=>feedPoint(section,length*i/48)));
    const normal=new T.Vector3(...(section===0?[1,0,0]:[0,1,0]));
    for(const a of [1,-1])for(const b of [1,-1]){
      const points=Array.from({length:33},(_,i)=>{
        const u=.008+(section===2?.799:.984)*i/32,t=curve.getTangent(u);
        return curve.getPoint(u).addScaledVector(normal,.0185*a).addScaledVector(t.cross(normal),.0185*b);
      });
      mesh(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points),36,.002,6,false),alloy,0,0,0);
    }
    if(section===1){
      // Two continuous curved cheeks, with the rounds visible between them.
      for(const sign of [-1,1]){
        const path=new T.Shape();
        for(const [i,[x,y]] of [[-.014,.024],[.014,.024],[.014,.028],[-.014,.028]].entries())
          path[i?'lineTo':'moveTo'](x,y*sign);
        path.closePath();
        const rail=new T.BufferGeometry(),vertices=[],index=[];
        for(let j=0;j<=64;j++){
          const u=.01+.98*j/64,t=curve.getTangent(u).cross(normal);
          for(const v of path.getPoints().slice(0,4))
            vertices.push(...curve.getPoint(u).addScaledVector(t,v.x).addScaledVector(normal,v.y).toArray());
          if(j)for(let k=0;k<4;k++){
            const a=(j-1)*4+k,b=(j-1)*4+(k+1)%4;
            index.push(a,b,b+4,a,b+4,a+4);
          }
        }
        rail.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        rail.setIndex(sign>0?index.reverse():index);rail.computeVertexNormals();
        mesh(parent,rail,edge,0,0,0);
        for(const x of [.08,.15,.22]){
          box(parent,carbon,x,sign*.026,.112,.013,.007,.056,.001);
          disk(parent,alloy,x,sign*.030,.124,.0026,.002,'y',8);
        }
      }
    }
    const count=Math.ceil(length/.043);
    for(let i=0;i<=count;i++){
      if(section===2&&i>=count-1)continue;
      const u=.017+.966*i/count;
      const ring=group(parent,...curve.getPoint(u).toArray());
      ring.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),curve.getTangent(u));
      collar(ring,i%2?blue:edge,0,section===1?.032:.029,.0238,section===1?.008:.004,'z',12);
      if(section===1)for(const sign of [-1,1]){
        box(ring,black,sign*.032,0,0,.006,.014,.008);
        disk(ring,steel,sign*.0355,0,0,.0028,.002,'x',8);
      }
    }
  }
  // Both the camera and its saddle stay on the elbow when tools are exchanged.
  const foot=group(p.endPitch,.113-vt03Lens[0]*.001,.063-vt03Lens[1]*.001,0);
  vt03Body((geo,color,x,y,z)=>mesh(foot,geo.scale(.001,.001,.001),finish(color),
    x*.001,y*.001,z*.001),0,true);
  // Connect the two ledges behind the latch. Leave the centre over the
  // Ø94 status ring open, including the sweep of the three lock dogs.
  box(foot,edge,.017,-.002,0,.010,.004,.043);
  for(const s of [-1,1]){
    const shelf=group(foot,0,0,0);shelf.rotation.x=-PI/2;
    const outline=[[.008,.020],[.065,.020],[.070,.024],[.070,.029],
      [.066,.033],[.046,.033],[.025,.037],[.012,.037],[.008,.033]];
    const holes=[];
    for(const [x,z] of vt03Ears){
      if(z*s<0)continue;
      const u=x*.001,v=z*.001;
      holes.push([u,-v,.0016]);
      disk(foot,steel,u,-.0011,v,.0015,.0058,'y',10);
      disk(foot,alloy,u,.0031,v,.00275,.0026,'y',12);
      disk(foot,black,u,.00445,v,.00135,.0002,'y',6);
    }
    plate(shelf,edge,outline.map(([x,z])=>[x,-s*z]),.004,-.002,holes);
    // Two clamp bands per side, coaxial with the existing tapered rail pair.
    for(const x of [.054,.079]){
      const z=s*(.039-x*.008/.085);
      const band=group(p.endPitch,x,.031,z);
      band.rotation.y=s*Math.atan2(.008,.085);
      const ring=new T.Shape();ring.absarc(0,0,.0075,0,2*PI);
      const bore=new T.Path();bore.absarc(0,0,.005,0,2*PI,true);ring.holes.push(bore);
      mesh(band,new T.ExtrudeGeometry(ring,{depth:.009,curveSegments:6,bevelEnabled:false})
        .translate(0,0,-.0045).rotateY(PI/2),edge,0,0,0);
      box(band,edge,0,.0101,0,.009,.008,.009);
      disk(band,alloy,0,.010,s*.0055,.0027,.002,'z',10);
      disk(band,black,0,.010,s*.0066,.0013,.0003,'z',6);
    }
    plate(foot,carbon,[[.015,-.004],[.065,-.004],[.042,-.011],[.015,-.011]],.004,s*.032);
  }
  collar(p.endPitch,edge,.075,.034,.024,.029,'x');
  collar(p.qc,edge,-.014,.034,.026,.027,'x');
  collar(p.qc,carbon,-.023,.046,.034,.009,'x');
  collar(p.qc,status,-.023,.047,.046,.004,'x').name='QC status ring';
  collar(p.qc,steel,.00175,.0268,.0237,.0045,'x');
  // The imported fixture parks two jaws above the coupler. Export the
  // same 120-degree locked pose that bindHeavyConcept uses at rest.
  for(const [i,{g}] of p.locks.entries()){
    const a=i*2*PI/3-PI/2;
    g.rotation.set(-a,0,0);
    g.position.set(0,sin(a)*.046,cos(a)*.046);
    g.clear();
    box(g,steel,-.00325,0,0,.0305,.014,.006,.001);
    box(g,edge,.0095,0,-.007,.005,.014,.008,.0007);
    box(g,blue,-.015,0,-.007,.007,.014,.008,.001);
    disk(g,blue,-.002,0,.0035,.003,.001,'z',12);
  }
  flange(p.forearm);
  disk(p.forearm,edge,.048,0,0,.043,.064,'x');
  for(const s of [-1,1])box(p.forearm,carbon,.046,.000,s*.054,.06,.048,.012);
  disk(p.forearm,carbon,.071,0,0,.067,.011,'x');
  disk(p.forearm,blue,.084,0,0,.045,.015,'x');
}

function jaws(p){
  // The folded forearm sweeps the rear 3 mm of the palm. Keep its front
  // face at X=61 mm and all wrist, slide and fingertip frames unchanged.
  const palm=p.gripper.children.find(m=>m.position.x===.03&&m.position.y===0&&m.position.z===0);
  palm.geometry=new RoundedBoxGeometry(.058,.052,.062,3,.006);
  palm.position.x=.032;
  for(const {g,s} of p.jaws){
    // Trim the rear of the HTML finger, leaving the front edge and pivot in place.
    // The exported wrist cheek extends to X=34 mm in the roll frame.
    const root=g.children.find(m=>m.position.x===.035&&m.position.y===s*.023);
    root.geometry=new RoundedBoxGeometry(.028,.012,.028,2,.002);
    root.position.x=.049;
    // Opposite slide tongues run in separate tracks inside the palm.
    box(g,root.material,.043,s*.004,s*.006,.012,.028,.008);
    // The original pad starts at 22 mm. A 6 mm liner contacts the Ø60 waist
    // at the 100 mm TCP with the finger origins at ±14 mm, between the rails.
    box(g,rubber,.100,s*.019,0,.020,.006,.022);
  }
}
export function dressHeavyConcept(p){
  const joints=chassis(p);
  redrawArm(p);
  fixedShoulder(p,joints,{collar,group,carbon,steel,blue,edge,alloy,black});
  jaws(p);
  return {...launcher(p),joints};
}
