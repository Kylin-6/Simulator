import {useEffect,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import type {Court} from './types';
import {hallAtlas} from './hallAtlas';

type V=[number,number,number];
type Tile=[number,number,number,number];
const white:Tile=[1800,1840,1840,1880],screen:Tile=[3,1027,1021,1597];
const TAU=Math.PI*2,cos=Math.cos,sin=Math.sin;

// Static, vertex-lit architecture. Each group has its own culling boundary,
// with no shadow casters or material switches inside it.
class Batch {
  pos:number[]=[];uv:number[]=[];rgb:number[]=[];ix:number[]=[];
  quad(a:V,b:V,c:V,d:V,color:number,tile:Tile=white,shade=1,bottom?:[number,number]){
    const n=this.pos.length/3,[l,t,r,f]=tile;
    this.pos.push(...a,...b,...c,...d);
    this.ix.push(n,n+1,n+2,n,n+2,n+3);
    this.uv.push(bottom?.[0]??l,2048-f,bottom?.[1]??r,2048-f,r,2048-t,l,2048-t);
    const col=new THREE.Color(color);
    for(const k of [shade,shade,1,1])this.rgb.push(col.r*k,col.g*k,col.b*k);
  }
  triangle(a:V,b:V,c:V,color:number){
    const n=this.pos.length/3,col=new THREE.Color(color);
    this.pos.push(...a,...b,...c);
    this.ix.push(n,n+1,n+2);
    for(let i=0;i<3;i++){
      this.uv.push(white[0],2048-white[1]);
      this.rgb.push(col.r,col.g,col.b);
    }
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    const a=x-w/2,b=x+w/2,u=y-h/2,v=y+h/2,p=z-d/2,q=z+d/2;
    const dim=new THREE.Color(color).multiplyScalar(.52).getHex();
    this.quad([a,u,p],[b,u,p],[b,v,p],[a,v,p],color,white,.5);
    this.quad([a,u,q],[b,u,q],[b,v,q],[a,v,q],color,white,.5);
    for(const r of [a,b])this.quad([r,u,p],[r,u,q],[r,v,q],[r,v,p],dim,white,.5);
    this.quad([a,v,p],[b,v,p],[b,v,q],[a,v,q],new THREE.Color(color).multiplyScalar(1.65).getHex());
    this.quad([a,u,p],[b,u,p],[b,u,q],[a,u,q],dim);
  }
  finish(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv.map(x=>x/2048),2));
    g.setIndex(this.ix);g.computeBoundingSphere();return g;
  }
}

