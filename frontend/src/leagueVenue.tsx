import {useEffect,useMemo,useRef,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {clock} from './media';
import {WorkingLights} from './workingLights';
import {options} from './player/options';
import type {HallCues} from './hallCues';
import {formatControl,type Frame,type RenderFeed} from './types';

// South China, match 30. The hall, production platform and seating are scenery.
// They have no collision surfaces or role in the competition coordinate system.
type Point=[number,number,number];
class Shell {
  positions:number[]=[];colours:number[]=[];indices:number[]=[];
  quad(a:Point,b:Point,c:Point,d:Point,hex:number,low=1,high=1){
    const rgb=new THREE.Color(hex),i=this.positions.length/3;
    this.positions.push(...a,...b,...c,...d);
    for(const k of [low,low,high,high])this.colours.push(rgb.r*k,rgb.g*k,rgb.b*k);
    this.indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,hex:number){
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,f=z+d/2,a=z-d/2;
    for(const v of [a,f])this.quad([l,b,v],[r,b,v],[r,t,v],[l,t,v],hex,.54,.95);
    for(const u of [l,r])this.quad([u,b,a],[u,b,f],[u,t,f],[u,t,a],hex,.43,.77);
    this.quad([l,t,a],[r,t,a],[r,t,f],[l,t,f],hex,1.13,1.13);
    this.quad([l,b,a],[r,b,a],[r,b,f],[l,b,f],hex,.43,.43);
  }
  mesh(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colours,3));
    g.setIndex(this.indices);g.computeBoundingSphere();
    const m=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
    return new THREE.Mesh(g,m);
  }
}

