import * as THREE from 'three';
import type {Robot} from './types';

// FI02, construction manual fig. 3-37. The back is above the four windows.
// Dimensions are in metres. The mounting height is a visual setup on the rig.
export const reader={x:.12167/2,z:.10567/2,h:.0178,y:.062};
// Chassis-local contact planes and standoff dimensions in mm, measured
// on the deployed GLBs. The top of the reader sits below the contact plane.
type Seat=[plane:number,drop:number,x:number,z:number,halfWidth?:number,halfDepth?:number];
const seats:Record<string,Seat>={
  '/assets/rm27/balance.glb':[170,6,55,32,3],
  '/assets/rm27/balance-three.glb':[170,6,55,32,3],
  '/assets/robot-heavy-concept.glb':[72.919,4,25,40,4,2],
  '/assets/robot-heavy-dual.glb':[167,26,24,33],
  '/assets/robot-2711-spec2027.glb':[131,22,34,36],
  '/assets/robot-2712-spec2027.glb':[131,22,34,36],
  '/assets/robot-2733-spec2027.glb':[90,16,45,34],
  '/assets/rm27/NJUST.glb':[-49,4,30,20],
  '/assets/rm27/ORIGIN.glb':[-52,5,36,30],
  '/assets/rm27/Taurus3.glb':[-49.5,6,36,30],
  '/assets/rm27/Taurus7.glb':[-49.5,6,36,30],
  '/assets/rm27/TCR4.glb':[-49.5,5,36,30],
  '/assets/rm27/TCR4Leg.glb':[-49.5,5,36,30],
  '/assets/rm27/robot-2771-spec2027.glb':[140.8,26,40,32],
  '/assets/rm27/robot-2771-three.glb':[140.8,26,40,32],
  '/assets/rm27/A234.glb':[26,3,24,20,4,4],
  '/assets/rm27/TDT.glb':[-43.5,4,36,30],
  // Straddle the moving lift and leave space below its grille at full stroke.
  '/assets/rm27/DreamChaser7.glb':[-44,28,26,44,5,3],
};

class ReaderMount extends THREE.Object3D{
  readonly feet:{x:number,z:number,w:number,d:number,left:number,right:number}[]=[];
  constructor(url:string,seat:Seat){
    super();
    const [plane,drop,x,z,w=6,d=5]=seat;
    this.position.y=(plane-drop)/1000-reader.h/2-reader.y;
    // The stock mast rails sweep through the centre of the lower deck.
    if(url==='/assets/robot-2711-spec2027.glb'||url==='/assets/robot-2712-spec2027.glb')this.position.x=-.11;
    if(url==='/assets/rm27/A234.glb')this.rotation.y=Math.PI/2;
    for(const u of [-x,x])for(const v of [-z,z]){
      // H_01 has two shallow slopes meeting at x=10.2 mm.
      const [left,right]=url==='/assets/robot-heavy-concept.glb'
        ?(u<0?[.348,.2769]:[.3195,.493]):[0,0];
      this.feet.push({x:u/1000,z:v/1000,w:w/1000,d:d/1000,left:(drop+left)/1000,right:(drop+right)/1000});
    }
  }
}
export function mountReader(body:THREE.Object3D,url:string){
  const seat=seats[url];
  if(!seat)return;
  const mount=new ReaderMount(url,seat);
  body.add(mount);
  return mount;
}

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
  const limit=capacity*(10+4*4),geometry=new THREE.BufferGeometry();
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
  const alloy=new THREE.Color('#727882'),shade=new THREE.Color('#474d57');
  function draw(root:THREE.Object3D,r:Robot,time:number,plate:THREE.MeshStandardMaterial|undefined,glow:(p:THREE.Vector3,c:THREE.Color,k:number)=>void){
    if(n>=limit*4||r.role==='aerial'||!root.visible)return;
    const matrix=root.matrixWorld;
    const {x,z,y,h}=reader,top=y+h*.5,bottom=y-h*.5;
    // Open ends meet the cover and deck directly, avoiding coplanar faces.
    if(root instanceof ReaderMount)for(const foot of root.feet){
      const {x,z,w,d,left,right}=foot;
      for(const side of [-1,1]){
        const a=x+side*w,b=z+side*d,height=side<0?left:right;
        vertex(matrix,a,top,z-d,shade);vertex(matrix,a,top,z+d,shade);
        vertex(matrix,a,top+height,z+d,shade);vertex(matrix,a,top+height,z-d,shade);
        vertex(matrix,x-w,top,b,alloy);vertex(matrix,x+w,top,b,alloy);
        vertex(matrix,x+w,top+right,b,alloy);vertex(matrix,x-w,top+left,b,alloy);
      }
    }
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