// Four straight stands share the same rectangular corners at every height.
// Local u runs left to right as seen from the court, so signs read inwards.
function stands(){
  const b=new Batch();
  for(const sign of [-1,1])for(const end of [false,true]){
    const half=end?18:24;
    const point=(u:number,y:number,offset:number):V=>end
      ?[sign*(24+offset),y,sign*u]
      :[sign*u,y,-sign*(18+offset)];
    function band(y:number,h:number,r:number,dr:number,color:number,strip?:[number,number],copies=1,shade=1){
      const tile:Tile=strip?[4,strip[0],2044,strip[1]]:white;
      for(let i=0;i<copies;i++){
        const l=2*i/copies-1,t=2*(i+1)/copies-1;
        b.quad(point(l*(half+r),y,r),point(t*(half+r),y,r),
          point(t*(half+r+dr),y+h,r+dr),point(l*(half+r+dr),y+h,r+dr),color,tile,shade);
      }
    }
    function seats(y:number,h:number,r:number,color:number,shade:number){
      // Clip at the diagonal corner aisles. Keep the seat pitch identical
      // from front to back by cropping the UVs of the two outer panels.
      const depth=7,aisle=.92,front=half+r-aisle,back=front+depth;
      const panels=Math.round(2*back/24),width=2*back/panels;
      for(let i=0;i<panels;i++){
        const l=-back+i*width,t=-back+(i+1)*width;
        const a=Math.max(l,-front),c=Math.min(t,front);
        b.quad(point(a,y,r),point(c,y,r),point(t,y+h,r+depth),point(l,y+h,r+depth),
          color,[4,6,2044,505],shade,[4+2040*(a-l)/width,4+2040*(c-l)/width]);
      }
      // Each adjoining side supplies half of the staircase at the corner.
      for(const side of [-1,1])for(let row=0;row<12;row++){
        const u=r+depth*row/12,v=r+depth*(row+1)/12;
        const lo=y+h*row/12,hi=y+h*(row+1)/12;
        const edge=(offset:number,height:number,inset=0)=>point(side*(half+offset-inset),height,offset);
        b.triangle(edge(u,lo,aisle),edge(u,hi,aisle),edge(v,hi,aisle),0x292531);
        b.quad(edge(u,lo),edge(u,lo,aisle),edge(u,hi,aisle),edge(u,hi),0x211e2b);
        b.quad(edge(u,hi),edge(u,hi,aisle),edge(v,hi,aisle),edge(v,hi),0x39343f,white,.68);
      }
    }
    band(-1,2.55,0,0,0x181624,undefined,1,.22);
    band(1.55,.68,0,0,0x79789a,[902,1018],end?3:4);
    seats(2.23,4.62,0,0xaba7b1,1.02);
    band(6.85,2.27,7,0,0xb1abb9,[517,760],end?3:4);
    band(9.12,.26,7,-.6,0x161420);
    band(9.38,.89,6.4,0,0xffffff,[773,891],end?3:4);
    band(10.27,.28,6.4,.6,0x3c3340);
    seats(10.55,4.9,7,0x827b8d,1.2);
    band(15.45,9,14,0,0x171620,undefined,1,.38);
    for(const y of [2.35,2.81,6.93,7.35,10.77]){
      band(y,.046,y<3?-.06:y<8?6.8:6.97,0,0x696370);
    }
    // Include the start corner only. The next side owns the other post.
    const count=end?20:28;
    for(let i=0;i<count;i++){
      const u=2*i/count-1;
      b.box(...point(u*(half-.06),2.54,-.06),.05,.64,.05,0x57525e);
      b.box(...point(u*(half+13.8),19.7,13.8),.22,8.5,.22,0x34313b);
    }
  }
  // Court floor, raised court skirt and low technical partitions.
  b.quad([-46,-.86,-38],[46,-.86,-38],[46,-.86,38],[-46,-.86,38],0xffffff,[1562,1030,2022,1410]);
  b.box(0,-.51,0,28.42,.82,15.42,0x252632);
  for(const s of [-1,1]){
    b.box(0,-.45,s*7.74,28.6,.07,.24,0x686272);
    b.box(0,-.12,s*7.71,28.55,.05,.08,0x7a7987);
    for(const x of [-10,0,10]){
      for(let i=0;i<4;i++)b.box(x,-.765+i*.19,s*(8.7-i*.27),1.75,.19,.28,0x363640);
    }
    for(const x of [-10.8,10.8]){
      const strip=x<0?0xff4358:0x3578ff;
      b.box(x,.22,s*12,5.7,2.16,.2,0x171928);
      b.box(x,1.26,s*12,5.7,.035,.23,0x7c789a);
      // Recessed, staggered entry frames and luminous returns face the field.
      b.box(x,.47,s*11.83,3.9,2.66,.22,0x0a0913);
      b.box(x,1.85,s*11.57,4.12,.32,.72,0x373348);
      for(const side of [-1,1]){
        for(let j=0;j<3;j++){
          const u=x+side*(1.45+j*.26),z=s*(11.67-j*.19);
          b.box(u,.42,z,.17,2.56,.23,0x2b273a);
          const ll=(a:number,y:number):V=>[u+side*a,y,z-s*.119];
          b.quad(ll(-.25,-.82),ll(-.17,-.82),ll(.11,1.62),ll(.03,1.62),strip,white,.63);
        }
        b.box(x+side*1.08,1.72,s*11.19,1.85,.042,.035,strip);
        for(let k=0;k<5;k++)b.box(x+side*(2.2+k*.14),.26,s*11.81,.045,2,.18,0x353044);
      }
      b.box(x,-.43,s*11.8,5.7,.1,.5,0x30313a);
    }
    for(const x of [-6,6]){
      const z=s*10.32;
      // Three 1.2 m workstations with a cable trough, monitors and chairs.
      b.box(x,-.08,z,3.6,.052,.75,0xb3afaa);
      b.box(x,-.37,z+s*.27,3.5,.49,.08,0x252632);
      for(const end of [-1,1])b.box(x+end*1.74,-.47,z,.055,.75,.71,0x77727e);
      for(let k=-1;k<=1;k++){
        const m=x+k*1.2;
        b.box(m,-.037,z-s*.24,.45,.026,.15,0x292933);
        b.box(m+.34,-.026,z-s*.2,.068,.045,.103,0x292933);
        b.box(m,-.425,z-s*.71,.43,.09,.4,0x322e40);
        b.box(m,-.12,z-s*.89,.42,.58,.065,0x2f3040);
        b.box(m,-.645,z-s*.71,.055,.37,.055,0x656572);
        b.box(m,-.81,z-s*.71,.44,.045,.37,0x242332);
        b.box(m,.12,z,.085,.34,.08,0x282937);
        b.box(m,.39,z,.85,.51,.085,0x13141c);
        b.quad([m-.4,.16,z-s*.046],[m+.4,.16,z-s*.046],[m+.4,.62,z-s*.046],[m-.4,.62,z-s*.046],0xa9ccdf,screen);
        b.box(m,.37,z+s*.05,.32,.018,.016,0x586272);
        b.box(m+.35,.18,z+s*.05,.026,.018,.016,0x5df2dc);
      }
    }
    for(const sign of [-1,1])for(let k=0;k<3;k++){
      const x=sign*(14.9+k*.77),z=s*8.05;
      b.box(x,-.44,z,.72,.75,.68,0x242331);
      for(const y of [-.78,-.24,-.08])b.box(x,y,z,.733,.024,.69,0x8c8379);
      for(const side of [-1,1])b.box(x+side*.35,-.44,z,.026,.75,.7,0x736f70);
      b.box(x,-.41,z+s*.348,.16,.07,.02,0x77727a);
    }
    // Sideline cameras sit behind the net. Keep stair landings clear.
    for(const x of [-8.6,-2.5,2.5,8.6]){
      const z=s*8.36;
      b.box(x,-.15,z,.06,1.38,.06,0x242531);
      b.box(x,.53,z,.28,.17,.35,0x262533);
      b.box(x,.55,z-s*.215,.15,.13,.15,0x0c0b13);
      b.box(x+.1,.58,z-s*.178,.026,.02,.01,0xff5143);
      for(const d of [-1,1]){
        b.quad([x+d*.29,-.85,z],[x+d*.33,-.85,z],[x+d*.042,-.08,z],[x,-.08,z],0x444151);
        b.quad([x,-.85,z+d*.29],[x,-.85,z+d*.33],[x,-.08,z+d*.042],[x,-.08,z],0x444151);
      }
    }
    const light=s<0?0xff354e:0x3168ff;
    for(const d of [-1,1]){
      b.box(s*19.5,.42,d*3.44,.28,2.56,3.34,0x171624);
      b.box(s*18.87,.62,d*1.77,1.54,2.96,.29,0x272337);
      for(const t of [0,.25,.5])b.box(s*(18.05+t),.53,d*1.6,.083,2.64,.048,light);
      b.box(s*18.04,1.86,d*1.62,.06,.038,2.95,light);
    }
    b.box(s*18.82,2.14,0,1.63,.47,6.3,0x323044);
    b.box(s*21,.36,0,.23,2.46,3.54,0x090912);
  }
  return b.finish();
}

