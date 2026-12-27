import * as THREE from 'three';
import type {Robot} from './types';

// FI02, construction manual fig. 3-37. The back is above the four windows.
// Dimensions are in metres. The mounting height is a visual setup on the rig.
export const reader={x:.12167/2,z:.10567/2,h:.0178,y:.062};
const red=new THREE.Color('#ff2510'),blue=new THREE.Color('#135bff');
const green=new THREE.Color('#81ff32');
export type SignalMount={root:THREE.Object3D;head?:THREE.Object3D;kind?:string;flash:number};

export function readerPower(r:Robot,time:number){
  if(!r.alive||r.role==='aerial')return 0;
  // Use raw card contact, independent of the referee's award or release delay.
  return r.last_raw_zones?.length?.62+.38*Math.cos(time*4*Math.PI):1;
}

// Local centres and exposed faces on the moving pitch assemblies, in mm.
// The green light is confined to the 17 mm feed and the gaps at the rollers.
const feedWindows:Record<string,readonly [number,number,number,number]>={
  balance:[70.37,0,0,66.75],dogleg:[70.37,0,0,66.75],
  A234:[70,0,-14,67],omni:[70.37,0,0,66.75],
  TDT:[36,10,0,29],NJUST:[6,11,0,47],ORIGIN:[16,-6,0,35],
};

// A single dynamic batch for every underside module and charging window.
// Only the small visible faces are sent to the GPU. No additional scene lights.
export function signalGeometry(capacity:number){
  const limit=capacity*16,geometry=new THREE.BufferGeometry();
  const positions=new THREE.BufferAttribute(new Float32Array(limit*12),3).setUsage(THREE.DynamicDrawUsage);
  const colors=new THREE.BufferAttribute(new Float32Array(limit*12),3).setUsage(THREE.DynamicDrawUsage);
  const indices=[];
  for(let i=0;i<4*limit;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3);
  geometry.setIndex(indices);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
  geometry.setDrawRange(0,0);
  const p=new THREE.Vector3(),dark=new THREE.Color('#14151c'),rim=new THREE.Color('#272930');
  let n=0;
  function vertex(matrix:THREE.Matrix4,x:number,y:number,z:number,c:THREE.Color,gain=1){
    p.set(x,y,z).applyMatrix4(matrix);
    positions.setXYZ(n,p.x,p.y,p.z);
    colors.setXYZ(n++,c.r*gain,c.g*gain,c.b*gain);
  }
  function draw(mount:SignalMount,r:Robot,time:number,glow:(p:THREE.Vector3,c:THREE.Color,k:number)=>void){
    if(n>=limit*4||r.role==='aerial')return;
    const matrix=mount.root.matrixWorld;
    const {x,z,y,h}=reader,top=y+h*.5,bottom=y-h*.5;
    const power=readerPower(r,time),team=r.team==='red'?red:blue;
    for(const side of [-1,1]){
      const a=x*side,b=z*side;
      vertex(matrix,a,top,-z,rim);vertex(matrix,a,top,z,rim);
      vertex(matrix,a*.91,bottom,z*.91,dark);vertex(matrix,a*.91,bottom,-z*.91,dark);
      vertex(matrix,-x,top,b,rim);vertex(matrix,x,top,b,rim);
      vertex(matrix,x*.91,bottom,b*.91,dark);vertex(matrix,-x*.91,bottom,b*.91,dark);
      if(power){
        for(const v of [-1,1,1,-1])vertex(matrix,a*.98,y+(n%4<2?-.0025:.0025),v*.022,team,power);
        p.set(a,y,0).applyMatrix4(matrix);glow(p,team,power*.38);
        for(const v of [-1,1,1,-1])vertex(matrix,v*.022,y+(n%4<2?-.0025:.0025),b*.98,team,power);
        p.set(0,y,b).applyMatrix4(matrix);glow(p,team,power*.38);
      }
    }
    vertex(matrix,-x*.91,bottom,-z*.91,dark);vertex(matrix,x*.91,bottom,-z*.91,dark);
    vertex(matrix,x*.91,bottom,z*.91,dark);vertex(matrix,-x*.91,bottom,z*.91,dark);
    const head=mount.head;
    if(!r.alive||!head||(r.role!=='infantry'&&r.role!=='sentry'))return;
    for(let o:THREE.Object3D|null=head;o;o=o.parent)if(!o.visible)return;
    const window=mount.kind&&feedWindows[mount.kind];
    if(!window)return;
    const [cx,cy,cz,half]=window,light=.74+.68*mount.flash;
    const m=head.matrixWorld;
    for(const side of [-1,1]){
      const z=(cz+side*half)*.001;
      // Narrow strip inside the wheel opening, following the pitch joint.
      for(const v of [-1,1,1,-1])vertex(m,cx*.001+v*.009,cy*.001+(n%4<2?-.003:.003),z,green,light);
      p.set(cx*.001,cy*.001,z).applyMatrix4(m);glow(p,green,.48*light);
    }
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
