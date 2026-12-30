import donor from './launcher3508.json';
import {fitA234} from './a234';
import * as THREE from 'three';
import {lodKey} from './robotLod';

// The equal-length arms form a parallelogram. The crank stays parallel
// to the fixed arm while its centre travels with the 4310 housing.
// One repeat per tooth, with a narrow exposed cord along each edge.
// Each robot needs its own UV phase when teammates turn independently.
function yawBelt(root:THREE.Object3D){
  const belt=root.getObjectByName('BalanceYawBelt');
  if(!(belt instanceof THREE.Mesh)||!(belt.material instanceof THREE.MeshStandardMaterial))return;
  const data=new Uint8Array(32*16*4);
  for(let j=0;j<16;j++)for(let i=0;i<32;i++){
    const edge=j===1||j===14;
    const grey=edge?244:i<3?86:i===3?236:178;
    data.set([grey,grey,edge?218:grey,255],4*(j*32+i));
  }
  const map=new THREE.DataTexture(data,32,16);
  map.wrapS=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  belt.material=belt.material.clone();
  belt.material.map=map;
  return map;
}
export function bindBalanceDrive(root:THREE.Object3D){
  const belt=yawBelt(root);
  const input=root.getObjectByName('BalanceYawInput'),yaw=root.getObjectByName('Turret');
  const crank=root.getObjectByName('BalanceCrank'),bar=root.getObjectByName('BalanceCoupler');
  return (angle:number)=>{
    // Equal pitch diameters, open belt on both chassis.
    if(input&&yaw){
      input.rotation.y=yaw.rotation.y;
      if(belt)belt.offset.x=(yaw.rotation.y*34/(2*Math.PI))%1;
    }
    if(crank&&bar){crank.rotation.z=-angle;bar.rotation.z=angle;}
  };
}

// Legacy exports only. balance.mjs builds the turntable bearing and both upright neck plates in
// the same graphite batch as the rear cover, electronics and camera bridge.
// parts.mjs merges the vertices but retains each part's index order. Keep
// exactly those three whole parts on yaw. A height cut would slice the cover
// where it overlaps the neck. Only split this precise authored topology.
export function bindBalancePitch(root:THREE.Object3D){
  const yaw=root.getObjectByName('Turret'),pitch=root.getObjectByName('GunPitch');
  const upper=root.getObjectByName('Turret_CAD');
  if(!yaw||!pitch||!upper||upper.parent!==yaw||pitch.parent!==yaw)return;
  const matte=upper.getObjectByName('Turret_CAD_1');
  if(!(matte instanceof THREE.Mesh))return;
  const key=lodKey(matte.geometry);
  // The original rig included a rectangular mock cover before the second upright.
  const second=key===308576379?2316:key===1137899753?3072:undefined;
  if(second===undefined)return;
  const source:THREE.BufferGeometry=matte.geometry;
  const index=source.index!;
  // Bearing [0,288), first upright [288,600), then a second 312-index upright.
  const fixed:number[]=[],moving:number[]=[];
  for(let i=0;i<index.count;i++){
    const neck=i<600||(i>=second&&i<second+312);
    (neck?fixed:moving).push(index.getX(i));
  }
  const neck=matte.clone(false);
  neck.name='BalanceNeck';
  neck.geometry=part(source,fixed);
  matte.geometry=part(source,moving);
  upper.add(neck);
  yaw.attach(neck);
  // Preserve the GLB's neutral pose and existing pivot. All rendering paths
  // now use the same GunPitch transform, including recoil and distant LOD.
  pitch.attach(upper);
}

function part(source:THREE.BufferGeometry,indices:number[]){
    const geometry=new THREE.BufferGeometry();
    // The fall support solver and bounds read all vertices. A shared vertex
    // stream leaves a phantom bearing under the tilting cover and vice versa.
    const vertices=[...new Set(indices)],remap=new Map(vertices.map((v,i)=>[v,i]));
    for(const [name,attribute] of Object.entries(source.attributes)){
      const {array,itemSize,normalized}=attribute;
      const data=array.slice(0,vertices.length*itemSize);
      vertices.forEach((v,i)=>data.set(array.subarray(v*itemSize,(v+1)*itemSize),i*itemSize));
      geometry.setAttribute(name,new THREE.BufferAttribute(data,itemSize,normalized));
    }
    geometry.setIndex(indices.map(v=>remap.get(v)!));
    return geometry;
}