function cube(){
  const b=new Batch();
  b.box(0,8.48,0,6.62,3.82,6.62,0x14141d);
  const side=(i:number,u:number,y:number,r:number):V=>{
    const a=i*Math.PI/2;
    return [u*cos(a)+r*sin(a),y,r*cos(a)-u*sin(a)];
  };
  for(let i=0;i<4;i++){
    const p=(u:number,y:number)=>side(i,u,y,3.32);
    b.quad(p(-3.23,6.66),p(3.23,6.66),p(3.23,10.3),p(-3.23,10.3),0xffffff,screen);
    for(let k=-2;k<=2;k++){
      const [x,,z]=side(i,k*1.22,0,3.07);
      b.box(x,6.46,z,.19,.24,.19,0x282838);
      b.box(x,6.33,z,.115,.025,.115,k%2?0x434459:0xfff2d3);
    }
    const [x,,z]=side(i,3.2,0,3.2);
    b.box(x,15.2,z,.046,9.9,.046,0x555160);
  }
  b.quad([-3.3,6.56,-3.3],[3.3,6.56,-3.3],[3.3,6.56,3.3],[-3.3,6.56,3.3],0xffffff,[5,1625,855,2034]);
  for(let i=0;i<64;i++){
    const p=(j:number,y:number,r=4.83):V=>[r*sin(j*TAU/64),y,r*cos(j*TAU/64)];
    const x=2040/32*(i%32)+4;
    b.quad(p(i,10.5),p(i+1,10.5),p(i+1,11.63),p(i,11.63),0xfffaff,[x,773,x+2040/32,891]);
    for(const y of [10.39,11.63])b.quad(p(i,y),p(i+1,y),p(i+1,y+.11),p(i,y+.11),0x302e3d);
    b.quad(p(i,10.4),p(i+1,10.4),p(i+1,10.4,3.15),p(i,10.4,3.15),0x242333);
  }
  return b.finish();
}