function hall(){
  const room=new Shell(),ceiling=new Shell(),beams:number[]=[];
  const dark=0x22212b,graphite=0x42424a;
  // Warm wall panels, acoustic ribs and the polished floor beyond the net.
  room.quad([-19,-.045,-16],[19,-.045,-16],[19,-.045,16],[-19,-.045,16],0xc6bfb1,.86,.98);
  for(const side of [-1,1]){
    room.box(0,5.6,15.6*side,36,11.4,.35,0x826340);
    room.box(18*side,5.6,0,.35,11.4,31,0x926b40);
    for(let i=-17;i<=17;i++){
      room.box(i,4.1,15.38*side,.974,8.26,.05,i%4===0?0xc5935c:0xd4a971);
      if(Math.abs(i)<=15)room.box(17.78*side,4.1,i,.06,8.26,.96,i%5===0?0xc5935c:0xd5a76d);
    }
    for(let i=-15;i<=15;i+=5){
      room.box(i,5.3,15.28*side,.28,10.65,.31,0x785f47);
      room.box(17.65*side,5.3,i,.31,10.65,.28,0x785f47);
    }
    for(const y of [.18,3.9,8.25]){
      room.box(0,y,15.22*side,36,.14,.32,graphite);
      room.box(17.59*side,y,0,.28,.14,31,graphite);
    }
    // Rear access doors, registration desks and the two upright PA stacks.
    for(const k of [-1,1]){
      room.box(17.46*side,1.37,8*k,.22,2.82,3.3,dark);
      for(const d of [-1,1])room.box(17.32*side,1.31,8*k+.8*d,.08,2.62,1.56,0x6a4535);
      room.box(17.32*side,3.02,8*k,.05,.18,.64,0x73d7aa);
      room.box(side*8.7,.33,k*4.7,1.08,.75,3.6,0x282739);
      room.box(side*8.7,.73,k*4.7,1.13,.06,3.68,0xe0d7c3);
      for(let n=-1;n<=1;n++){
        room.box(side*8.6,.95,k*4.7+n,.085,.39,.61,dark);
        room.box(side*8.6,.77,k*4.7+n,.19,.2,.07,dark);
      }
    }
    room.box(side*5.16,1.36,-9.43,.64,2.82,.56,0x14151a);
    for(let j=0;j<5;j++)room.box(side*5.16,2.52-j*.52,-9.13,.55,.48,.04,0x30323a);
    room.box(side*5.18,-.027,-9.34,1.45,.02,1.16,0x857b6f);
    for(let i=0;i<8;i++){
      const z=-8.3+2.42*i;
      room.box(side*11.2,.36,z,.035,.83,.036,graphite);
      room.box(side*11.2,.74,z+1.21,.033,.052,2.42,side<0?0xb5333b:0x355684);
    }
  }
  // Black drape and the wide projection stage seen down the centre line.
  room.box(0,2.54,-14.35,23,5.45,.33,0x181823);
  for(let i=-36;i<=36;i++)room.box(i*.31,2.54,-14.1,.07,5.4,.18,0x292735);
  room.box(0,.14,-12.57,10.25,.4,3.04,0x33323d);
  room.box(0,.04,-10.78,10.24,.17,.6,0x5d5d67);
  room.box(0,2.34,-13.42,9.16,3.98,.25,0x100f18);
  for(const s of [-1,1]){
    room.box(s*3.94,2.27,-13.22,1.06,3.6,.18,s<0?0xac2647:0x244db0);
    for(let i=0;i<8;i++)room.box(s*3.94,1.7+i*.16,-13.1,.94-.075*i,.027,.025,0xdedef6);
    room.box(s*3.39,2.34,-13.2,.055,3.9,.12,0xf8ecff);
    room.box(s*8.75,.13,-13.15,4.52,.3,1.72,0x222231);
  }
  // Low red bleachers along one sideline. Group the seats into banks and
  // leave the aisles clear. No crowd texture or recording is used.
  for(let row=0;row<6;row++){
    const x=-12.2-row*.78,y=row*.34;
    room.box(x,(y+.04)/2-.04,0,.8,y+.04,12.8,0x544f52);
    for(let col=-10;col<=10;col++){
      if(Math.abs(col)===5)continue;
      const z=col*.58;
      room.box(x,y+.39,z,.46,.1,.49,0x922136);
      room.box(x-.23,y+.59,z,.095,.49,.5,0xc03249);
      room.box(x,y+.18,z,.09,.36,.09,graphite);
    }
  }
  // Equipment tables and cable troughs behind the near goal line.
  for(const s of [-1,1]){
    room.box(3*s,.32,6.35,5.68,.73,1.07,0x22232a);
    room.box(3*s,.73,6.35,5.75,.08,1.09,0xe1d9d1);
    for(let i=0;i<5;i++){
      const x=s*(.86+i*1.08);
      room.box(x,1.01,6.48,.72,.42,.057,0x171921);
      room.box(x,.84,6.53,.09,.22,.08,0x353640);
      room.box(x,.79,6.72,.56,.035,.21,0x343642);
      room.box(x,.69,7.35,.51,.52,.08,0x46464b);
    }
  }
  // Independently culled at elevated camera positions.
  ceiling.box(0,11.12,0,36,.28,31,0x535158);
  for(let i=-4;i<=4;i++){
    const z=i*3.38;
    for(const y of [9.18,10.52])ceiling.box(0,y,z,35.8,.14,.16,0x848389);
    for(let j=-12;j<12;j++){
      const x=1.46*j,v=j%2===0?9.2:10.51,u=19.71-v;
      ceiling.quad([x,v-.058,z],[x+1.46,u-.058,z],[x+1.46,u+.058,z],[x,v+.058,z],0x939195);
    }
    for(const x of [-12,-6,0,6,12]){
      ceiling.box(x,9,z,1.56,.22,.59,graphite);
      ceiling.quad([x-.7,8.88,z-.23],[x+.7,8.88,z-.23],[x+.7,8.88,z+.23],[x-.7,8.88,z+.23],0xfffdf2);
      if(Math.abs(x)===6&&Math.abs(i)===1)beams.push(x,8.88,z);
    }
  }
  for(let i=-8;i<=8;i++)ceiling.box(i*2,9.82,0,.095,.13,31,0x77777a);
  return {room:room.mesh(),roof:ceiling.mesh(),beams};
}

