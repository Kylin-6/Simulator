// Offline settling, mm. Preserve one deterministic pile across both heads.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
let seed=2771;
function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
const balls=Array.from({length:1000},()=>[(random()-.5)*198,166+random()*98,(random()-.5)*225]);
const heads=new Int32Array(4096),next=new Int32Array(balls.length);
const offsets=[];
for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++)offsets.push(a+16*b+256*c);
let worst=0;
for(let step=0;step<8500;step++){
  heads.fill(-1);
  worst=0;
  const gravity=.22*Math.max(0,1-step/1100);
  for(let i=0;i<balls.length;i++){
    const p=balls[i];
    p[1]-=gravity;
    const cell=Math.floor(p[0]/18+8)+16*Math.floor((p[1]-140)/18+2)+256*Math.floor(p[2]/18+8);
    for(const offset of offsets)for(let j=heads[cell+offset];j>=0;j=next[j]){
      const q=balls[j],x=p[0]-q[0],y=p[1]-q[1],z=p[2]-q[2],d2=x*x+y*y+z*z;
      if(d2>=17*17)continue;
      const length=Math.sqrt(d2),k=.5*(17-length)/length;
      worst=Math.max(worst,17-length);
      p[0]+=x*k;p[1]+=y*k;p[2]+=z*k;
      q[0]-=x*k;q[1]-=y*k;q[2]-=z*k;
    }
    next[i]=heads[cell];heads[cell]=i;
  }
  for(const p of balls){
    p[0]=Math.max(-99.4,Math.min(99.4,p[0]));
    p[2]=Math.max(-113.4,Math.min(113.4,p[2]));
    const r=Math.hypot(p[0],p[2]);
    const floor=r<23?183.6:r<97?174:162;
    // Clearance for the 305 yaw motor, whose base is at Y=244.237 mm.
    const roof=Math.min(Math.hypot(p[0]+65,p[2])<37.1?235.6:271,270.8-Math.max(0,Math.abs(p[2])-50)*3/7);
    p[1]=Math.min(roof,Math.max(floor,p[1]));
  }
}
console.log('max overlap',worst);
assert.ok(worst<.15);
writeFileSync('frontend/src/doglegPile.json',JSON.stringify(balls.map(p=>p.map(v=>Math.round(v*100)))));
