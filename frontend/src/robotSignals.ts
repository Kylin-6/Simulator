import * as THREE from 'three';
import type {Robot} from './types';

// The GLB's FI02 origin is centred on the four windows (metres).
export const reader={x:.12167/2,z:.10567/2,h:.0178};
// The A234 export retains its own plate diffusers. The PlateFace
// exports put the front on local +Z, unlike the +X small armour mounts.
const a234Lamps=new Set(['ArmorMount_0_lamp','ArmorMount_1_lamp','ArmorMount_2_lamp','ArmorMount_3_lamp']);
const plateFaces=new Set(['PlateFace0','PlateFace1','PlateFace2','PlateFace3']);
export function plateLamp(mesh:THREE.Mesh,url:string){
  if(mesh.name==='SideArmorLamps')return true;
  if(Array.isArray(mesh.material)||mesh.material.name!=='TeamGlow')return false;
  if(url==='/assets/rm27/A234.glb')return a234Lamps.has(mesh.name);
  return frontOnZ(mesh);
}
export function frontOnZ(mesh:THREE.Mesh){
  return plateFaces.has(mesh.parent?.name??'');
}

export function readerPower(r:Robot,time:number){
  if(!r.alive||r.role==='aerial')return 0;
  // Use raw card contact, independent of the referee's award or release delay.
  return r.last_raw_zones?.length ? .62+.38*Math.cos(time*4*Math.PI) : 1;
}
