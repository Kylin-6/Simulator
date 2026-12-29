import * as THREE from 'three';
import type {Court,Frame} from './types';
import {TEAM_COLORS} from './types';
import {terrainHeight} from './terrain';

// The referee, Rapier and the render mesh all consume the same Court. The
// tunnel plate is an elevated obstacle, never a solid extrusion to ground.
type Polygon=number[][];
type Vertex=[number,number,number];
const rect=(x:number,y:number,w:number,h:number):Polygon=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const controlIds=new Set(['red_highland','central','blue_highland']);
const red='#ff574b',blue='#4ca6ff';
export function leagueZoneTint(id:string,state?:Frame['zones'][string]){
  if(controlIds.has(id))return state?.contested?'#ffd36b':state?.owner?TEAM_COLORS[state.owner]:'#77e8a0';
  return id==='red_supply'||id==='red_tunnel'?red:blue;
}

function atlas(court:Court,margin:number,small:boolean){
  const canvas=document.createElement('canvas');
  const scale=small?96:160;
  canvas.width=Math.ceil((court.width+2*margin)*scale);
  canvas.height=Math.ceil((court.height+2*margin)*scale);
  const c=canvas.getContext('2d',{willReadFrequently:true})!;
  c.scale(canvas.width/(court.width+2*margin),canvas.height/(court.height+2*margin));
  c.translate(margin,margin);
  function paint(poly:Polygon,tint:string,edge?:string){
    c.beginPath();
    for(const [x,y] of poly)c.lineTo(x,y);
    c.closePath();c.fillStyle=tint;c.fill();
    if(edge){c.strokeStyle=edge;c.lineWidth=.012;c.stroke();}
  }
  function label(s:string,x:number,y:number,size:number,color:string){
    c.font='900 '+Math.round(size*1000)+'px Arial, sans-serif';
    c.save();c.scale(.001,.001);c.textAlign='center';c.textBaseline='middle';
    c.fillStyle=color;c.fillText(s,x*1000,y*1000);c.restore();
  }
  function hatch(x:number,y:number,w:number,h:number,step:number,tint:string){
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
    for(let n=-h;n<w;n+=step)paint([[x+n,y+h],[x+n+h,y],[x+n+h+step*.42,y],[x+n+step*.42,y+h]],tint);
    c.restore();
  }
  function swords(x:number,y:number,size:number){
    for(const dir of [-1,1]){
      c.save();c.translate(x,y);c.scale(dir*size,size);c.rotate(-Math.PI/4);
      paint([[-.075,-.47],[0,-.6],[.075,-.47],[.075,.24],[-.075,.24]],'#45ac61');
      paint([[-.21,.24],[.21,.24],[.21,.32],[.06,.32],[.06,.51],[.1,.51],[.1,.59],[-.1,.59],[-.1,.51],[-.06,.51],[-.06,.32],[-.21,.32]],'#3f9753');
      c.restore();
    }
  }
  function tools(x:number,y:number,tint:string){
    c.save();c.translate(x,y);c.rotate(-Math.PI/4);
    paint([[-.08,-.45],[.08,-.45],[.08,.13],[.16,.24],[.16,.36],[.08,.45],[.08,.26],[-.08,.26],[-.08,.45],[-.16,.36],[-.16,.24],[-.08,.13]],tint);
    c.rotate(Math.PI/2);
    paint([[-.021,-.45],[.021,-.45],[.021,.09],[.094,.09],[.094,.38],[.05,.45],[-.05,.45],[-.094,.38],[-.094,.09],[-.021,.09]],tint);
    c.restore();
  }
  c.fillStyle='#252932';c.fillRect(-margin,-margin,court.width+2*margin,court.height+2*margin);
  c.fillStyle='#bab5ac';c.fillRect(0,0,court.width,court.height);
  c.strokeStyle='#fffef1';c.lineWidth=.026;c.strokeRect(.038,.038,court.width-.076,court.height-.076);
  const surfaces:Record<string,string>={deck:'#cec9c1',abutment:'#bdb8b0',passage:'#a29e96',workbench:'#c6c4bd',wall_lip:'#aba8a1',near_seat:'#bdc1c7',far_seat:'#bdc1c7',plate_lip:'#aba8a1'};
  for(const team of ['red','blue'] as const){
    const tint=team==='red'?red:blue;
    for(const [part,color] of Object.entries(surfaces)){
      const t=court.terrain.find(t=>t.id===team+'_'+part);
      if(t?.polygon)paint(t.polygon,color,'#363a42');
    }
    for(const t of court.obstacles){
      if(t.id===team+'_tunnel_roof'){
        paint(rect(t.x,t.y,t.w,t.h),'#bbc0c3');
        for(const side of [t.x+.01,t.x+t.w-.035])hatch(side,t.y,.025,t.h,.09,'#424751');
      }
      if(t.id===team+'_rail'){
        paint(rect(t.x,t.y,t.w,t.h),'#41464c','#c7cccf');
        hatch(t.x+.02,t.y+.02,t.w-.04,t.h-.04,.14,'#e5e3cc');
      }
    }
    const bench=court.terrain.find(t=>t.id===team+'_workbench');
    if(bench){
      c.save();c.translate(bench.x+bench.w/2,bench.y+bench.h/2);
      if(team==='blue')c.rotate(Math.PI);
      c.fillStyle='#232730';c.fillRect(-.32,-.17,.64,.34);
      hatch(-.32,.1,.64,.07,.065,tint);
      label('42 MM',0,-.02,.12,'#edf1f7');c.restore();
    }
  }
  // Stencilled ground signals stay on the measured footprints. A raised
  // dashboard or an enlarged circular zone would obscure the real card edges.
  for(const z of court.zones){
    if(!z.polygon)continue;
    if(controlIds.has(z.id)){
      const radius=z.radius;
      paint(z.polygon,z.id==='central'?'#b8b8aa':'#aead9f','#fffef0');
      swords(z.x,z.y,radius*.83);
      continue;
    }
    const tint=leagueZoneTint(z.id);
    if(z.id==='red_supply'||z.id==='blue_supply'){
      paint(z.polygon,tint===red?'#c39a90':'#93aebe','#f8f7eb');
      c.beginPath();for(const [x,y] of z.polygon)c.lineTo(x,y);c.closePath();
      c.strokeStyle=tint;c.lineWidth=.032;c.stroke();
      tools(z.x,z.y,tint);
    }else{
      paint(z.polygon,tint+'33',tint);
      c.save();c.translate(z.x,z.y);if(z.id==='blue_tunnel')c.rotate(Math.PI);
      for(const x of [-.16,0,.16])paint([[x-.08,-.13],[x,-.13],[x+.1,0],[x,.13],[x-.08,.13],[x+.02,0]],tint);
      c.restore();
    }
  }
  // Panel seams, fasteners, and edge strips on the 300 mm boards.
  for(const side of [0,1,2,3]){
    c.save();if(side===1)c.translate(court.width,0);
    if(side===2)c.translate(court.width,court.height);
    if(side===3)c.translate(0,court.height);
    c.rotate(side*Math.PI/2);
    const span=side%2?court.height:court.width;
    for(let i=0;i<span;i++){
      c.fillStyle=i%2?'#343942':'#30343d';c.fillRect(i+.005,-.29,.99,.28);
      c.fillStyle=side<2?(side===0?red:blue):(side===2?blue:red);c.fillRect(i+.005,-.046,.99,.025);
      for(const x of [i+.05,i+.95])for(const y of [-.082,-.247]){
        c.beginPath();c.arc(x,y,.01,0,Math.PI*2);c.fillStyle='#939998';c.fill();
      }
    }
    if(side%2===0)label('ARTINX     /     RMUL  2027     /     3V3',span/2,-.165,.135,'#e7eaed');
    c.restore();
  }
  c.fillStyle='#161a2022';
  for(let j=1;j<court.width;j++)c.fillRect(j-.0025,0,.005,court.height);
  for(let j=1;j<court.height;j++)c.fillRect(0,j-.0025,court.width,.005);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function triangles(){
  const positions:number[]=[],uvs:number[]=[],tints:number[]=[];
  function add(a:Vertex,b:Vertex,c:Vertex){
    positions.push(...a,...b,...c);
  }
  function geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    if(uvs.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    if(tints.length)g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    g.computeVertexNormals();return g;
  }
  return {positions,uvs,tints,add,geometry};
}

export function leagueGeometry(court:Court){
  const tops=triangles(),sides=triangles();
  const cx=court.width/2,cy=court.height/2;
  const margin=Math.max(...court.obstacles.map(t=>Math.max(-t.x,-t.y)));
  function prism(poly:Polygon,bottom:number,height:number,sideColor:string,plane?:number[]){
    const top=poly.map(([x,y]):Vertex=>[x-cx,plane?plane[0]*x+plane[1]*y+plane[2]:height,y-cy]);
    const base=top.map(([x,,y]):Vertex=>[x,bottom,y]);
    const start=sides.positions.length;
    for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(poly.map(([x,y])=>new THREE.Vector2(x,y)),[])){
      tops.add(top[a],top[c],top[b]);
      if(bottom>0)sides.add(base[a],base[b],base[c]);
    }
    for(let i=0;i<top.length;i++){
      const j=(i+1)%top.length;
      sides.add(top[i],top[j],base[j]);sides.add(top[i],base[j],base[i]);
    }
    const shade=new THREE.Color(sideColor);
    for(let i=start;i<sides.positions.length;i+=3)sides.tints.push(shade.r,shade.g,shade.b);
  }
  prism(rect(0,0,court.width,court.height),-.1,0,'#52545c');
  for(const t of court.terrain){
    prism(t.polygon??rect(t.x,t.y,t.w,t.h),0,t.elevation,'#aeaaa4',t.plane_m);
  }
  for(const t of court.obstacles){
    const bottom=t.bottom??0;
    prism(rect(t.x,t.y,t.w,t.h),bottom,bottom+t.height,t.kind==='perimeter'?'#292829':'#bbb8b2');
  }
  for(let i=0;i<tops.positions.length;i+=3){
    tops.uvs.push(.5+tops.positions[i]/(court.width+2*margin),.5-tops.positions[i+2]/(court.height+2*margin));
  }
  return {top:tops.geometry(),side:sides.geometry(),margin};
}

