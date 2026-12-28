import {MeshBVH} from 'three-mesh-bvh';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Matrix4,Vector3} from 'three';
import {readFileSync} from 'node:fs';
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(new URL('../../build/dual-heavy/frames.glb',import.meta.url))).buffer,'');
scene.updateMatrixWorld(true);
const get=n=>scene.getObjectByName(n);
function geom(node){
 const geos=[];
 node.traverse(o=>{
   if(!o.isMesh)return;
   const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
   for(const key in g.attributes)if(key!=='position')g.deleteAttribute(key);
   geos.push(g.index?g.toNonIndexed():g);
 });
 const g=mergeGeometries(geos);g.boundsTree=new MeshBVH(g);return g;
}

const lift=get('SpinePitch'),base=get('Waist');
const transform=base.matrixWorld.clone(),inverse=transform.clone().invert();
const shapes={};
for(const name of ['SpineBridge','SpineBearing','DualLowerFeed','DualFeed','DualPitchSeat']){
 if(get(name)) shapes[name]=geom(get(name))
}
for(const [name,other,rotate] of [['SpineBridge','DualFeed',false],['SpineBridge','DualLowerFeed',true],['SpineBearing','DualLowerFeed',false],['SpineBearing','DualFeed',true],['SpineBridge','DualPitchSeat',false]]){
 const a=shapes[name],b=shapes[other];let min=1,at;
 for(let i=0;i<=(rotate?80:0);i+=1){
 const m=transform.clone().multiply(new Matrix4().makeRotationZ((name==='SpineBridge'?-1:1)*(i*Math.PI/180-lift.rotation.z))).multiply(inverse);
 const p={},q={};
 let hit=a.boundsTree.closestPointToGeometry(b,rotate?m:new Matrix4(),p,q,0,min);
 if(hit&&p.distance<min){min=p.distance;at=[i,...p.point.clone().applyMatrix4((name==='SpineBridge'?lift:base).matrixWorld.clone().invert()).toArray().map(x=>Math.round(x*1000))]}if(min<1e-7)break;
 }
 console.log(name,other,min*1000,at);if(min<.001)process.exitCode=1;
}
import {dualFeedPath,deckFeed} from '../../frontend/src/dualKinematics.ts';
// The upper guide and bridge move together. For the lower half rotate
// the ball centres into the baked bridge frame, one degree at a time.
for(const [node,curve,relative] of [['SpineBridge',dualFeedPath,0],['SpineBridge',deckFeed,-1],['SpineBearing',deckFeed,0],['SpineBearing',dualFeedPath,1]]){
  let min=Infinity;
  const tree=shapes[node].boundsTree;
  const samples=Math.ceil(curve.getLength()*1000);
  for(let j=0;j<=samples;j++){
    const point=curve.getPointAt(j/samples);
    for(let deg=0;deg<=(relative?80:0);deg++){
      const a=(node==='SpineBridge'?lift.rotation.z:0)+relative*deg*Math.PI/180;
      const center=point.clone().applyAxisAngle(new Vector3(0,0,1),a).applyMatrix4(base.matrixWorld);
      const hit=tree.closestPointToPoint(center,{},0,min);
      if(hit)min=Math.min(min,hit.distance);
    }
  }
  console.log(node,curve===deckFeed?'deck':'neck','ball gap mm',min*1000-21);
  if(min<=.021)process.exitCode=1;
}