// A low-contrast mesh behind dark rails. The camera sees through the near
// fence when it moves outside the field. Driving cameras stay inside it.
function fences(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=512;
  const c=canvas.getContext('2d',{willReadFrequently:true})!;
  c.fillStyle='#17191e45';
  for(let x=0;x<256;x+=8)c.fillRect(x,0,1,512);
  for(let y=0;y<512;y+=8)c.fillRect(0,y,256,1);
  c.fillStyle='#191b1ffc';c.fillRect(0,0,5,512);c.fillRect(0,0,256,12);
  c.fillStyle='#414244';c.fillRect(5,0,2,512);c.fillRect(0,0,256,3);
  c.fillStyle='#121315';c.fillRect(0,504,256,8);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=THREE.RepeatWrapping;
  const mat=new THREE.MeshBasicMaterial({map,transparent:true,opacity:.92,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  return [0,1,2,3].map(i=>{
    const side=i%2,sign=i<2?1:-1,span=side?8.6:12.6,panels=side?8:12;
    const geo=new THREE.PlaneGeometry(span,1.94);
    const uv=geo.getAttribute('uv');
    for(let v=0;v<uv.count;v++)uv.setX(v,uv.getX(v)*panels);
    const mesh=new THREE.Mesh(geo,mat);
    mesh.position.set(side?sign*6.27:0,1.36,side?0:sign*4.27);
    if(side)mesh.rotation.y=Math.PI/2;
    return mesh;
  });
}

function screen(){
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=432;
  const c=canvas.getContext('2d',{willReadFrequently:true})!;
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(6.64,3.735),new THREE.MeshBasicMaterial({map,toneMapped:false}));
  mesh.position.set(0,2.34,-13.24);
  let last='';
  function update(frame:Frame){
    const time=clock(frame.remaining),red=formatControl(frame.teams.red.control),blue=formatControl(frame.teams.blue.control);
    const key=time+red+blue;if(last===key)return;last=key;
    const wash=c.createLinearGradient(0,0,768,200);
    wash.addColorStop(0,'#ca284c');wash.addColorStop(.46,'#211636');wash.addColorStop(.54,'#121e42');wash.addColorStop(1,'#245dcc');
    c.fillStyle=wash;c.fillRect(0,0,768,432);
    for(let i=0;i<17;i++){
      c.fillStyle='rgba(255,255,255,.055)';
      c.beginPath();c.moveTo(i*72-210,432);c.lineTo(i*72+20,0);c.lineTo(i*72+50,0);c.lineTo(i*72-180,432);c.fill();
    }
    c.fillStyle='#fdfaff';c.textAlign='center';c.font='bold 34px Arial';c.fillText('ROBOMASTER   /   2027',384,80);
    c.font='900 112px Arial';c.fillText(red,161,254);c.fillText(blue,607,254);
    c.font='bold 46px Arial';c.fillText(time,384,238);
    c.font='bold 40px Arial';c.fillText('RMUL     3V3',384,363);
    map.needsUpdate=true;
  }
  return {mesh,map,update};
}

export function LeagueVenue({feed,cues}:{feed:MutableRefObject<RenderFeed>;cues:HallCues}){
  const {room,roof,beams}=useMemo(hall,[]),board=useMemo(screen,[]);
  const net=useMemo(fences,[]);
  const {gl,scene}=useThree(),first=useRef(true);
  useFrame(({camera})=>{
    roof.visible=camera.position.y<6.45;
    const {x,y,z}=camera.position;
    for(const mesh of net){
      const p=mesh.position;
      mesh.visible=y<12&&(p.x?x*p.x<p.x*p.x:z*p.z<p.z*p.z);
    }
    const frame=feed.current.frame;
    if(frame)board.update(frame);
    if(first.current&&frame){gl.shadowMap.needsUpdate=true;first.current=false;}
  },.5);
  useEffect(()=>{
    // Cold GPU recovery must restore the static atlas as well as the dynamic
    // control borders. Reuse the original pixels and keep all floor shadows.
    const restore=()=>{
      scene.traverse(o=>{
        if(o instanceof THREE.Mesh&&o.material instanceof THREE.MeshStandardMaterial&&o.material.name==='MeasuredField'&&o.material.map)
          o.material.map.needsUpdate=true;
      });
      board.map.needsUpdate=true;gl.shadowMap.needsUpdate=true;
    };
    gl.domElement.addEventListener('webglcontextrestored',restore);
    return ()=>gl.domElement.removeEventListener('webglcontextrestored',restore);
  },[board,gl,scene]);
  useEffect(()=>()=>{
    for(const o of [room,roof,board.mesh]){o.geometry.dispose();o.material.dispose();}
    for(const m of net)m.geometry.dispose();
    net[0].material.map?.dispose();net[0].material.dispose();
    board.map.dispose();
  },[room,roof,board,net]);
  return <group name="RMUL 2027 · South China">
    <ambientLight color="#ffe2ac" intensity={.84}/>
    <primitive object={room}/><primitive object={roof}/><primitive object={board.mesh}/>
    {options.effects!=='low'&&<WorkingLights lamps={beams} cues={cues} ceiling={6.45}/>}
    {net.map((o,i)=><primitive key={i} object={o}/>)}
  </group>;
}
