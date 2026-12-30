// Compute a tangent normal and cavity visibility from the same seeded height
// field. The colour canvas is uploaded bottom up, so invert the V gradient.
export function normalPixels(heights:Float32Array,size:number){
  const pixels=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x;
    const l=heights[x?i-1:i+size-1],r=heights[x+1<size?i+1:i-size+1];
    const t=heights[y?i-size:i+size*(size-1)],b=heights[y+1<size?i+size:i-size*(size-1)];
    const dx=l-r,dy=b-t,inv=127.5/Math.sqrt(1+dx*dx+dy*dy);
    pixels[4*i]=127.5+dx*inv;pixels[4*i+1]=127.5+dy*inv;pixels[4*i+2]=127.5+inv;
    pixels[4*i+3]=255-110*Math.max(0,(l+r+t+b)*.25-heights[i]);
  }
  return pixels;
}

export function renderGrain(touch:boolean,detail:boolean){
  const SIZE=touch?512:1024;
  function surface(size:number){
    if(typeof document==='undefined')return new OffscreenCanvas(size,size);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    return canvas;
  }
  const random=(seed:number)=>{let s=seed>>>0||1;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};};

  // Tileable value noise in [0,1]: a cells x cells random lattice upscaled by the canvas's smoothing, with a one-cell
  // wrapped border so opposite edges meet.
  function lattice(cells:number,next:()=>number){
    const n=cells+2,small=surface(n);const ctx=small.getContext('2d')!;
    const values=Array.from({length:cells*cells},next),image=ctx.createImageData(n,n);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){const v=values[((y-1+cells)%cells)*cells+(x-1+cells)%cells]*255,o=(y*n+x)*4;image.data[o]=image.data[o+1]=image.data[o+2]=v;image.data[o+3]=255;}
    ctx.putImageData(image,0,0);
    const big=surface(SIZE);const out=big.getContext('2d',touch?{willReadFrequently:true}:undefined)!;out.imageSmoothingEnabled=true;out.imageSmoothingQuality='high';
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
  const next=random(2027),wear=fbm([[5,1],[14,.7],[31,.6]],next);
  const grain=fbm([[84,1],[205,1],[381,.7]],next),flecks=dots(touch?9250:37000,.92,next);

  const pigment=new Uint8ClampedArray(SIZE*SIZE*4);
  for(let i=0;i<SIZE*SIZE;i++){
    pigment[4*i]=128+(next()-.5)*158+flecks[i]*96;
    pigment[4*i+1]=128+grain[i]*129;
    pigment[4*i+2]=128+wear[i]*120;
    pigment[4*i+3]=255;
  }
  if(!detail)return {pigment,normal:undefined};
  for(let i=0;i<grain.length;i++)grain[i]+=.52*flecks[i]+.15*wear[i];
  return {pigment,normal:normalPixels(grain,SIZE)};
}
export type GrainPixels=ReturnType<typeof renderGrain>;