// driveHead in scripts/rm26/vehicles.mjs keeps the hub, tyre and cap
// consecutive. TCR exports CAD solids 1187 and 1196 as two tyre shells.
// Validate the complete topology before taking any index range.
export function splitHeadRollers(root:THREE.Object3D){
  const cad=root.getObjectByName('GunPitch_CAD_1');
  const head=cad??root.getObjectByName('GunPitch_Frame')??root.getObjectByName('GunPitch_Rubber');
  if(!(head instanceof THREE.Mesh)||!head.parent)return;
  const source:THREE.BufferGeometry=head.geometry;
  const key=lodKey(source);
  const slottedTaurus=key===3740907232||key===502203856;
  const taurus=key===4162119168||key===3050626138||slottedTaurus;
  // ground_parts.mjs adds three concentric cylinders per 3508. The
  // alternate head instead uses the three tyre solids in dogleg_three.json.
  const triple=key===1361374921;
  // Taurus3 and Taurus7 with the slotted camera cantilever. The extra
  // fixed bracket triangles precede the second 52 mm roller.
  const ranges=slottedTaurus?[[0,1584],[3732,5316]]
    :taurus?[[0,1584],[2028,3612]]
    :key===3323413206?[[38805,40119],[37479,38805]]
    :(key===2468491742||key===2123154215)?[[39543,40857],[38217,39543]]
    :key===2111547809?[[0,636],[636,1272]]
    :key===2621900856?[[534,810],[1374,1650]]
    :key===3671172804?[[42864,43776],[43776,44688]]
    :key===1449873494?[[23562,24474],[24474,25386]]
    :triple?[[48288,49200],[51606,52518],[54936,55848]]:null;
  if(!ranges)return;
  const indices=Array.from(source.index!.array);
  const rest=indices.slice();
  for(const [i,[start,end]] of ranges.entries()){
    const wheel=head.clone(false);
    wheel.name=triple?'DoglegRoller'+i:i?'RightRoller':'LeftRoller';
    const side=i?1:-1;
    if(triple){
      // Centre planes of the three CAD rings, metres in the pitch frame.
      wheel.position.set(.06863,[.016438,-.033565,.016440][i],[.029251,-.000395,-.029255][i]);
    }else if(key===2111547809)wheel.position.set(.0705,-.00005,-.0139+side*.037);
    else if(key===2621900856)wheel.position.set(.055,0,-.001+side*.037);
    else if(cad)wheel.position.set(.07037,0,side*.03675);
    // TCR axes fitted to the exported 30 mm outer races (residual < 0.007 mm).
    else wheel.position.set(taurus?.060:.0645,0,side*(taurus?.032:.03675));
    wheel.geometry=part(source,indices.slice(start,end));
    wheel.geometry.translate(-wheel.position.x,-wheel.position.y,-wheel.position.z);
    head.parent.add(wheel);
    rest.fill(-1,start,end);
  }
  const fixed=rest.filter(i=>i>=0);
  if(fixed.length)head.geometry=part(source,fixed);
  else head.removeFromParent();
}


function decode3508(data:typeof donor.left){
  const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(bytes(data.position)),3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(bytes(data.normal)),3));
  geometry.setAttribute('color',new THREE.BufferAttribute(new Uint16Array(bytes(data.color)),4,true));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(data.index)),1));
  return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial(data.material));
}
const standard3508=[donor.left,donor.right,donor.motors].map(decode3508);

// Complete fixed motor solids in the remaining batches after splitHeadRollers.
// Guard the ranges with the topology of the compacted mesh.
const motorIndices=new Map<number,number[][]>([
  [202759063,[[6270,7902]]], // balance and dogleg
  [3310548459,[[534,1002],[1098,1566]]], // omni
  [606001249,[[114,234],[402,516]]],
  [511720733,[[2160,3888],[4068,5796]]], // ORIGIN
  [299205218,[[0,768]]],
  [3324836625,[[24606,27888],[27930,31170]]], // both TCR frames
  [1696537350,[[0,2526]]], // A234
  [2673898574,[[0,315],[1077,1392]]],
]);

export function install3508(root:THREE.Object3D){
  if(root.getObjectByName('Launcher3508Motors'))return;
  const kind=root.getObjectByName('Chassis')?.userData.rm27;
  if(!['balance','dogleg','omni','NJUST','ORIGIN','Taurus3','Taurus7','TCR4','TCR4Leg','A234','DreamChaser7'].includes(kind))return;
  const names=kind==='NJUST'?['DriveLeft','DriveRight']:kind==='ORIGIN'?
    ['OriginLeftRoller','OriginRightRoller']:['LeftRoller','RightRoller'];
  const [left,right]=names.map(name=>root.getObjectByName(name));
  const frame=left?.parent;
  if(!frame||!left||!right||right.parent!==frame)return;
  // DreamChaser exports both centres baked into the mesh in the head frame.
  const centre=kind==='DreamChaser7'?new THREE.Vector3(.040,0,0):
    left.position.clone().lerp(right.position,.5);
  frame.remove(left,right);
  for(const mesh of frame.children){
    if(!(mesh instanceof THREE.Mesh))continue;
    const g:THREE.BufferGeometry=mesh.geometry,key=lodKey(g);
    const ranges=key===undefined?undefined:motorIndices.get(key);
    if(ranges)mesh.geometry=part(g,Array.from(g.index!.array).filter((_,i)=>
      !ranges.some(([start,end])=>i>=start&&i<end)));
  }
  standard3508.forEach((source,i)=>{
    const mesh=source.clone();
    mesh.name=i===2?'Launcher3508Motors':names[i];
    mesh.position.copy(centre);
    // NJUST and Taurus have low covers above the bore. Mount the same
    // assembly from below to retain the folded and raised roof clearances.
    const below=kind==='NJUST'||kind==='Taurus3'||kind==='Taurus7';
    if(below)mesh.rotation.z=Math.PI;
    if(i===2)mesh.position.x+=below?donor.x:-donor.x;
    else mesh.position.z+=i?donor.offset:-donor.offset;
    frame.add(mesh);
  });
  if(kind==='A234')fitA234(root,part);
}
