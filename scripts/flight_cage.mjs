// Display rig derived from the 2027 team airframe. Dimensions are in mm.
// Four corner posts, braced carbon cage, underslung drive, two electronics
// decks and an independent shaft for each prop. Never export native parts.
import * as T from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const {robot_designs}=JSON.parse(readFileSync('config/rules.json','utf8'));
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend();}
};
const v=(...p)=>new T.Vector3(...p),Y=v(0,1,0),pi=Math.PI;
function material(name,color){
  const m=new T.MeshStandardMaterial({color,metalness:.34,roughness:.5});
  m.name=name;return m;
}
const carbon=material('CarbonPlate',0x222631),metal=material('MachinedAlloy',0xbfc3cd),
  frame=material('MotorHousing',0x383642),team=material('TeamPrimaryShell',0x354261),
  led=material('TeamGlow',0xff3927),pcb=material('FlightBoard',0x285955),
  wire=material('Windings',0xc67038),lens=material('Optics',0x215078),
  gold=material('Contact',0xd4a14f),guard=material('RobotMatteGraphite',0x767d8a);
led.emissive.set(0xf4170a);

function craft(design){
  const root=new T.Group(),body=new T.Group();
  root.name='Drone';body.name='DroneBody';root.add(body);
  const bins=new Map();
  function put(m,g,x=0,y=0,z=0){
    const part=g.index?g.toNonIndexed():g;
    part.deleteAttribute('uv');part.translate(x,y,z);
    if(!bins.has(m))bins.set(m,[]);
    bins.get(m).push(part);
  }
  const box=(m,x,y,z,w,h,d)=>put(m,new T.BoxGeometry(w,h,d),x,y,z);
  const disc=(m,x,y,z,r,h,n=16)=>put(m,new T.CylinderGeometry(r,r,h,n),x,y,z);
  function rod(m,p,q,r,n=6){
    const a=v(...p),b=v(...q),c=a.clone().lerp(b,.5);
    const g=new T.CylinderGeometry(r,r,a.distanceTo(b),n,1,true);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y,b.sub(a).normalize()));
    put(m,g,c.x,c.y,c.z);
  }
  function flush(parent){
    for(const [m,parts] of bins){
      const g=mergeVertices(mergeGeometries(parts));g.scale(.001,.001,.001);
      const mesh=new T.Mesh(g,m);mesh.name=(parent===body?'Airframe':'PropHub')+'_'+m.name;
      parent.add(mesh);
    }
    bins.clear();
  }
  // 60 mm motor pitch, 52 mm prop envelope and 118 x 84 mm frame on
  // the drawing. Adapt the pitch for the three in-game rotor diameters.
  const d=design.drone,r=d.rotor_radius_m*1000,span=d.size_m*500-3;
  const a=r+Math.min(4,(span-2*r)/2),h=42,k=Math.min(1,span/59);
  const thick=design.drone_count===2?1.28:design.drone_count===3?1.02:.8;
  const signs=[-1,1];
  for(const s of signs){
    for(const t of signs){
      const x=s*span,z=t*span;
      rod(carbon,[x,-h,z],[x,h,z],thick);
      for(const y of [-h,h]){
        if(t===1)rod(carbon,[x,y,-span],[x,y,span],thick);
        if(s===1)rod(carbon,[-span,y,z],[span,y,z],thick);
        box(frame,x,y,z,4.4,4.4,4.4);
        box(metal,x,y+1.8,z,3.8,1,3.8);
      }
      rod(carbon,[0,1,0],[s*a,1,t*a],2.5,10);
      rod(carbon,[s*a,1,t*a],[x,h,z],1);
      rod(carbon,[s*a,1,t*a],[x,1,z],1.5);
      disc(metal,s*a,.5,t*a,9,2);
      disc(frame,s*a,-5,t*a,7.8,10);
      disc(wire,s*a,-9,t*a,8,1.6);
      disc(metal,s*a,-11,t*a,6.9,2.4);
      disc(frame,s*a,-13.2,t*a,3.5,2.4);
      const n=Math.ceil(2*h/12);
      for(let j=1;j<n;j++){
        const y=-h+2*h*j/n;
        if(t===1)rod(guard,[x,y,-span],[x,y,span],.39,4);
        if(s===1)rod(guard,[-span,y,z],[span,y,z],.39,4);
      }
    }
    // Side trusses support the upper deck. Lattice pitch stays under 12 mm.
    for(const t of signs){
      rod(guard,[s*span,-h,t*span],[s*span,1,0],thick);
      rod(guard,[t*span,-h,s*span],[0,1,s*span],thick);
    }
    const n=Math.ceil(2*span/12);
    for(let j=1;j<n;j++){
      const u=-span+2*span*j/n;
      rod(guard,[u,s*h,-span],[u,s*h,span],.39,4);
      rod(guard,[-span,s*h,u],[span,s*h,u],.39,4);
      rod(guard,[s*span,-h,u],[s*span,h,u],.39,4);
      rod(guard,[u,-h,s*span],[u,h,s*span],.39,4);
    }
    box(team,0,2,s*span,span*1.94,5,2.6);
    box(metal,s*span,2,0,2.5,4,span*1.94);
    for(const t of signs){
      disc(gold,s*15*k,5,t*12*k,1.8,14,8);
      disc(metal,s*13*k,-5,t*12*k,1.3,10,8);
    }
  }
  box(carbon,0,2,0,44*k,2.4,42*k);
  box(pcb,0,-6,0,31*k,1.6,31*k);
  box(pcb,0,12,-4,65*k,1.5,30*k);
  box(frame,0,8,0,23*k,6,20*k);
  for(let j=-3;j<=3;j++)box(metal,3.1*j*k,6.4,-2,1.3,5,17*k);
  box(team,-4*k,24,-5,80*k,13,30*k);
  for(const s of signs)box(carbon,s*22*k,24,-5,5,14,31*k);
  box(frame,0,-23,0,17*k,10,17*k);
  box(carbon,0,-13,0,5,15,5);
  disc(lens,0,-29,0,5.5,3);
  box(frame,span-7,11,0,12,14,17);
  rod(lens,[span-2,11,0],[span+1,11,0],5,16);
  disc(frame,0,37.5,0,5,13);
  disc(carbon,0,44.5,0,12,1.5,24);
  for(let i=0;i<7;i++){
    const angle=i*pi/3,b=i===6?0:8.6;
    box(led,b*Math.cos(angle),46,b*Math.sin(angle),3.5,1.6,2.8);
  }
  flush(body);
  // Walk around the frame so parity selects diagonal pairs in both renderers.
  for(const [i,[s,t]] of [[-1,1],[-1,-1],[1,-1],[1,1]].entries()){
    const rotor=new T.Group();rotor.name='Rotor_'+i;
    rotor.position.set(s*a/1000,-.015,t*a/1000);body.add(rotor);
    disc(metal,0,0,0,3.2,3,12);
    disc(frame,0,-1.9,0,1.7,1.3,6);
    for(let j=0;j<3;j++){
      const g=new T.BoxGeometry(r-2,.8,4.6,4,1,1),pos=g.attributes.position;
      for(let l=0;l<pos.count;l++){
        const u=pos.getX(l)/(r-2)+.5,z=pos.getZ(l);
        pos.setXYZ(l,2+u*(r-2.35),pos.getY(l)+z*(.52-.37*u),
          z*(.65+.58*Math.sin(pi*u))+.9*u*u);
      }
      g.computeVertexNormals();g.rotateY(j*2*pi/3);put(frame,g);
    }
    flush(rotor);
  }
  return root;
}
for(const id of [2761,2762,2763]){
  const design=robot_designs[id],root=craft(design);
  const bounds=new T.Box3().setFromObject(root,true);
  assert(Math.max(...bounds.getSize(v()).toArray())<=design.drone.size_m);
  const data=new Uint8Array(await new GLTFExporter().parseAsync(root,{binary:true,trs:true}));
  const file=design.asset.replace('/robot-','/drone-');
  writeFileSync('frontend/public'+file,data);
  console.log(file,createHash('sha256').update(data).digest('hex').slice(0,12),bounds.getSize(v()).toArray());
}
