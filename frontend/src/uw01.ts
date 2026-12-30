import * as T from 'three';
import rack from './uw01Rack.json';
import cad from './uw01Cad.json';

// The dual-arm mast mock-up is embedded in mixed
// material batches. Keep the rails, wiring, screws and the machined mast foot.
function removeMock(parent:T.Object3D,name:string,vertices:number,start:number,end:number){
  const mesh=parent.getObjectByName(name);
  if(!(mesh instanceof T.Mesh)||mesh.geometry.attributes.position.count!==vertices)
    throw Error('UW01 mount geometry changed: '+name);
  const g:T.BufferGeometry=mesh.geometry.clone(),ix=g.getIndex()!;
  if(ix.count<end*3)throw Error('UW01 mount range changed: '+name);
  const index=Array.from(ix.array);
  index.splice(start*3,(end-start)*3);
  // Drop unused vertices as well. Precise bounding boxes read all positions.
  const used=[...new Set(index)],map=new Map(used.map((id,i)=>[id,i]));
  for(const [key,attr] of Object.entries(g.attributes)){
    if(!(attr instanceof T.BufferAttribute))throw Error('Interleaved UW01 carrier');
    const size=attr.itemSize,out=attr.array.slice(0,used.length*size);
    used.forEach((id,i)=>out.set(attr.array.subarray(id*size,id*size+size),i*size));
    g.setAttribute(key,new T.BufferAttribute(out,size,attr.normalized));
  }
  g.setIndex(index.map(id=>map.get(id)!));
  if(name==='mesh_171'){
    // Route the existing wire below the plate as it passes under the case.
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++)if(p.getX(i)<-.185)p.setY(i,p.getY(i)-.006);
  }
  g.computeBoundingBox();g.computeBoundingSphere();mesh.geometry=g;
}

// R01_UW01 original SolidWorks exterior. Base centre is the origin, +Y up,
// coordinates in 0.01 mm, the short factory lead exits on the -X side.
function housing(data=cad,paint=[0x414655,0x292d38,0x171820]){
  const g=new T.BufferGeometry();
  const palette=paint.map(hex=>new T.Color(hex));
  const colors=new Float32Array(data.tone.length*3);
  data.tone.forEach((part,i)=>palette[part].toArray(colors,i*3));
  g.setAttribute('position',new T.Float32BufferAttribute(data.pos.map(v=>v/100000),3));
  g.setAttribute('normal',new T.Float32BufferAttribute(data.norm.map(v=>v/127),3));
  g.normalizeNormals();
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  g.setIndex(data.idx);
  return new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.58,metalness:.12}));
}

function bar(parent:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,paint=0x555969){
  const part=new T.Mesh(new T.BoxGeometry(w*.001,h*.001,d*.001),
    new T.MeshStandardMaterial({color:paint,roughness:.48,metalness:.42}));
  part.userData.uw01Mount=true;
  part.position.set(x*.001,y*.001,z*.001);
  parent.add(part);
}

function originMount(link:T.Object3D,node:T.Mesh){
  // ORIGIN rear bulkhead, centred between the two banks of vents.
  const carbon=new T.MeshStandardMaterial({name:'Carbon',color:0x292b32,roughness:.61});
  const web=new T.Shape();
  web.moveTo(-.174,.017);web.lineTo(-.211,.026);web.lineTo(-.218,.031);
  web.lineTo(-.218,.038);web.lineTo(-.174,.046);web.closePath();
  const slot=new T.Path();
  slot.moveTo(-.182,.024);slot.lineTo(-.206,.032);slot.lineTo(-.182,.039);
  slot.closePath();web.holes.push(slot);
  const panel=new T.ExtrudeGeometry(web,{depth:.0025,bevelEnabled:false});
  bar(link,-175,31,0,4,32,31,0x282b34);
  for(const z of [-.012,.0095]){
    const side=new T.Mesh(panel,carbon);
    side.name='UW01CarbonWeb';
    side.position.z=z;
    link.add(side);
  }
  for(const x of [-181,-211]){
    const spacer=new T.Mesh(new T.CylinderGeometry(.0035,.0035,.027,12),
      new T.MeshStandardMaterial({color:0x9296a3,roughness:.4,metalness:.5}));
    spacer.position.set(x*.001,.033,0);
    spacer.rotation.x=Math.PI/2;link.add(spacer);
  }
  const pivot=new T.Group();
  pivot.name='UW01Level';
  pivot.position.set(-.211,.033,0);
  link.add(pivot);
  bar(pivot,0,5,0,10,8,10);
  bar(pivot,0,9,0,49,3,48,0x303240);
  node.position.y=.0105;
  pivot.add(node);
}

