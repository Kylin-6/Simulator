import * as T from 'three';
import {plateLamp,frontOnZ} from './robotSignals';
import {stripBatch,type StripBatch} from './lightStrips';

type Window={mesh:T.Mesh;from:T.Vector3;to:T.Vector3;half:T.Vector3;level?:{value:number}};
const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);

// These exports bake all four pairs into the chassis. Partition the known
// meshes once in the plate's local frame, keeping the original draw intact.
const chassisCounts=new Map([
  ['/assets/rm27/TDT.glb',524],['/assets/robot-heavy-concept.glb',464],
  ['/assets/robot-2711-spec2027.glb',524],['/assets/robot-2712-spec2027.glb',524],
  ['/assets/robot-2771-spec2027.glb',524],
]);
function chassisPairs(mesh:T.Mesh,windows:Window[]){
  const pos=mesh.geometry.attributes.position;
  const groups=Array.from({length:4},()=>[] as T.Vector3[]);
  for(let i=0;i<pos.count;i++){
    const p=new T.Vector3().fromBufferAttribute(pos,i);
    groups[Math.abs(p.x)>Math.abs(p.z)?p.x>0?0:2:p.z>0?1:3].push(p);
  }
  for(const [i,points] of groups.entries()){
    const normal=vec([1,0,-1,0][i],0,[0,1,0,-1][i]);
    const side=vec(-normal.z,0,normal.x);
    const lateral=(p:T.Vector3)=>p.dot(side);
    const mid=(Math.min(...points.map(lateral))+Math.max(...points.map(lateral)))*.5;
    for(const sign of [-1,1]){
      const lens=points.filter(p=>sign*(lateral(p)-mid)>0);
      if(!lens.length)continue;
      // Fit the outer support plane of the tilted diffuser, excluding
      // its buried backing. Both ends stay on that plane.
      const minY=Math.min(...lens.map(p=>p.y)),maxY=Math.max(...lens.map(p=>p.y));
      const front=(p:T.Vector3)=>p.dot(normal);
      const slope=(Math.max(...lens.filter(p=>p.y>maxY-.007).map(front))-
                   Math.max(...lens.filter(p=>p.y<minY+.007).map(front)))/(maxY-minY-.007);
      const depth=Math.max(...lens.map(p=>front(p)-slope*p.y))+.0006;
      const z=(Math.min(...lens.map(lateral))+Math.max(...lens.map(lateral)))*.5;
      const at=(y:number)=>normal.clone().multiplyScalar(depth+slope*y).addScaledVector(side,z).setY(y);
      windows.push({mesh,from:at(minY+.003),to:at(maxY-.003),half:side.clone().multiplyScalar(.004)});
    }
  }
}

export function robotStrips(root:T.Object3D,url:string){
  const windows:Window[]=[];
  root.traverse(mesh=>{
    if(!(mesh instanceof T.Mesh)||!(mesh.material instanceof T.MeshStandardMaterial)||mesh.material.name!=='TeamGlow')return;
    if(mesh.name==='FI02Windows'&&mesh.parent?.name==='FI02'){
      // bake_fi02 emits four separate quads. The lower edge is inset,
      // so include the bevel when deriving both the centre line and normal.
      const p=mesh.geometry.attributes.position;
      const vertex=(i:number)=>new T.Vector3().fromBufferAttribute(p,i);
      for(let i=0;i<p.count;i+=4){
        const half=vertex(i+3).sub(vertex(i)).multiplyScalar(.5);
        windows.push({mesh,from:vertex(i).add(half),to:vertex(i+1).add(half),half});
      }
    }else if(mesh.userData.li01Lens){
      const g=mesh.geometry;
      if(!g.boundingBox)g.computeBoundingBox();
      const {min,max}=g.boundingBox!;
      const level=mesh.userData.li01Level;
      const at=(z:number)=>vec(max.x+.0005,(min.y+max.y)*.5+(level ? .003 : 0),z);
      const half=vec(0,level ? .009 : (max.y-min.y)*.5,0);
      if(level){
        // The dual arm already has a dedicated HP panel.
        if(mesh.parent?.name!=='DualBar')windows.push({mesh,from:at(max.z),to:at(min.z),half,level});
      }else{
        let inner=max.z;
        const p=g.attributes.position;
        for(let i=0;i<p.count;i++)inner=Math.min(inner,Math.abs(p.getZ(i)));
        windows.push({mesh,from:at(max.z),to:at(inner),half},{mesh,from:at(-inner),to:at(min.z),half});
      }
    }else if(plateLamp(mesh,url)){
      const g=mesh.geometry;
      if(!g.boundingBox)g.computeBoundingBox();
      const {min,max}=g.boundingBox!,z=frontOnZ(mesh);
      for(const sign of [-1,1]){
        // The 12 mm CAD lens includes its buried flange. The exposed
        // stripe is centred on the front ridge at +/-65 mm.
        const at=(y:number)=>z?vec(sign*.065,y,max.z+.0006):vec(max.x+.0006,y,sign*.065);
        windows.push({mesh,from:at(min.y+.003),to:at(max.y-.003),half:z?vec(-.004,0,0):vec(0,0,.004)});
      }
    }else if(mesh.parent?.name==='Chassis'&&mesh.geometry.attributes.position.count===chassisCounts.get(url)){
      chassisPairs(mesh,windows);
    }
  });
  const tip=new T.Vector3();
  function draw(batch:StripBatch){
    for(const {mesh,from,to,half,level} of windows){
      const lamp=mesh.material as T.MeshStandardMaterial;
      if(!lamp.visible||!lamp.emissiveIntensity||level?.value===0)continue;
      let parent:T.Object3D|null=mesh;
      while(parent&&parent.visible)parent=parent.parent;
      if(parent)continue;
      const gain=lamp.emissiveIntensity/(lamp.emissiveIntensity+.64);
      batch.add(mesh.matrixWorld,from,level?tip.lerpVectors(from,to,level.value):to,half,lamp.emissive,gain);
    }
  }
  return {windows,draw};
}

// Keep the helper outside the pickable hierarchy and its framing bounds.
// Three updates the model first, then uploads these instances for this pose.
export function studioStrips(scene:T.Scene,asset:T.Object3D,url:string){
  const strips=robotStrips(asset,url);
  if(!strips.windows.length)return;
  const batch=stripBatch(strips.windows.length);
  batch.mesh.updateMatrixWorld=()=>{strips.draw(batch);batch.commit();};
  scene.add(batch.mesh);
  return batch.dispose;
}
