// bun scripts/bake_robot_lod.ts
// Generate alternate triangle indices, never alternate robots. All numbers,
// lights, materials, articulations and vertex buffers live on the actual GLB.
import {readFile,writeFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptSimplifier as opt} from 'meshoptimizer';
import {prepareRobotScene} from '../frontend/src/customModels';
import {lodError,farError,handsetError,lodKey,readLevels,levelRanges,fieldDetailNodes,STEP_FIELD,STEP_OUTPOST} from '../frontend/src/robotLod';
import {BALANCE_CAD,OMNI_CAD} from '../frontend/src/rmCad';
import rm26Assets from '../frontend/src/rm26Assets.json';
import {HEAVY_CONCEPT,HEAVY_DUAL} from '../frontend/src/heavyConcept';
import {coreGeometry} from '../frontend/src/techCoreGeometry';

import {DART_ASSET,STATION_ASSET} from '../frontend/src/dartStations';
import {exterior} from './heavy_exterior';
import {plates,vt03Profiles} from './ground_parts.mjs';

await opt.ready;
opt.useExperimentalFeatures=true;

// Remove complete subpixel fasteners, including their split-normal faces.
// Keep every joint, and use the original batch if it is itself small.
function visibleParts(g:THREE.BufferGeometry,src:Uint32Array,error:number){
  const p=g.getAttribute('position');
  const weld=new Map<string,number>(),parent=new Uint32Array(p.count);
  for(let i=0;i<p.count;i++){
    const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    if(!weld.has(key))weld.set(key,i);
    parent[i]=weld.get(key)!;
  }
  const root=(i:number):number=>parent[i]===i?i:parent[i]=root(parent[i]);
  for(let i=0;i<src.length;i+=3){
    const v=root(src[i]);parent[root(src[i+1])]=v;parent[root(src[i+2])]=v;
  }
  const boxes=new Map<number,THREE.Box3>(),v=new THREE.Vector3();
  for(const i of src){
    const id=root(i);
    if(!boxes.has(id))boxes.set(id,new THREE.Box3());
    boxes.get(id)!.expandByPoint(v.fromBufferAttribute(p,i));
  }
  const keep=new Set<number>();
  for(const [id,b] of boxes){
    b.getSize(v);
    if(Math.max(v.x,v.y,v.z)>error*3.6)keep.add(id);
  }
  return keep.size?src.filter(i=>keep.has(root(i))):src;
}

// Remap the simplified plate profiles onto the same vertex buffers, keeping
// the normal on the nearest cut edge. Curves and bores otherwise lock the
// simplifier at full resolution even when the whole head is 20 pixels wide.
function remapProfiles(g:THREE.BufferGeometry,src:Uint32Array,full:THREE.BufferGeometry[],reduced:THREE.BufferGeometry[]){
  const position=g.getAttribute('position'),normal=g.getAttribute('normal');
  // Round through the GLB's float32 metre coordinates before quantising mm.
  const key=(p:THREE.Vector3)=>p.toArray().map(x=>Math.round(Math.fround(x*.001)*1e5)).join();
  const map=new Map<string,number[]>(),q=new THREE.Vector3(),v=q.clone();
  for(let i=0;i<position.count;i++){
    const k=key(q.fromBufferAttribute(position,i).multiplyScalar(1000));
    if(!map.has(k))map.set(k,[]);
    map.get(k)!.push(i);
  }
  const old=new Set<number>();
  for(const part of full){
    const p=part.attributes.position;
    for(let i=0;i<p.count;i++)for(const j of map.get(key(q.fromBufferAttribute(p,i)))!)old.add(j);
  }
  const kept=src.filter(i=>!old.has(i));
  if(src.length-kept.length!==full.reduce((n:number,p:THREE.BufferGeometry)=>n+p.index!.count,0))
    throw Error('Profile boundaries no longer isolated');
  const next:number[]=[];
  for(const part of reduced){
    const {position:p,normal:n}=part.attributes;
    for(const i of part.index.array){
      const ids=map.get(key(q.fromBufferAttribute(p,i)))!;
      q.fromBufferAttribute(n,i);
      let best=-Infinity,idx=-1;
      for(const j of ids){
        const dot=q.dot(v.fromBufferAttribute(normal,j));
        if(dot>best){best=dot;idx=j;}
      }
      next.push(idx);
    }
  }
  return {kept,next};
}

