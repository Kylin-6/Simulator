// Rebuild the 2733 rig with the SOLIDWORKS tessellation of 哨兵11月demo/全车总装.
// node scripts/omni_drive.mjs <omni export directory> [output.glb]
// Input indices are pinned to the export and the original finished GLB below.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {Vector3,Matrix4,Color,Triangle,CatmullRomCurve3,TubeGeometry,BoxGeometry,CylinderGeometry,RingGeometry,Shape,Path,ShapeGeometry} from 'three';
import {MeshoptSimplifier as opt} from 'meshoptimizer';
await opt.ready;
opt.useExperimentalFeatures=true;

const path='frontend/public/assets/robot-2733-spec2027.glb';
const dir=process.argv[2],hash=b=>createHash('sha256').update(b).digest('hex');
const source=execFileSync('git',['show','058eb486a6c2e57969ca170eeab2f180b287924e:'+path],{maxBuffer:8<<20});
assert.equal(hash(source),'c3effae407ebeace88d1fbf04e29d0866856410e025fe21a67964e75a808b987');
const manifest=readFileSync(join(dir,'mesh.jsonl'));
assert.equal(hash(manifest),'2c1b8d61dc4ad737e1029a1113f29107ea66216b090123c7896f1263bd9d9672');
const cad=manifest.toString().trim().split(/\r?\n/).map(l=>JSON.parse(l)).filter(c=>'mesh' in c);
const length=source.readUInt32LE(12),doc=JSON.parse(source.subarray(20,20+length));
const {nodes,meshes,accessors,bufferViews}=doc;
const streams=bufferViews.map(v=>source.subarray(28+length+v.byteOffset,28+length+v.byteOffset+v.byteLength));
const get=name=>nodes.find(n=>n.name===name);
const vec=a=>new Vector3().fromArray(a);
const arm=vec(get('FoldArm').translation),head=arm.clone().add(vec(get('GunPitch').translation));
const zero=new Vector3();
// Assembly axes are in the first plate's local basis. Centre yaw at the
// turntable bearing and register height to the existing lower pitch axis.
const transform=i=>{
  const t=cad[i].tf;
  assert.equal(t[12],1);
  return new Matrix4().fromArray([...t.slice(0,3),0,...t.slice(3,6),0,...t.slice(6,9),0,...t.slice(9,12),1]);
};
const basis=new Matrix4().set(0,0,-1,0, 0,1,0,0, 1,0,0,0, 0,0,0,1);
const yaw=new Matrix4().set(-1,0,0,0, 0,0,1,0, 0,1,0,0, 0,0,0,1).multiply(transform(1).invert());
const offset=arm.clone().sub(new Vector3().setFromMatrixPosition(yaw.clone().multiply(transform(282))));
assert.ok(Math.abs(offset.x)<1e-10&&Math.abs(offset.z+.07305)<1e-10);
yaw.premultiply(new Matrix4().makeTranslation(0,offset.y,0));
const chassis=basis.clone().setPosition(vec(cad[537].tf.slice(9,12)).applyMatrix4(basis).negate());
chassis.elements[13]=yaw.elements[13];
const matrix=i=>(i>=521?chassis:yaw).clone().multiply(transform(i));
const centre=i=>new Vector3().setFromMatrixPosition(matrix(i));
const rotor=centre(69),motor=centre(547);
assert.ok(centre(308).distanceTo(head.clone().setZ(-.120))<1e-8);
assert.ok(centre(290).distanceTo(vec(get('PitchCrank').translation).setZ(.08805))<1e-8);
for(const i of [44,54,70,86])assert.ok(centre(i).setY(rotor.y).distanceTo(rotor)<1e-8);
assert.ok(centre(538).setY(0).length()<1e-8);

