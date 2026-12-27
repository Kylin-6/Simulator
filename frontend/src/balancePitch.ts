import * as THREE from 'three';
import {lodKey} from './robotLod';

// balance.mjs builds the turntable bearing and both upright neck plates in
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
  const second=key===2402386939?2316:key===1137899753?3072:undefined;
  if(second===undefined)return;
  const source:THREE.BufferGeometry=matte.geometry;
  const index=source.index!;
  // Bearing [0,288), first upright [288,600), then a second 312-index upright.
  const fixed:number[]=[],moving:number[]=[];
  for(let i=0;i<index.count;i++){
    const neck=i<600||(i>=second&&i<second+312);
    (neck?fixed:moving).push(index.getX(i));
  }
  const part=(indices:number[])=>{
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
  };
  const neck=matte.clone(false);
  neck.name='BalanceNeck';
  neck.geometry=part(fixed);
  matte.geometry=part(moving);
  upper.add(neck);
  yaw.attach(neck);
  // Preserve the GLB's neutral pose and existing pivot. All rendering paths
  // now use the same GunPitch transform, including recoil and distant LOD.
  pitch.attach(upper);
}
