// World-space billboard vertices. Keep integration in doubles, just as with
// Vector3, and round only at the interleaved vertex buffer boundary.
type XYZ={x:number;y:number;z:number};
export type SpriteInput={p:XYZ;v:XYZ;age:number;life:number;s0:number;s1:number;
  c0:number[];c1:number[];a:number;drag:number;g:number;seed:number;fadeIn:number};
const enum S {X,Y,Z,VX,VY,VZ,Age,Life,Start,End,Red,Green,Blue,R1,G1,B1,Opacity,Drag,Gravity,Seed,Fade,Source}
const STRIDE=S.Source+1,VERTEX=9;
export function spritePage(capacity:number){
  return {count:0,prior:0,state:new Float64Array(capacity*STRIDE),vertices:new Float32Array(capacity*VERTEX)};
}
export type SpritePage=ReturnType<typeof spritePage>;
export type SpriteJob={glow:SpritePage;smoke:SpritePage;dt:number};
export function transfers(job:SpriteJob){
  return [job.glow.state.buffer,job.glow.vertices.buffer,job.smoke.state.buffer,job.smoke.vertices.buffer];
}
export function copyPage(dst:SpritePage,src:SpritePage){
  dst.count=src.count;
  dst.state.set(src.state.subarray(0,src.count*STRIDE));
}
function shade(page:SpritePage,i:number){
  const a=page.state,b=page.vertices,j=i*STRIDE,k=i*VERTEX;
  const t=a[j+S.Age]/a[j+S.Life],grow=1-(1-t)*(1-t),fadeIn=a[j+S.Fade];
  b[k]=a[j];b[k+1]=a[j+1];b[k+2]=a[j+2];
  for(let c=j+S.Red,d=k+3;d<k+6;c++,d++)b[d]=a[c]+(a[c+3]-a[c])*t;
  b[k+6]=a[j+S.Start]+(a[j+S.End]-a[j+S.Start])*grow;
  b[k+7]=a[j+S.Opacity]*((fadeIn>0?Math.min(1,t/fadeIn):1)*Math.pow(1-t,1.3));
  b[k+8]=a[j+S.Seed]+.09*t;
}
// At the end of draw N the elapsed delta is known. Draw N+1 reads
// these vertices before applying its own delta, even on a pause or a hitch.
function advance(page:SpritePage,dt:number){
  const a=page.state;
  page.prior=page.count;
  let n=0;
  for(let i=0;i<page.prior;i++){
    const src=i*STRIDE,j=n*STRIDE;
    const age=a[src+S.Age]+dt;
    if(age>=a[src+S.Life])continue;
    if(i!==n)a.copyWithin(j,src,src+STRIDE);
    a[j+S.Source]=i;
    a[j+S.Age]=age;
    const drag=Math.exp(-a[j+S.Drag]*dt);
    a[j+S.VX]*=drag;a[j+S.VY]*=drag;a[j+S.VZ]*=drag;
    a[j+S.VY]-=a[j+S.Gravity]*dt;
    a[j+S.X]+=a[j+S.VX]*dt;a[j+S.Y]+=a[j+S.VY]*dt;a[j+S.Z]+=a[j+S.VZ]*dt;
    shade(page,n++);
  }
  page.count=n;
}
export function advanceSprites(job:SpriteJob){
  advance(job.glow,job.dt);advance(job.smoke,job.dt);
}
// New flashes and the camera's tracer prefix must appear on this draw.
// The original pools evict the oldest entries before pruning expired ones.
export function appendSprites(page:SpritePage,births:SpriteInput[]){
  const a=page.state,overflow=page.prior+births.length-a.length/STRIDE;
  let skip=0;
  while(skip<page.count&&a[skip*STRIDE+S.Source]<overflow)skip++;
  if(skip){
    a.copyWithin(0,skip*STRIDE,page.count*STRIDE);
    page.vertices.copyWithin(0,skip*VERTEX,page.count*VERTEX);
    page.count-=skip;
  }
  for(const s of births){
    if(s.age>=s.life)continue;
    const j=page.count*STRIDE;
    a[j+S.X]=s.p.x;a[j+S.Y]=s.p.y;a[j+S.Z]=s.p.z;
    a[j+S.VX]=s.v.x;a[j+S.VY]=s.v.y;a[j+S.VZ]=s.v.z;
    a[j+S.Age]=s.age;a[j+S.Life]=s.life;a[j+S.Start]=s.s0;a[j+S.End]=s.s1;
    a.set(s.c0,j+S.Red);a.set(s.c1,j+S.R1);
    a[j+S.Opacity]=s.a;a[j+S.Drag]=s.drag;a[j+S.Gravity]=s.g;a[j+S.Seed]=s.seed;a[j+S.Fade]=s.fadeIn;
    shade(page,page.count++);
  }
  births.length=0;
}