export function createLeagueField(court:Court,small:boolean){
  const root=new THREE.Group();root.name='RMUL 2027 · 3V3';
  const {top,side,margin}=leagueGeometry(court);
  const map=atlas(court,margin,small);
  const rubber=new THREE.MeshStandardMaterial({name:'MeasuredField',map});
  const trim=new THREE.MeshStandardMaterial({name:'MeasuredSide',vertexColors:true});
  for(const mesh of [new THREE.Mesh(top,rubber),new THREE.Mesh(side,trim)]){
    mesh.receiveShadow=mesh.castShadow=true;root.add(mesh);
  }
  const signals=court.zones.filter(z=>controlIds.has(z.id)).map(z=>{
    const geo=new THREE.RingGeometry(.5,.519,4,1,Math.PI/4);
    geo.scale(z.radius*2.6,z.radius*2.6,1);
    const mat=new THREE.MeshBasicMaterial({toneMapped:false});
    const ring=new THREE.Mesh(geo,mat);
    ring.rotation.x=-Math.PI/2;
    ring.position.set(z.x-court.width/2,terrainHeight(court,z.x,z.y)+.002,z.y-court.height/2);
    root.add(ring);return {id:z.id,mat,geo};
  });
  function update(zones?:Frame['zones']){
    for(const s of signals)s.mat.color.set(leagueZoneTint(s.id,zones?.[s.id]));
  }
  function dispose(){
    map.dispose();rubber.dispose();trim.dispose();top.dispose();side.dispose();
    for(const s of signals){s.mat.dispose();s.geo.dispose();}
  }
  update();
  return {root,update,dispose};
}