type Seat={link:string,at:[number,number,number],angle:number,via:[number,number,number][]};
const sideSeats:Record<string,Seat>={
  '/assets/rm27/A234.glb':{link:'Turret',at:[-182,114.8,-231],angle:90,via:[[-146,110,-183],[-182,110,-190]]},
  '/assets/rm27/TDT.glb':{link:'RearBay',at:[-189,76,275],angle:-90,via:[[-170,89,202],[-170,70,237]]}
};
function sideMount(link:T.Object3D,seat:Seat,node:T.Mesh){
  const [x,y,z]=seat.at;
  const points=[...seat.via,[x,y-6,z]].map(p=>new T.Vector3(...p));
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],axis=b.clone().sub(a),mid=a.clone().lerp(b,.5);
    const tube=new T.Mesh(new T.BoxGeometry(.010,axis.length()*.001,.010),new T.MeshStandardMaterial({color:0x373949}));
    tube.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
    tube.position.copy(mid).multiplyScalar(.001);link.add(tube);
    bar(link,a.x,a.y,a.z,13,12,13,0x60577c);
  }
  bar(link,x,y-1.5,z,49,3,49,0x292b30);
  node.position.set(x*.001,y*.001,z*.001);
  node.rotation.y=T.MathUtils.degToRad(seat.angle);
  link.add(node);
}

function dreamMount(link:T.Object3D,node:T.Mesh){
  // Short strain relief at the connector. The flexible cable turns up
  // through the recess before crossing the forward lip of the grille.
  const pos=node.geometry.attributes.position;
  for(let i=0;i<pos.count;i++)if(cad.tone[i]===2&&pos.getX(i)<-.024)
    pos.setX(i,-.024+(pos.getX(i)+.024)*.064);
  node.position.set(-.146,.031,0);
  node.rotation.y=Math.PI;
  link.add(node);
}

function plate(link:T.Object3D,outline:number[][],holes:number[][][],z:number,depth:number,material:T.MeshStandardMaterial){
  const loop=(xy:number[][])=>xy.map(([x,y])=>new T.Vector2(x*.001,y*.001));
  const shape=new T.Shape(loop(outline));
  for(const hole of holes)shape.holes.push(new T.Path(loop(hole)));
  const g=new T.ExtrudeGeometry(shape,{depth:depth*.001,bevelEnabled:true,bevelThickness:.00035,bevelSize:.0004,bevelSegments:1});
  const part=new T.Mesh(g,material);
  part.userData.uw01Mount=true;
  part.position.z=z*.001;link.add(part);
}

function journal(link:T.Object3D,x:number,y:number,z:number,depth:number,r:number,paint:number){
  const pin=new T.Mesh(new T.CylinderGeometry(r*.001,r*.001,depth*.001,20),
    new T.MeshStandardMaterial({color:paint,metalness:.52,roughness:.38}));
  pin.userData.uw01Mount=true;
  pin.position.set(x*.001,y*.001,z*.001);pin.rotation.x=Math.PI/2;link.add(pin);
}