// Longitudinal catwalks, diagonal truss webs, suspended loudspeakers and banners.
function rafters(){
  const b=new Batch(),lamps:number[]=[];
  b.quad([-42,23,-36],[-42,23,36],[42,23,36],[42,23,-36],0x15151e);
  for(let z=-30;z<=30;z+=3)b.box(0,22.85,z,76,.19,.12,0x33313a);
  for(let x=-36;x<=36;x+=3)b.box(x,22.75,0,.15,.2,64,0x2e2b36);
  for(const x of [-24,-16,-10,-5,0,5,10,16,24]){
    const y=Math.abs(x)>18?19:17.4;
    for(const s of [-1,1]){
      const u=x+s*.29;
      for(const h of [y,y+.61])b.box(u,h,0,.078,.08,49,0x383644);
      for(let z=-24;z<24;z++){
        const v=y+(z%2?.61:0),w=y+(z%2?0:.61);
        b.quad([u,v-.035,z],[u,w-.035,z+1],[u,w+.035,z+1],[u,v+.035,z],0x41404b);
      }
    }
    for(let z=-24;z<=24;z+=4){
      b.box(x,y,z,.63,.08,.07,0x343242);
      if(z%8===0)b.box(x,(22.8+y)/2,z,.052,22.8-y,.052,0x454052);
      if(Math.abs(x)>18||Math.abs(z)>16)continue;
      b.box(x,y-.21,z,.38,.4,.38,0x2a2936);
      b.box(x,y-.42,z,.25,.025,.25,0xfffbea);
      lamps.push(x,y-.48,z);
    }
  }
  for(const s of [-1,1]){
    for(const x of [-11,11]){
      b.box(x,16.6,s*8,.054,6.2,.054,0x424250);
      for(let i=0;i<6;i++)b.box(x,13.97-.33*i,s*(8-.015*i*i),.85,.315,.6,0x272735);
    }
    for(let k=-2;k<=2;k++){
      const x=k*2.56,z=s*13.5;
      const u=1059+240*Math.abs(k%2);
      b.box(x,16.9,z,2.05,.096,.1,0x4e4854);
      for(const sign of [-1,1])b.box(x+sign*.8,19.78,z,.026,5.8,.026,0x534d58);
      b.quad([x+s,11.1,z],[x-s,11.1,z],[x-s,16.83,z],[x+s,16.83,z],0xede7ff,[u,1028,u+204,1660],.46);
    }
  }
  const points=new THREE.BufferGeometry();
  points.setAttribute('position',new THREE.Float32BufferAttribute(lamps,3));
  return {structure:b.finish(),points};
}

function flare(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const c=canvas.getContext('2d')!,g=c.createRadialGradient(64,64,0,64,64,64);
  for(const [r,a] of [[0,1],[.04,1],[.075,.43],[.16,.19],[.4,.057],[1,0]])
    g.addColorStop(r,'rgba(255,251,236,'+a+')');
  c.fillStyle=g;c.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

export function Venue({season,court}:{season:string;court?:Court}){
  // The scene is keyed by layout in CourtScene. A live snapshot replaces
  // the court object even though its floor plan hasn't changed.
  const map=useMemo(()=>hallAtlas(season,court),[season,court?.asset,court?.layout_revision,court?.width,court?.height]);
  const bowl=useMemo(stands,[]),roof=useMemo(rafters,[]),board=useMemo(cube,[]),glow=useMemo(flare,[]);
  const high=useRef<THREE.Group>(null),led=useRef<THREE.Mesh>(null);
  useFrame(({camera})=>{
    // Use the final pose after the director, before the sight and main passes.
    if(high.current)high.current.visible=camera.position.y<10.8;
    if(led.current)led.current.visible=camera.position.y<6.15;
  },.5);
  useEffect(()=>()=>map.dispose(),[map]);
  useEffect(()=>()=>{bowl.dispose();roof.structure.dispose();roof.points.dispose();board.dispose();glow.dispose();},[bowl,roof,board,glow]);
  return <group name="Court hall">
    <mesh geometry={bowl}><meshBasicMaterial map={map} vertexColors side={THREE.DoubleSide} toneMapped={false}/></mesh>
    <group ref={high} name="Ceiling">
      <mesh geometry={roof.structure}><meshBasicMaterial map={map} vertexColors side={THREE.DoubleSide} toneMapped={false}/></mesh>
      <points geometry={roof.points} raycast={()=>{}}>
        <pointsMaterial map={glow} size={7.5} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false}/>
      </points>
      <mesh ref={led} name="Score cube" geometry={board}><meshBasicMaterial map={map} vertexColors side={THREE.DoubleSide} toneMapped={false}/></mesh>
    </group>
  </group>;
}
