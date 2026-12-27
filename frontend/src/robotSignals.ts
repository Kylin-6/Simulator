import * as THREE from 'three';
import type {Robot} from './types';

// FI02, construction manual fig. 3-37. The back is above the four windows.
// Dimensions are in metres. The mounting height is a visual setup on the rig.
export const reader={x:.12167/2,z:.10567/2,h:.0178,y:.062};
// The reference plate is sampled at draw time so skin colours and brightness
// track the same diffuser. The defaults cover rigs without separate lenses.
const red=new THREE.Color('#ff6442'),blue=new THREE.Color('#407bff');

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

// One batch for four bevels, four illuminated windows and two covers.
export function signalGeometry(capacity:number){
  const limit=capacity*10,geometry=new THREE.BufferGeometry();
  const positions=new THREE.BufferAttribute(new Float32Array(limit*12),3).setUsage(THREE.DynamicDrawUsage);
  const colors=new THREE.BufferAttribute(new Float32Array(limit*12),3).setUsage(THREE.DynamicDrawUsage);
  const indices=[];
  for(let i=0;i<4*limit;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3);
  geometry.setIndex(indices);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
  geometry.setDrawRange(0,0);
  const p=new THREE.Vector3(),lens=new THREE.Color(),base=new THREE.Color(),dark=new THREE.Color('#14151c'),rim=new THREE.Color('#272930');
  let n=0;
  function vertex(matrix:THREE.Matrix4,x:number,y:number,z:number,c:THREE.Color){
    p.set(x,y,z).applyMatrix4(matrix);
    positions.setXYZ(n,p.x,p.y,p.z);
    colors.setXYZ(n++,c.r,c.g,c.b);
  }
  function draw(root:THREE.Object3D,r:Robot,time:number,plate:THREE.MeshStandardMaterial|undefined,glow:(p:THREE.Vector3,c:THREE.Color,k:number)=>void){
    if(n>=limit*4||r.role==='aerial'||!root.visible)return;
    const matrix=root.matrixWorld;
    const {x,z,y,h}=reader,top=y+h*.5,bottom=y-h*.5;
    const power=readerPower(r,time),team=plate?.emissive??(r.team==='red'?red:blue);
    const intensity=(plate?.emissiveIntensity??1.85)*power;
    lens.copy(team).multiplyScalar(intensity);
    if(plate)lens.add(base.copy(plate.color).multiplyScalar(.3*power));
    for(const side of [-1,1]){
      const a=x*side,b=z*side;
      vertex(matrix,a,top,-z,rim);vertex(matrix,a,top,z,rim);
      vertex(matrix,a*.91,bottom,z*.91,dark);vertex(matrix,a*.91,bottom,-z*.91,dark);
      vertex(matrix,-x,top,b,rim);vertex(matrix,x,top,b,rim);
      vertex(matrix,x*.91,bottom,b*.91,dark);vertex(matrix,-x*.91,bottom,b*.91,dark);
      if(power){
        for(const v of [-1,1,1,-1])vertex(matrix,a*.98,y+(n%4<2?-.0025:.0025),v*.022,lens);
        for(const v of [-1,1,1,-1])vertex(matrix,v*.022,y+(n%4<2?-.0025:.0025),b*.98,lens);
        for(let k=-1;k<=1;k++){
          p.set(a,y,k*.014).applyMatrix4(matrix);glow(p,team,intensity);
          p.set(k*.014,y,b).applyMatrix4(matrix);glow(p,team,intensity);
        }
      }
    }
    vertex(matrix,-x,top,-z,rim);vertex(matrix,x,top,-z,rim);
    vertex(matrix,x,top,z,rim);vertex(matrix,-x,top,z,rim);
    vertex(matrix,-x*.91,bottom,-z*.91,dark);vertex(matrix,x*.91,bottom,-z*.91,dark);
    vertex(matrix,x*.91,bottom,z*.91,dark);vertex(matrix,-x*.91,bottom,z*.91,dark);
  }
  function end(){
    geometry.setDrawRange(0,n/4*6);
    for(const a of [positions,colors]){
      a.clearUpdateRanges();
      if(n){a.addUpdateRange(0,n*3);a.needsUpdate=true;}
    }
    n=0;
  }
  return {geometry,draw,end};
}