function read(i){
  const a=accessors[i],b=streams[a.bufferView];
  assert.ok(!a.byteOffset);
  return new ({5126:Float32Array,5123:Uint16Array,5125:Uint32Array})[a.componentType](b.buffer,b.byteOffset,b.length/(a.componentType===5123?2:4));
}
function write(i,data,n){
  const a=accessors[i];
  a.count=data.length/n;
  assert.ok(a.count&&Number.isInteger(a.count));
  a.componentType=data instanceof Float32Array?5126:data instanceof Uint32Array?5125:5123;
  if(a.min){
    a.min=Array(n).fill(Infinity);a.max=Array(n).fill(-Infinity);
    data.forEach((v,k)=>{a.min[k%n]=Math.min(a.min[k%n],v);a.max[k%n]=Math.max(a.max[k%n],v);});
  }
  streams[a.bufferView]=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
}
function extra(parent,name,translation,material=0){
  const template=meshes[get('Turret_CAD').mesh].primitives[material];
  const copy=i=>{
    const a=accessors[i],bufferView=bufferViews.push({...bufferViews[a.bufferView]})-1;
    return accessors.push({...a,bufferView})-1;
  };
  const attributes=Object.fromEntries(Object.entries(template.attributes).map(([k,i])=>[k,copy(i)]));
  const primitive={attributes,indices:copy(template.indices),material};
  const mesh=meshes.push({name,primitives:[primitive]})-1;
  get(parent).children.push(nodes.push({name,translation:translation.toArray(),mesh})-1);
}
const ink=[0x282931,.48,.27],graphite=[0x434550,.4,.4],silver=[0xcccac3,.32,.74],
  steel=[0x90929c,.34,.69],purple=[0x9571c6,.32,.54],plum=[0x614580,.36,.52],
  gold=[0xddad66,.32,.66],guide=[0x666878,.42,.23],board=[0x255755,.5,.12];
const batch=()=>({p:[],n:[],c:[],ix:[]});
// Simplify each part independently, then split sharp edges. Welding parts
// together before simplification would bridge the two races of a bearing.
function solid(out,i,origin,[rgb,rough,metal],budget){
  const c=cad[i];
  assert.ok(c.visible&&c.mesh>=0,c.name);
  const raw=readFileSync(join(dir,c.mesh+'.bin'));
  const src=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
  const xf=matrix(i),map=new Map(),points=[],ix=[];
  for(let k=0;k<src.length;k+=3){
    const p=new Vector3().fromArray(src,k).applyMatrix4(xf).sub(origin);
    const key=p.toArray().map(x=>Math.round(x*1e6)).join();
    if(!map.has(key)){map.set(key,points.length);points.push(p);}
    ix.push(map.get(key));
  }
  // Preserve the bearing apertures through which the feed crosses a pivot.
  const aperture=[152,268,269,270,273,274,275,276,277,278,279,281,326].includes(i);
  let [indices]=opt.simplify(Uint32Array.from(ix),Float32Array.from(points.flatMap(v=>v.toArray())),3,
    Math.min(ix.length,budget*3),aperture?.00018:[308,318,137].includes(i)?.00019:
      [538,547,324,321,314,275,273,274,279,277,295,319,43,69,70,290,282,328,331].includes(i)?.00050:.0015,['ErrorAbsolute','Prune']);
  if(i===156)indices=visionWindow(points,indices);
  assert.ok(indices.length,c.name);
  const paint=[...new Color(rgb).toArray().map(x=>Math.round(x*65535)),Math.round(rough*255)*256+Math.round(metal*255)];
  const clusters=new Map();
  for(let j=0;j<indices.length;j+=3){
    const ids=indices.subarray(j,j+3);
    const normal=Triangle.getNormal(points[ids[0]],points[ids[1]],points[ids[2]],new Vector3());
    if(!normal.lengthSq())continue;
    for(const v of ids){
      if(!clusters.has(v))clusters.set(v,[]);
      const list=clusters.get(v);
      let t=list.find(a=>a.axis.dot(normal)>.72);
      if(!t){
        t={axis:normal,sum:new Vector3(),index:out.p.length/3};list.push(t);
        out.p.push(...points[v].toArray());out.n.push(0,0,0);out.c.push(...paint);
      }
      t.sum.add(normal);out.ix.push(t.index);
    }
  }
  for(const list of clusters.values())for(const t of list)t.sum.normalize().toArray(out.n,3*t.index);
}
// The front sheet of shroud 156 covers the optical axis of the CS016UC
// (162). Cut only its two flat skins, centred on the existing game lens.
// Keep the side walls, VT03 and its pilot viewpoint unchanged.
function visionWindow(points,indices){
  const out=[];
  function emit(poly){
    if(poly.length<3)return;
    const base=points.length;
    points.push(...poly);
    for(let i=2;i<poly.length;i++)out.push(base,base+i-1,base+i);
  }
  const planes=[p=>p.y-.048,p=>.018-p.y,p=>p.z+.050,p=>-.080-p.z];
  let cut=0;
  for(let j=0;j<indices.length;j+=3){
    const ids=indices.subarray(j,j+3);
    let face=Array.from(ids,i=>points[i]);
    if(![.141,.143].some(x=>face.every(p=>Math.abs(p.x-x)<1e-6))||
        planes.some(f=>face.every(p=>f(p)>=0))){
      out.push(...ids);continue;
    }
    for(const f of planes){
      const outer=[],inner=[];
      for(let k=0;k<face.length;k++){
        const a=face[k],b=face[(k+1)%face.length],da=f(a),db=f(b);
        (da>=0?outer:inner).push(a);
        if((da>=0)!==(db>=0)){
          const p=a.clone().lerp(b,da/(da-db));
          outer.push(p);inner.push(p);
        }
      }
      emit(outer);face=inner;
    }
    if(face.length)cut++;
  }
  assert.ok(cut>=4);
  return Uint32Array.from(out);
}