const wheelsOnly=process.argv.includes('--wheels')
const doglegOnly=process.argv.includes('--dogleg')
const omniOnly=process.argv.includes('--omni')
const lineupOnly=process.argv.includes('--lineup')
const handsetOnly=process.argv.includes('--handset')
const lineup=['/assets/rm27/Taurus3National.glb','/assets/rm27/NJUST.glb','/assets/rm27/NJUSTRegional.glb','/assets/rm27/NJUSTProvincial.glb','/assets/rm27/ORIGIN.glb','/assets/rm27/TDT.glb',...Object.keys(rm26Assets)]
const previous=doglegOnly||wheelsOnly||omniOnly||lineupOnly||handsetOnly?await readFile('frontend/src/robotLod.bin'):null
const ranges=previous?levelRanges(Uint8Array.from(previous).buffer):[];
// Collapse subpixel features *within each rigid link*, never across a hinge.
// Use an actual vertex closest to the cell centre, preserving all exported
// attributes. The diagonal of one cell is the optical limit at this level.
function cluster(g:THREE.BufferGeometry,src:Uint32Array,error:number){
  const p=g.getAttribute('position'),factor=Math.sqrt(3)/error;
  const groups=new Map<number,{vertex:number;distance:number}>();
  const key=new Float64Array(p.count);
  for(const v of src){
    const x=p.getX(v)*factor,y=p.getY(v)*factor,z=p.getZ(v)*factor;
    const i=Math.round(x),j=Math.round(y),k=Math.round(z);
    const id=key[v]=(i*65536+j)*65536+k;
    const distance=(x-i)**2+(y-j)**2+(z-k)**2;
    const cell=groups.get(id);
    if(!cell||distance<cell.distance)groups.set(id,{vertex:v,distance});
  }
  const result:number[]=[],seen=new Set<string>();
  for(let t=0;t<src.length;t+=3){
    const a=groups.get(key[src[t]])!.vertex,b=groups.get(key[src[t+1]])!.vertex,c=groups.get(key[src[t+2]])!.vertex;
    if(a===b||a===c||b===c)continue;
    const face=a<b&&a<c?[a,b,c]:b<c?[b,c,a]:[c,a,b];
    const id=face.join(',');
    if(!seen.has(id)){result.push(a,b,c);seen.add(id);}
  }
  return result.length>=12?Uint32Array.from(result):src;
}
async function bake(tolerance:number){
  const bytes:Buffer[]=[],saved=new Map<number,Uint32Array>();
  const refreshed=new Set<number>();
  const phone=tolerance===handsetError;
  if(previous){
    const tier=tolerance===lodError?0:phone?2:1;
    if(ranges[tier+1]&&!(phone&&handsetOnly)){
      const segment=previous.subarray(ranges[tier],ranges[tier+1]);
      if(handsetOnly)return segment;
      for(const [key,index] of readLevels(Uint8Array.from(segment).buffer))saved.set(key,Uint32Array.from(index));
    }
  }
  const generatedCore='CoreHousing';
  for(const url of [BALANCE_CAD,OMNI_CAD,'/assets/rm27/robot-2771-spec2027.glb','/assets/rm27/robot-2771-three.glb',HEAVY_CONCEPT,STEP_FIELD,STATION_ASSET,DART_ASSET,STEP_OUTPOST,'/assets/rune-ch4v2.glb','/assets/rune-rmuc2027.glb',HEAVY_DUAL,'/assets/rm27/A234.glb',...lineup,...(phone?[generatedCore]:[])]){
    if(lineupOnly&&!lineup.includes(url))continue;
    const prop=[STEP_FIELD,STATION_ASSET,DART_ASSET,STEP_OUTPOST,'/assets/rune-rmuc2027.glb'].includes(url);
    if(phone&&url==='/assets/rune-ch4v2.glb')continue;
    if(doglegOnly&&url!==BALANCE_CAD&&url!=='/assets/rm27/DreamChaser7.glb'&&url!=='/assets/rm27/robot-2771-spec2027.glb'&&url!=='/assets/rm27/robot-2771-three.glb')continue;
    if(omniOnly&&url!==OMNI_CAD)continue;
    if(wheelsOnly&&prop)continue;
    const loader=new GLTFLoader();
    // Only index and vertex streams are read. Bun has no browser image decoder.
    if(url===STEP_FIELD)loader.register(()=>({name:'geometryOnly',loadTexture:async()=>new THREE.Texture()}));
    const core=url===generatedCore?coreGeometry():null;
    const root=core?.root??prepareRobotScene((await loader.parseAsync(
      Uint8Array.from(await readFile('frontend/public'+url)).buffer,'')).scene,url,false);
    root.updateMatrixWorld(true);
    let before=0,after=0,interior=0;
    root.traverse(n=>{
      if(!(n instanceof THREE.Mesh)||Array.isArray(n.material))return;
      if(phone&&(!(n.material instanceof THREE.MeshStandardMaterial)||(!prop&&!n.material.vertexColors)||
        n.material.transparent||n.material.emissiveMap||n.material.emissive?.getHex()||n.material.name.startsWith('Team')))return;
      let parent=n.parent;
      while(parent&&!/^(Wheel_|HCWheel)[0-3]$/.test(parent.name))parent=parent.parent;
      const wheel=!!parent&&n.geometry.attributes.color?.array instanceof Uint16Array;
      if(wheelsOnly&&!wheel)return;
      if(lineup.includes(url)&&(!n.material.vertexColors||n.material.transparent||n.material.emissiveMap))return;
      if(url===STEP_FIELD&&!fieldDetailNodes.has(n.name))return;
      // Simplify the opaque CAD surface of each joint separately. Keep
      // status lenses, plate lights and the two carried units independent.
      if(url===HEAVY_DUAL&&(!n.material.vertexColors||n.material.transparent))return;
      if(url==='/assets/rune-rmuc2027.glb'&&n.material.name!=='RuneCadMetal')return;
      if(url===STEP_OUTPOST&&n.material.name!=='OutpostGraphite')return;
      if(url==='/assets/rune-ch4v2.glb'&&n.material.name!=='RuneTargetRing'&&n.material.name!=='BrushedTitanium')return;
      const g=n.geometry,p=g.getAttribute('position');
      const src=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:p.count},(_,i)=>i);
      before+=src.length/3;
      const key=lodKey(g);
      if(key===undefined||n.material.name==='TeamGlow'){after+=src.length/3;return;}
      // Replace existing entries on a wheel-only bake, including shared
      // donor geometry. The first occurrence owns the physical scale.
      if(wheelsOnly&&!refreshed.has(key)){saved.delete(key);refreshed.add(key);}
      if(!saved.has(key)){
        // Keep metal rims behind the scoring plane at every distance.
        const error=(url==='/assets/rune-rmuc2027.glb'?lodError:tolerance)/n.matrixWorld.getMaxScaleOnAxis();
        // chapter4.py ScoreRing: 10 grooves extruded from x=.022 to .024.
        // At subpixel relief preserve all ten front rims, skip their side
        // and buried back faces. Never simplify the narrow rings away.
        let simplified:Uint32Array,optic:number[]|undefined;
        if(wheel){
          // Rollers are disjoint solids around the contact circle. Pruning
          // removes entire rollers and grid clustering welds rubber to metal.
          // Collapse edges within each surface, retaining the original normals.
          const limit=phone?.004:tolerance===farError?.0024:.001;
          [simplified]=opt.simplify(src,p.array,3,0,limit/n.matrixWorld.getMaxScaleOnAxis(),['ErrorAbsolute']);
        }else if(phone){
          const cells=cluster(g,src,error);
          const [reduced]=opt.simplify(cells,p.array,3,Math.max(12,3*Math.floor(cells.length/15)),error*.52,['ErrorAbsolute','Prune']);
          simplified=reduced.length>=12&&reduced.length<cells.length?reduced:cells;
        }else if(url==='/assets/rune-ch4v2.glb'&&n.material.name==='RuneTargetRing'){
          const face:number[]=[];
          for(let i=0;i<src.length;i+=3){
            if(Math.min(p.getX(src[i]),p.getX(src[i+1]),p.getX(src[i+2]))>.023)
              face.push(src[i],src[i+1],src[i+2]);
          }
          if(face.length!==10*40*2*3)throw Error('Unexpected scoring ring topology');
          simplified=Uint32Array.from(face);
        }else if(g.getAttribute('color')?.array instanceof Uint16Array){
          const sharedHead=url===BALANCE_CAD||url==='/assets/rm27/robot-2771-spec2027.glb';
          // Split rollers and replacement motors share this parent but have no camera or deck.
          const pitch=n.parent?.name==='GunPitch_CAD'&&(n.name==='GunPitch_CAD_1'||n.name==='GunPitch_CAD_2');
          let shell=src;
          if((sharedHead||url===OMNI_CAD||url==='/assets/rm27/robot-2771-three.glb')&&pitch&&n.material.name==='RobotMatteGraphite'){
            const omni=url===OMNI_CAD;
            // A separate subpixel pass would discard the recessed lens.
            ({kept:shell,next:optic}=remapProfiles(g,src,vt03Profiles(omni),vt03Profiles(omni,error)));
          }
          shell=visibleParts(g,shell,error);
          if(sharedHead&&pitch&&n.material.name==='MachinedAlloy'){
            const {kept,next}=remapProfiles(g,shell,plates(),plates(error));
            shell=Uint32Array.from([...kept,...next]);
          }
          [simplified]=opt.simplify(shell,p.array,3,0,error,['ErrorAbsolute','Prune']);
        }else [simplified]=opt.simplify(src,p.array,3,0,error,['ErrorAbsolute','Prune']);
        let ix=simplified.length?simplified:src;
        if(!wheel&&(phone||url===HEAVY_CONCEPT||tolerance===farError||g.getAttribute('color')?.array instanceof Uint16Array)&&n.material.vertexColors&&!n.material.transparent){
          // At the far threshold sample at 1.5 points per pixel for the
          // four opaque ground rigs. Keep the silhouette error unchanged.
          const sample=g.getAttribute('color')?.array instanceof Uint16Array&&tolerance===farError?error*4/3:error;
          const shell=exterior(g,ix,sample);
          if(shell.length){interior+=(ix.length-shell.length)/3;ix=shell;}
        }
        if(optic&&simplified.length)ix=Uint32Array.from([...ix,...optic]);
        if(ix.length===0||ix.length>=src.length){after+=src.length/3;return;}
        if(ix.some(v=>v>=p.count))throw Error('Out-of-bounds robot index');
        saved.set(key,ix);
      }
      after+=saved.get(key)!.length/3;
    });
    console.log(url,before,after,'interior/subpixel',interior);
    core?.dispose();
  }
  for(const [key,ix] of saved){
    const wide=ix.some(v=>v>65535),index=wide?ix:Uint16Array.from(ix);
    bytes.push(Buffer.from(new Uint32Array([key,+wide,index.length]).buffer),Buffer.from(index.buffer,index.byteOffset,index.byteLength));
    if(index.byteLength%4)bytes.push(Buffer.alloc(2));
  }
  const packed=Buffer.concat(bytes),decoded=readLevels(Uint8Array.from(packed).buffer);
  for(const [key,src] of saved){
    const copy=decoded.get(key);
    if(!copy||copy.length!==src.length||src.some((v,i)=>v!==copy[i]))throw Error('Index roundtrip failed');
  }
  console.log('Verified',decoded.size,'buffers in',packed.length,'bytes');
  return packed;
}
const mid=await bake(lodError),far=await bake(farError),phone=await bake(handsetError);
await writeFile('frontend/src/robotLod.bin',Buffer.concat([Buffer.from(new Uint32Array([0,mid.byteLength,far.byteLength]).buffer),mid,far,phone]));

