import * as THREE from 'three';
import {fieldRelief} from './fieldOcclusion';
import {touch} from './mobile/device';

export type FieldSurface='rubber'|'aggregate'|'solid';

// Keep the measured atlas and its painted markings intact.
export function setFieldSurface(m:THREE.MeshStandardMaterial):FieldSurface|undefined{
  switch(m.name){
    case 'MeasuredField':
      if(m.map)m.map.anisotropy=touch?4:8;
      m.roughness=.96;m.metalness=0;return 'rubber';
    case 'MeasuredKerb':case 'MeasuredSide':
      m.color.set(m.name==='MeasuredKerb'?'#908e90':'#767477');
      m.roughness=.91;m.metalness=0;return 'aggregate';
    case 'Step27_Powder':
      m.color.setScalar(.68);m.roughness=.81;return 'solid';
    case 'RedFieldPaint':case 'BlueFieldPaint':case 'WhiteFieldPaint':
    case 'PadEnamel_red':case 'PadEnamel_blue':return 'solid';
  }
}

export function fieldFinish(root:THREE.Object3D,width:number,depth:number){
  const surfaces=new Map<THREE.MeshStandardMaterial,FieldSurface>();
  root.traverse(mesh=>{
    if(!(mesh instanceof THREE.Mesh))return;
    for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(!(m instanceof THREE.MeshStandardMaterial)||surfaces.has(m))continue;
      const kind=setFieldSurface(m);
      if(kind)surfaces.set(m,kind);
    }
  });
  if(!surfaces.size)return;
  return {surfaces,relief:fieldRelief(root,width,depth),grain:fieldGrain()};
}

// Ground markings come from the original atlas. Only the procedural
// microtexture needs a smaller backing buffer on touch devices.
const SIZE=touch?512:1024;
const random=(seed:number)=>{let s=seed>>>0||1;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};};

// Tileable value noise in [0,1]: a cells x cells random lattice upscaled by the canvas's smoothing, with a one-cell
// wrapped border so opposite edges meet.
function lattice(cells:number,next:()=>number){
  const n=cells+2,small=document.createElement('canvas');small.width=small.height=n;const ctx=small.getContext('2d')!;
  const values=Array.from({length:cells*cells},next),image=ctx.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const v=values[((y-1+cells)%cells)*cells+(x-1+cells)%cells]*255,o=(y*n+x)*4;image.data[o]=image.data[o+1]=image.data[o+2]=v;image.data[o+3]=255;}
  ctx.putImageData(image,0,0);
  const big=document.createElement('canvas');big.width=big.height=SIZE;const out=big.getContext('2d',touch?{willReadFrequently:true}:undefined)!;out.imageSmoothingEnabled=true;out.imageSmoothingQuality='high';
  out.drawImage(small,1,1,cells,cells,0,0,SIZE,SIZE);
  const data=out.getImageData(0,0,SIZE,SIZE).data,field=new Float32Array(SIZE*SIZE);
  for(let i=0;i<field.length;i++)field[i]=data[i*4]/255;
  return field;
}
// Fractal sum of lattices: weights per cell count, normalised to [-1, 1] around zero.
function fbm(octaves:[number,number][],next:()=>number){
  const sum=new Float32Array(SIZE*SIZE);let total=0;
  for(const [cells,weight] of octaves){const f=lattice(cells,next);total+=weight;for(let i=0;i<sum.length;i++)sum[i]+=(f[i]-.5)*2*weight;}
  for(let i=0;i<sum.length;i++)sum[i]/=total;
  return sum;
}
// Sparse round dots (pits or flecks) of 1..r px, wrapped at the edges.
function dots(count:number,radius:number,next:()=>number){
  const out=new Float32Array(SIZE*SIZE);
  for(let k=0;k<count;k++){const cx=next()*SIZE,cy=next()*SIZE,r=.6+next()*radius,depth=.5+next()*.5;
    for(let dy=-Math.ceil(r);dy<=Math.ceil(r);dy++)for(let dx=-Math.ceil(r);dx<=Math.ceil(r);dx++){const d=Math.hypot(dx,dy);if(d>r)continue;
      const x=(Math.floor(cx)+dx+SIZE)%SIZE,y=(Math.floor(cy)+dy+SIZE)%SIZE;out[y*SIZE+x]=Math.max(out[y*SIZE+x],depth*(1-d/(r+.5)));}}
  return out;
}
function texture(values:(i:number)=>[number,number,number]){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;const ctx=canvas.getContext('2d')!,image=ctx.createImageData(SIZE,SIZE);
  for(let i=0;i<SIZE*SIZE;i++){const [r,g,b]=values(i);image.data[i*4]=r;image.data[i*4+1]=g;image.data[i*4+2]=b;image.data[i*4+3]=255;}
  ctx.putImageData(image,0,0);
  const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=touch?2:8;return t;
}
// Keep the painted markings from the field models. Pack three scales
// of diffuse variation in a single linear texture, shared by floor and kerbs.
let cachedGrain:THREE.CanvasTexture|undefined;
function fieldGrain(){
  if(touch&&cachedGrain)return cachedGrain.clone();
  const next=random(2027),wear=fbm([[5,1],[14,.7],[31,.6]],next);
  const grain=fbm([[84,1],[205,1],[381,.7]],next),flecks=dots(touch?9250:37000,.92,next);
  const result=texture(i=>[
    128+(next()-.5)*158+flecks[i]*96,
    128+grain[i]*129,
    128+wear[i]*120,
  ]);
  if(touch)cachedGrain=result;
  return result;
}