function visionDetail(add){
  const rim=[0x555c6a,.31,.53],glass=[0x185075,.13,.36],blue=[0x11253c,.13,.33];
  const disk=(x,y,z,r,d,paint,n=20)=>add(new CylinderGeometry(r,r,d,n)
    .rotateZ(-Math.PI/2).translate(x,y,z),paint);
  const ring=(x,inner,outer,paint)=>add(new RingGeometry(inner,outer,24)
    .rotateY(Math.PI/2).translate(x,33,-65),paint);
  const sleeve=(x,r,d,paint,inside=false)=>{
    const g=new CylinderGeometry(r,r,d,24,1,true).rotateZ(-Math.PI/2).translate(x,33,-65);
    if(inside){
      const ix=g.index.array;
      for(let i=0;i<ix.length;i+=3)[ix[i],ix[i+1]]=[ix[i+1],ix[i]];
      g.computeVertexNormals();
    }
    add(g,paint);
  };
  // Square seat, turned retaining ring and recessed blue coated glass.
  const plate=new Shape().moveTo(-16,-16).lineTo(16,-16).lineTo(16,16).lineTo(-16,16).closePath();
  const hole=new Path();hole.absarc(0,0,13,0,Math.PI*2,true);plate.holes.push(hole);
  add(new ShapeGeometry(plate,12).rotateY(Math.PI/2).translate(143.1,33,-65),graphite);
  sleeve(143.9,14.7,1.8,ink);
  ring(144.8,12.9,14.7,rim);
  sleeve(142.1,12.9,5.4,ink,true);
  ring(143.9,11.2,12.95,steel);
  sleeve(141.65,11.2,4.5,ink,true);
  ring(139.6,9,11.25,rim);
  disk(139.7,33,-65,9.1,.4,glass);
  disk(139.95,33,-65,6.5,.15,blue);
  disk(140.1,36.4,-61.4,1.45,.18,[0x8fc7df,.16,.12],12);
  for(const y of [20,46])for(const z of [-78,-52])disk(143.45,y,z,1.35,.75,steel,8);
  // Fixed lead from the rear of the camera to the left service loop.
  const line=new CatmullRomCurve3([[99,41,-65],[90,41,-65],[77,42,-62],[61,42,-61],
    [42,42,-62],[14,42,-66],[-9,41,-75],[-22,37,-86],[-29,36,-96]].map(vec));
  add(new TubeGeometry(line,20,2.35,7,false),ink);
  add(new BoxGeometry(9,9,11).translate(96,41,-65),graphite);
  add(new BoxGeometry(3,8,9).translate(91,41,-65),gold);
}

