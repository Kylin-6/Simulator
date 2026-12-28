import * as THREE from 'three';
import type {robotDetails} from './player/options';

// Optical error budget for a distant robot, in metres. The baker and viewer
// use this same value; magnifying the scope restores the full-resolution mesh.
export const lodError = .003;
export const farError = .009;
export const handsetError = .032;
export const STEP_FIELD='/assets/map-rmuc2027-terrain.glb';
export const STEP_OUTPOST='/assets/outpost-rmuc2027.glb';
export const fieldDetailNodes=new Set(['CADResource19A','CADResource19B',
  'CADGantry19A','CADFan19A','CADFan19B','StepVentsRed','StepVentsBlue']);

// The input is the *prepared* template, including the joint-local colour
// batches. A rebuilt asset with different positions or topology falls back to
// full detail until its index stream is baked again.
export function lodKey(g:THREE.BufferGeometry){
  const p=g.getAttribute('position');
  if(!(p instanceof THREE.BufferAttribute)||!(p.array instanceof Float32Array)||p.itemSize!==3||
      g.groups.length||g.morphAttributes.position||p.count<128)return;
  const a=new Uint32Array(p.array.buffer,p.array.byteOffset,p.array.length);
  let h=2166136261;
  for(let i=0;i<a.length;i++)h=Math.imul(h^a[i],16777619);
  const indices=g.index?.array;
  if(indices)for(let i=0;i<indices.length;i++)h=Math.imul(h^indices[i],16777619);
  return h>>>0;
}

type Index=Uint16Array|Uint32Array;
export function readLevels(file:ArrayBuffer,offset=0,length=file.byteLength-offset){
  const levels=new Map<number,Index>();
  const words=new Uint32Array(file,offset,length/4);
  for(let i=0;i<words.length;){
    const key=words[i++],wide=words[i++],count=words[i++];
    if(wide>1||!count||count%3!==0)throw Error('Invalid robot detail index');
    const index=wide?new Uint32Array(file,offset+i*4,count):new Uint16Array(file,offset+i*4,count);
    levels.set(key,index);
    i+=Math.ceil(index.byteLength/4);
  }
  return levels;
}
type Level=Map<number,Index>;
const variantsByLevel=new WeakMap<Level,WeakMap<THREE.BufferGeometry,THREE.BufferGeometry|null>>();
const bakedKeys=new WeakMap<THREE.BufferGeometry,number>();
function variant(g:THREE.BufferGeometry,levels:Level){
  let variants=variantsByLevel.get(levels);
  if(!variants){variants=new WeakMap();variantsByLevel.set(levels,variants);}
  if(variants.has(g))return variants.get(g);
  let key=bakedKeys.get(g);
  if(key===undefined){
    key=lodKey(g);
    if(key!==undefined)bakedKeys.set(g,key);
  }
  const ix=key===undefined?undefined:levels.get(key);
  if(!ix){variants.set(g,null);return null;}
  // Share every original vertex attribute. Each clone chooses its own index
  // without mutating another robot, the hangar model, or the cached GLTF.
  const far=new THREE.BufferGeometry();
  for(const [name,attr] of Object.entries(g.attributes))far.setAttribute(name,attr);
  far.setIndex(new THREE.BufferAttribute(ix,1));
  far.boundingSphere=g.boundingSphere;
  far.boundingBox=g.boundingBox;
  variants.set(g,far);
  return far;
}

// Earlier bakes had just one boundary, followed by mid and far streams.
// A zero header introduces a third, phone-only stream of opaque CAD indices.
export function levelRanges(file:ArrayBuffer){
  const [first,mid,far]=new Uint32Array(file,0,3);
  return first?[4,4+first,file.byteLength]:[12,12+mid,12+mid+far,file.byteLength];
}
function unpack(file:ArrayBuffer){
  const ranges=levelRanges(file);
  return ranges.slice(1).map((end,i)=>readLevels(file,ranges[i],end-ranges[i]));
}
let pending:Promise<Level[]>|undefined;
export function preloadRobotLod(){
  return pending??=fetch(new URL('./robotLod.bin',import.meta.url))
    .then(r=>{if(!r.ok)throw Error(String(r.status));return r.arrayBuffer();})
    .then(unpack).catch(()=>[]);
}
type RobotDetail=typeof robotDetails[number];
// These are display parts only. The parent axles, camera pivots, feed
// disc, grippers and every referee light remain mounted and animated.
const internalParts=new Set(['OmniLinkHarness','OmniCrossHarness','OmniBaseHarness',
  'A234DeckLoom','A234TrimLoom','A234ArmLoom','A234HeadLoom','TdtGimbalFeed',
  'HCChainPlates','HCChainRollers','HCFeedRounds','DualYawChain']);
export function bindRobotLod(asset:THREE.Object3D,handset=false,detail?:()=>RobotDetail){
  const parts:{mesh:THREE.Mesh;levels:THREE.BufferGeometry[]}[]=[];
  const internals:THREE.Object3D[]=[];
  if(detail)asset.traverse(o=>{if(o.visible&&internalParts.has(o.name))internals.push(o);});
  let simplified=false;
  let tier=0;
  void preloadRobotLod().then(levels=>{
    if(!levels.length)return;
    asset.traverse(n=>{
      if(!(n instanceof THREE.Mesh)||n instanceof THREE.SkinnedMesh||Array.isArray(n.material)||n.geometry.hasAttribute('aJoint'))return;
      const near=n.geometry,mid=variant(near,levels[0])??near;
      const far=variant(near,levels[1]);
      const small=(handset||detail)&&levels[2]?variant(near,levels[2]):null;
      if(mid===near&&!far&&!small)return;
      const count=mid.index?.count??mid.attributes.position.count;
      const coarse=far&&far.index!.count<=count?far:mid;
      const distant=small&&small.index!.count<(coarse.index?.count??coarse.attributes.position.count)?small:coarse;
      parts.push({mesh:n,levels:[near,mid,coarse,distant]});
    });
  });
  return (camera:THREE.Camera,position:THREE.Vector3,height:number,own:boolean,radius=0)=>{
    const low=detail?.()==='low';
    if(low!==simplified){
      for(const part of internals)part.visible=!low;
      simplified=low;
    }
    if(!parts.length)return;
    // Use forward depth (rather than radial distance) to account for the
    // edges of wide lenses. A hysteresis band avoids oscillation on bumps.
    const m=camera.matrixWorldInverse.elements;
    const depth=camera.projectionMatrix.elements[15]===0?
      Math.abs(m[2]*position.x+m[6]*position.y+m[10]*position.z+m[14])-radius:1;
    // The first baked index preserves the exterior of each link and removes
    // buried faces. Use it even in the cockpit on reduced detail. Never
    // apply the distant cell reduction to the driver's own chassis.
    const compact=detail?low:handset;
    const scale=height*Math.abs(camera.projectionMatrix.elements[5])*(low?.18:compact?.25:.5);
    const next=own?(low?1:0):compact&&depth>handsetError*scale*(tier===3?1:1.25)?3:
      depth>farError*scale*(tier>=2?1:1.25)?2:
      low||depth>lodError*scale*(tier>=1?1:1.25)?1:0;
    if(next===tier)return;
    tier=next;
    for(const part of parts)part.mesh.geometry=part.levels[tier];
  };
}