// The 300 mm upper arm itself is the driven link. The carbon follower
// connects corresponding offset pins on the yaw base and purple end bracket.
function heavyMount(root:T.Object3D,yaw:T.Object3D,node:T.Mesh){
  const shoulder=root.getObjectByName('HCRootPitch')!;
  const base=new T.Group(),rod=new T.Group(),table=new T.Group();
  const purple=new T.MeshStandardMaterial({color:0x854692,metalness:.46,roughness:.42});
  const carbon=new T.MeshStandardMaterial({name:'Carbon',color:0x302f38,metalness:.08,roughness:.6});
  const silver=0xbcbac2;
  base.position.copy(shoulder.position);yaw.add(base);
  bar(base,35,-59,121,12,12,175,0x25252d);
  plate(base,[[28,-64],[43,-64],[52,-2],[51,10],[46,15],[38,14],[34,6]],[],201,8,purple);
  rod.name='UW01Follower';
  rod.position.set(.043,.006,0);base.add(rod);
  plate(rod,[[-8,-3],[-4,-8],[4,-8],[14,-5.5],[286,-5.5],[296,-8],[304,-8],[308,-3],
    [308,3],[304,8],[296,8],[286,5.5],[14,5.5],[4,8],[-4,8],[-8,3]],[],192,4,carbon);
  table.name='UW01Coupler';
  table.position.x=root.getObjectByName('HCEndPitch')!.position.x;shoulder.add(table);
  // Seat the bearing collar on the elbow cover (outer face Z=162.58 mm).
  journal(shoulder,300,0,164.29,3.42,9,0x706680);
  journal(shoulder,300,0,187,42,6,0x4d455b);
  journal(table,0,0,210,12,7,silver);
  journal(base,43,6,199,6,6,0x3c3842);
  for(const [x,y] of [[43,6],[35,-57]]){
    journal(base,x,y,210,2,5,silver);
    journal(base,x,y,211.5,1.5,2,0x302d3c);
  }
  journal(table,43,6,201,11,6,0x3c3842);
  for(const link of [base,table]){
    journal(link,43,6,196,2,4.5,silver);
    journal(link,43,6,197,1.5,2,0x363440);
  }
  // Keep the follower pin forward of the elbow and cantilever the tray aft.
  const face=[[-134,17],[-125,11],[-36,-14],[-2,-16],[46,-2],[51,3],[51,10],[45,15],[2,23],[-134,23]];
  const cuts=[[[-11,-6],[-29,-5],[-39,12],[-14,12]],[[-52,-2],[-91,11],[-60,12]],[[14,-4],[32,2],[32,10],[14,13]]];
  for(const z of [206,232])plate(table,face,cuts,z,4,purple);
  bar(table,2,3,221,17,25,22,0x70377f);
  bar(table,-116,24.5,221,50,3,48,0x854692);
  for(const x of [1,43,-98,-131])journal(table,x,x===1?1:x===43?6:17,221,33,2.5,silver);
  node.position.set(-.116,.026,.221);
  node.rotation.y=Math.PI;
  table.add(node);
  rod.rotation.z=shoulder.rotation.z;
  table.rotation.z=-shoulder.rotation.z;
}

function legMount(link:T.Object3D,node:T.Mesh){
  // 交腿.SLDPRT: RAU bearing centre in plan, pitch-axis nut at Y=248.05 mm.
  // The fourth CAD colour group contains all seven Ø6 x 20 mm aluminium spacers.
  const support=housing(rack,[0x292d39,0x4c426a,0x797a86,0xb8bdc6]);
  support.name='UW01Rack';
  support.position.y=.477;
  link.add(support);
  node.position.set(-.179568,.548,.0838);
  link.add(node);
}

export function installUW01(root:T.Object3D,url:string){
  const carrier=root.getObjectByName('NjustUwb')??root.getObjectByName('UwbTray')??root.getObjectByName('AftBay');
  if(carrier?.userData.uw01Seat){
    if(!carrier.getObjectByName('UW01')){
      const [x,y,z,a]=carrier.userData.uw01Seat;
      const module=housing();
      module.name='UW01';
      module.position.set(x*.001,y*.001,z*.001);
      module.rotation.y=a;
      carrier.add(module);
    }
    return root;
  }
  const seat=sideSeats[url];
  const njust=url==='/assets/rm27/NJUST.glb';
  const origin=url==='/assets/rm27/ORIGIN.glb',dream=url==='/assets/rm27/DreamChaser7.glb';
  const leg=url==='/assets/rm27/balance.glb'||url==='/assets/rm27/robot-2771-spec2027.glb';
  const single=url==='/assets/robot-heavy-concept.glb';
  if(!seat&&!leg&&!single&&!njust&&!origin&&!dream&&url!=='/assets/robot-heavy-dual.glb')return root;
  const link=root.getObjectByName(seat?seat.link:leg?'Turret':single?'HCYaw':njust?'NjustUwb':origin?'OriginElectronics':dream?'YawGuard':'Chassis');
  if(!link)throw Error('Missing UW01 carrier on '+url);
  if(link.getObjectByName('UW01'))return root;
  const node=housing();
  node.name='UW01';
  if(seat){sideMount(link,seat,node);return root;}
  if(leg){legMount(link,node);return root;}
  if(single){heavyMount(root,link,node);return root;}
  if(origin){originMount(link,node);return root;}
  if(dream){dreamMount(link,node);return root;}
  if(njust){
    // The taller production case must clear the folded roof envelope.
    link.position.set(-.011,-.010,0);
    node.position.set(-.216,.067,-.119);
    node.rotation.y=Math.PI;
  }else{
    removeMock(link,'ColourBatch_45',19702,24136,24244);
    // Centre the two mounting holes over the 36 x 73 mm mast plate.
    node.position.set(-.222,.9465,-.070);
    node.rotation.y=Math.PI/2;
  }
  link.add(node);
  return root;
}