// Added game wiring. Clip the antenna lead to the outer carrier (331),
// alongside its lightening window. No span crosses the moving coupler.
function decoration(out){
  return function add(g,[rgb,r,m]){
    const start=out.p.length/3;
    const paint=[...new Color(rgb).toArray().map(x=>Math.round(x*65535)),Math.round(255*r)*256+Math.round(255*m)];
    for(const n of g.attributes.position.array)out.p.push(n*.001);
    out.n.push(...g.attributes.normal.array);
    for(let i=0;i<g.attributes.position.count;i++)out.c.push(...paint);
    for(const index of g.index.array)out.ix.push(index+start);
  }
}
function antennaLead(out){
  const add=decoration(out);
  const line=new CatmullRomCurve3([[7,6,-185],[7,6,-193],[1,9,-195],[-13,14,-190],
    [-33,19,-190],[-51,24,-190],[-63,27,-192],[-70,31,-198],[-81,31,-198]].map(vec));
  add(new TubeGeometry(line,36,2,8,false),ink);
  for(const [x,y] of [[-13,14],[-33,19],[-51,24]]){
    add(new BoxGeometry(3,7,2).rotateZ(-.26).translate(x,y,-192.5),steel);
    for(const sign of [-1,1])add(new BoxGeometry(3,1.3,6).rotateZ(-.26)
      .translate(x+.75*sign,y+2.8*sign,-188.8),graphite);
  }
  add(new BoxGeometry(7,7,6).translate(7,6,-188),gold);
  add(new BoxGeometry(8,7,7).translate(-76,31,-198),graphite);
}
function put(name,material,origin,parts,ranges=[],donor=name){
  const dst=meshes[get(name).mesh].primitives.find(p=>p.material===material);
  const out=batch();
  if(ranges.length){
    const src=meshes[get(donor).mesh].primitives.find(p=>p.material===material);
    const {POSITION,NORMAL,COLOR_0}=src.attributes;
    const p=read(POSITION),n=read(NORMAL),c=read(COLOR_0),ix=read(src.indices),map=new Map();
    const shift=name===donor?zero:origin.clone().sub(head);
    for(const [start,end] of ranges)for(const i of ix.slice(start*3,end*3)){
      if(!map.has(i)){
        map.set(i,out.p.length/3);
        out.p.push(p[i*3]-shift.x,p[i*3+1]-shift.y,p[i*3+2]-shift.z);
        out.n.push(...n.subarray(i*3,i*3+3));out.c.push(...c.subarray(i*4,i*4+4));
      }
      out.ix.push(map.get(i));
    }
  }
  for(const [ids,paint,limit] of parts)for(const i of ids)solid(out,i,origin,paint,limit);
  if(name==='GunPitch_CAD'&&material===0)visionDetail(decoration(out));
  if(name==='Chassis_CAD'&&material===0)beltEnvelope(out);
  if(name==='AntennaCarrier_CAD'&&material===0)antennaLead(out);
  const {POSITION,NORMAL,COLOR_0}=dst.attributes;
  assert.ok(out.p.length/3<65536);
  write(POSITION,Float32Array.from(out.p),3);write(NORMAL,Float32Array.from(out.n),3);
  write(COLOR_0,Uint16Array.from(out.c),4);write(dst.indices,Uint16Array.from(out.ix),1);
  console.log(name,material,out.ix.length/3,out.p.length/3);
}

// Keep optics, LI01, cover and the existing wheel donors. Drop complete
// proxy solids (triangle intervals in the checked base), never clip by box.
for(const [name,z,start] of [['LeftRoller',-.038,178],['RightRoller',.036,458]]){
  const local=new Vector3(.055,0,z);
  extra('GunPitch_CAD',name,local);
  put(name,0,local.add(head),[],[[start,start+92]],'GunPitch_CAD');
  const hub=get(name);
  hub.children=[nodes.push({name:name+'CAD',mesh:hub.mesh})-1];
  delete hub.mesh;
}
put('GunPitch_CAD',0,head,[
  [[156],ink,1350],[[137],guide,1200],[[151],graphite,410],[[158],steel,690],[[319],purple,420],
  [[273],plum,240],[[256],steel,260]
],[[426,438],[448,458],[706,902],[1306,2014]]);
put('GunPitch_CAD',1,head,[
  [[152,269,270,322,326,329],steel,130],[[311,320,330],silver,84],
  [[211,223,236,248],graphite,110],[[176,157],steel,60]
],[[106,134],[172,222],[344,398]]);
put('FoldArm_CAD',0,arm,[
  [[308],guide,2450],[[277],graphite,760],[[274],purple,250],
  [[290],ink,530],[[291],graphite,170],[[292],board,100]
]);
put('FoldArm_CAD',1,arm,[
  [[324],silver,980],[[268,276],steel,200],[[301,304],silver,60]
]);
const crank=vec(get('PitchCrank').translation),rod=vec(get('PitchCoupler').translation);
put('PitchCrank_CAD',0,crank,[[[295],plum,480],[[294],steel,180]]);
put('PitchCrank_CAD',1,crank,[[[280,286],silver,96],[[296],gold,140]]);
put('PitchCoupler_CAD',0,rod,[[[283],purple,220]]);
put('PitchCoupler_CAD',1,rod,[[[284,297,298,299],silver,96],[[293,327],steel,52]]);
const carrier=vec(get('AntennaCarrier').translation),link=vec(get('AntennaLink').translation);
put('AntennaCarrier_CAD',0,carrier,[[[328,331],plum,430],[[267],ink,220]],[[386,562]]);
put('AntennaCarrier_CAD',1,carrier,[
  [[131,323],silver,110],[[121,124,130,325,334,335,336,337],steel,42],
  [[259,260,264,134,133,265,266],gold,54]
],[[208,296]]);
put('AntennaLink_CAD',0,link,[[[332],steel,240]]);
put('AntennaLink_CAD',1,link,[[[122,125,126,127],silver,66]]);
put('Turret_CAD',0,zero,[
  [[1,3,13,37,38],graphite,430],[[4,5,6,10],ink,100]
],[[558,578],[598,778],[790,814],[970,1074]]);
put('Turret_CAD',1,zero,[],[[0,374],[582,622],[810,1138]]);

