import {read,pack} from './glb_io.mjs';
import {cadParts} from './ground_parts.mjs';
import chassis from './balance_chassis.json' with {type:'json'};
import {CylinderGeometry,Shape,Path,ExtrudeGeometry,BufferGeometry,Float32BufferAttribute,Color,LatheGeometry,Vector2} from 'three';
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const digest=b=>createHash('sha256').update(b).digest('hex').slice(0,12);
const source=name=>execFileSync('git',['show','9c463e98a3b64f4a63548dfff9239758c1851c9a:frontend/public/assets/rm27/'+name+'.glb'],{maxBuffer:16<<20});

// Two identical 34-tooth pulleys, 65 mm apart. Sweep the belt around
// the common tangents. UV.x measures travel along the pitch line in teeth.
function belt(){
  const p=[],n=[],uv=[],ix=[];
  const profile=[[26.56,-2.95],[28.24,-2.95],[28.49,-2.7],[28.49,2.7],[28.24,2.95],[26.56,2.95]];
  const path=[];
  for(const half of [0,1])for(let i=0;i<=48;i++){
    const a=Math.PI*(i/48+half-.5);
    path.push([half?-65:0,Math.cos(a),Math.sin(a),half*30+17*i/48]);
  }
  path.push([0,0,-1,60]);
  for(let k=0;k<profile.length;k++){
    const a=profile[k],b=profile[(k+1)%profile.length];
    const dy=b[1]-a[1],dr=b[0]-a[0],len=Math.hypot(dr,dy);
    for(const [j,[x,c,s,u]] of path.entries()){
      const base=p.length/3;
      for(const [r,y] of [a,b]){
        p.push(x+r*c,353.5+y,r*s);
        n.push(c*dy/len,-dr/len,s*dy/len);
        uv.push(u,(y+2.95)/5.9);
      }
      if(j)ix.push(base-2,base-1,base,base,base-1,base+1);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(p,3));
  g.setAttribute('normal',new Float32BufferAttribute(n,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setIndex(ix);
  return g;
}

// The 305 chassis has a wider deck. Only the seating footprint changes.
function mount(){
  const parts=[];
  for(const i of [139,145,150,181,182,183]){
    const part=chassis.Chassis_CAD[i];
    cadParts([part],part.material===0?'RobotMatteGraphite':'MachinedAlloy',parts);
  }
  // Retain the 2771 corner cuts, offset left-hand mounting holes,
  // right-hand service window and the circular cable pass-through.
  const plate=new Shape();
  const contour=[[-108,-41],[-97,-52],[97,-52],[108,-41],[108,41],[97,52],[-97,52],[-108,41]];
  contour.forEach(([x,z],i)=>i?plate.lineTo(x,z):plate.moveTo(x,z));
  plate.closePath();
  function bore(x,z,r,segments=12){
    const hole=new Path();
    for(let j=0;j<segments;j++){
      const a=j*2*Math.PI/segments,u=x+r*Math.cos(a),v=z+r*Math.sin(a);
      if(j)hole.lineTo(u,v);else hole.moveTo(u,v);
    }
    hole.closePath();plate.holes.push(hole);
  }
  bore(-65,0,31.1,64);bore(0,0,30.5,64);bore(91,0,6,20);
  const slot=new Path();
  [[49,-22],[54,-27],[74,-27],[79,-22],[79,22],[74,27],[54,27],[49,22]].forEach(([x,z],j)=>
    j?slot.lineTo(x,z):slot.moveTo(x,z));
  slot.closePath();plate.holes.push(slot);
  function hardware(g,color=0x89909c){
    g.deleteAttribute('uv');
    parts.push({g:mergeVertices(g),color});
  }
  for(const x of [-98,98])for(const sign of [-1,1]){
    const z=40*sign+(x<0?1.68108:0);
    bore(x,-z,3,16); // Rotating the extruded plate maps local Y to -Z.
    // The former 4 mm deck cover was removed. Seat directly on the roof.
    const profile=[[3,325.5],[6.4,325.5],[6.8,325.9],[6.8,332.1],[6.4,332.5],[3,332.5],[3,325.5]];
    hardware(new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y)),16).translate(x,0,z));
    hardware(new CylinderGeometry(2.8,2.8,13,12).translate(x,332,z),0x404653);
  }
  // DM4310 carrier tapped holes and bearing-retainer holes in the
  // two CAD parts above, including the omitted sixth hole by the output.
  function socket(x,z,y,base){
    bore(x,z,1.7);
    hardware(new CylinderGeometry(1.48,1.48,y-base,8).translate(x,(y+base)/2,z),0x404653);
    hardware(new CylinderGeometry(2.75,3,1.9,12).translate(x,y+.95,z),0xc9ccd2);
    hardware(new CylinderGeometry(1.45,1.45,.13,6).translate(x,y+1.94,z),0x0c0f16);
  }
  for(let j=1;j<6;j++){
    const a=j*Math.PI/3;
    socket(-65+35*Math.cos(a),35*Math.sin(a),338.5,332.5);
  }
  for(let j=0;j<8;j++){
    const a=(j+.5)*Math.PI/4;
    socket(35.65*Math.cos(a),35.65*Math.sin(a),348.5,332.5);
  }
  hardware(new ExtrudeGeometry(plate,{depth:6,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,332.5,0),0x36383f);
  return parts;
}

export function yawDrive(bytes,dog){
  const {doc,data,node}=read(bytes);
  const offset=node('Turret').translation[1];
  const addStream=(array,type,componentType,extra={})=>{
    const bufferView=data.length;
    data.push(Buffer.from(array.buffer,array.byteOffset,array.byteLength));
    doc.bufferViews.push({buffer:0,byteLength:array.byteLength});
    return doc.accessors.push({bufferView,count:array.length/({VEC2:2,VEC3:3,VEC4:4,SCALAR:1}[type]),type,componentType,...extra})-1;
  };
  function attach(parent,name,translation,prim){
    const mesh=doc.meshes.push({name,primitives:[prim]})-1;
    node(parent).children.push(doc.nodes.push({name,translation,mesh})-1);
  }
  function geometry(name,parts,material){
    const positions=[],normals=[],colors=[],uv=[],indices=[];
    for(const {g,color} of parts){
      const base=positions.length/3;
      for(const v of g.attributes.position.array)positions.push(v*.001);
      normals.push(...g.attributes.normal.array);
      if(g.attributes.uv&&name==='BalanceYawBelt')uv.push(...g.attributes.uv.array);
      else{
        const rgb=new Color(color).toArray().map(v=>Math.round(v*65535));
        const finish=color===0x36383f?102*256+79:color===0x0c0f16?150*256+26:
          color===0x404653?92*256+133:color===0xc9ccd2?82*256+189:87*256+176;
        for(let i=0;i<g.attributes.position.count;i++)colors.push(...rgb,finish);
      }
      for(const i of g.index.array)indices.push(base+i);
    }
    const pos=Float32Array.from(positions),bounds={min:[],max:[]};
    for(let j=0;j<3;j++){
      const axis=pos.filter((_,i)=>i%3===j);
      bounds.min.push(Math.min(...axis));bounds.max.push(Math.max(...axis));
    }
    const attributes={POSITION:addStream(pos,'VEC3',5126,bounds),NORMAL:addStream(Float32Array.from(normals),'VEC3',5126)};
    if(uv.length)attributes.TEXCOORD_0=addStream(Float32Array.from(uv),'VEC2',5126);
    else attributes.COLOR_0=addStream(Uint16Array.from(colors),'VEC4',5123,{normalized:true});
    attach('Chassis',name,[0,offset,0],{attributes,material,indices:addStream(Uint16Array.from(indices),'SCALAR',5123)});
    console.log(name,indices.length/3,positions.length/3);
  }
  if(dog){
    const donor=read(source('balance'));
    for(const name of ['BalanceNeck','BalanceYawInput','BalanceYawOutput']){
      const part=donor.node(name);
      const [prim]=structuredClone(donor.doc.meshes[part.mesh].primitives);
      assert.equal(doc.materials[prim.material].name,donor.doc.materials[prim.material].name);
      const copy=i=>{
        const a=donor.doc.accessors[i],bufferView=data.length;
        data.push(donor.data[a.bufferView]);
        doc.bufferViews.push({...donor.doc.bufferViews[a.bufferView]});
        return doc.accessors.push({...a,bufferView})-1;
      };
      prim.indices=copy(prim.indices);
      for(const k in prim.attributes)prim.attributes[k]=copy(prim.attributes[k]);
      if(name==='BalanceNeck')doc.meshes[node(name).mesh].primitives=[prim];
      else if(name==='BalanceYawInput')attach('Chassis',name,[part.translation[0],offset,0],prim);
      else attach('Turret',name,part.translation,prim);
    }
    geometry('DoglegYawMount',mount(),doc.materials.findIndex(m=>m.name==='MachinedAlloy'));
  }
  const rubber=doc.materials.push({name:'YawBeltRubber',pbrMetallicRoughness:{baseColorFactor:[.022,.023,.028,1],metallicFactor:.04,roughnessFactor:.71}})-1;
  geometry('BalanceYawBelt',[{g:belt()}],rubber);
  // Drop the superseded bearing mesh from the binary too.
  if(dog){
    assert.ok(!doc.animations&&!doc.skins&&!doc.images);
    const ids=new Map(),views=[],streams=[],accessors=[];
    function keep(i){
      if(!ids.has(i)){
        const a=doc.accessors[i];
        views.push(doc.bufferViews[a.bufferView]);streams.push(data[a.bufferView]);
        ids.set(i,accessors.push({...a,bufferView:views.length-1})-1);
      }
      return ids.get(i);
    }
    for(const mesh of doc.meshes)for(const prim of mesh.primitives){
      prim.indices=keep(prim.indices);
      for(const k in prim.attributes)prim.attributes[k]=keep(prim.attributes[k]);
    }
    doc.accessors=accessors;doc.bufferViews=views;
    return pack(doc,streams);
  }
  return pack(doc,data);
}

if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  for(const name of ['balance','balance-three']){
    const path='frontend/public/assets/rm27/'+name+'.glb',base=source(name),result=yawDrive(base,false);
    assert.ok([digest(base),digest(result)].includes(digest(readFileSync(path))));
    writeFileSync(path,result);
    console.log(name,digest(result));
  }
}