// The tangential housing is stationary. The D coupling, two nine-pocket
// discs and their spacers index together on the shaft exported by part 69.
extra('Turret','OmniFeedHousing',zero);
put('OmniFeedHousing',0,zero,[[[65],graphite,580],[[86],steel,240]]);
extra('Turret','OmniFeedRotor',rotor);
put('OmniFeedRotor',0,rotor,[
  [[69,70],gold,700],[[54,76],plum,140],[[67,71,72,73,105,116,117],silver,48]
]);
extra('Turret','OmniFeedStand',zero);
put('OmniFeedStand',0,zero,[
  [[43],guide,1050],[[318],guide,1240],[[44,338],steel,380],[[45],ink,510],
  [[46,309,312,39,119],silver,90],[[275,314],steel,800],[[321,279],purple,390],
  [[282],ink,610],[[278,281,313],steel,160],[[300,310],silver,84],
  [[87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,106,107,108,109,110,111,112,113,114,115],silver,32]
]);

// The export has two pulleys but no belt solid. Draw only their common
// running envelope, between the tooth crests and the flange OD. Heights
// are the overlapping faces of parts 538 and 547, not a belt specification.
function beltEnvelope(out){
  const d=Math.atan2(motor.z,motor.x),section=[];
  for(const [origin,start] of [[motor,d-Math.PI/2],[zero,d+Math.PI/2]]){
    for(let k=0;k<=48;k++){
      const a=start+k*Math.PI/48;
      section.push([[.03762,.053655],[.040,.053655],[.040,.061505],[.03762,.061505]]
        .map(([r,y])=>new Vector3(origin.x+r*Math.cos(a),y,origin.z+r*Math.sin(a))));
    }
  }
  const color=[...new Color(0x272629).toArray().map(x=>Math.round(x*65535)),219*256+4];
  section.forEach((s,i)=>{
    const next=section[(i+1)%section.length];
    for(let j=0;j<4;j++){
      const k=(j+1)%4,base=out.p.length/3;
      const quad=[s[j],s[k],next[k],next[j]];
      const n=Triangle.getNormal(quad[0],quad[1],quad[2],new Vector3());
      for(const point of quad){out.p.push(...point.toArray());out.n.push(...n.toArray());out.c.push(...color);}
      out.ix.push(base,base+1,base+2,base,base+2,base+3);
    }
  });
}

// Both 48-tooth timing pulleys are specified in the chassis assembly.
// Part 538 is concentric with yaw, 547 turns about the offset drive shaft.
extra('Chassis','OmniYawInput',motor,1);
put('OmniYawInput',1,motor,[[[547],purple,1060]]);
extra('Turret','OmniYawOutput',zero,1);
put('OmniYawOutput',1,zero,[[[538],purple,1120],[[539,540,541],steel,210]]);
put('Chassis_CAD',0,zero,[[[521,543],graphite,360],[[544],ink,240],[[545],ink,540],[[537],steel,130]],
  [[0,3992],[4004,4276]]);
put('Chassis_CAD',1,zero,[],[[0,5122]]);

let size=0;
const chunks=[];
bufferViews.forEach((v,i)=>{
  v.byteOffset=size;v.byteLength=streams[i].length;
  chunks.push(streams[i],Buffer.alloc((-v.byteLength)&3));
  size+=(v.byteLength+3)&~3;
});
doc.buffers[0].byteLength=size;
const json=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((-json.length)&3,32);
const jl=json.length+pad.length;
const header=Buffer.from(new Uint32Array([0x46546c67,2,jl+size+28,jl,0x4e4f534a]).buffer);
const bin=Buffer.from(new Uint32Array([size,0x004e4942]).buffer);
const output=Buffer.concat([header,json,pad,bin,...chunks]);
const all=meshes.flatMap(m=>m.primitives);
console.log('2733',all.reduce((n,p)=>n+accessors[p.indices].count/3,0),'triangles',
  all.reduce((n,p)=>n+accessors[p.attributes.POSITION].count,0),'vertices',output.length,'bytes',hash(output).slice(0,12));
writeFileSync(process.argv[3]??path,output);
