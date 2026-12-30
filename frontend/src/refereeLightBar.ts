import * as T from 'three';
import {dualFace,li01Parts} from './li01Geometry';
import rm26Assets from './rm26Assets.json';
import exportsByUrl from './lightBarExports.json';
import {lodKey} from './robotLod';

type Datum=[number,number,number];
type Installation={
  mount:string; emitter:string; body:string; key:number; previousKey?:number;
  remove:[number,number][]; face?:Datum; rear45?:boolean;
};
// Whole index ranges in the original exporter batches. Preserve mounting
// hardware even where it overlaps the case. Never apply a range to another
// topology. The two rear 45° datums are in Turret coordinates, not world.
const cad=new Map<string,Installation>([
  ['/assets/robot-2733-spec2027.glb',{
    mount:'Turret',emitter:'LightBarMain',body:'Turret_CAD_1',key:2875188550,
    remove:[],face:[-181.774,241.72,-.00467],rear45:true,
  }],
  ['/assets/rm27/A234.glb',{
    mount:'Turret',emitter:'LightBarMain',body:'Turret_Black',key:3978292368,
    remove:[[1767,7662]],face:[-206.9286,116.4642,0],rear45:true,
  }],
  ['/assets/rm27/balance.glb',{
    // The two brackets occupy 108..144 and 180..216 ahead of the frame.
    // The TB48 frame retains the same first 216 indexed positions.
    mount:'ArmorMount_2',emitter:'LightBarMain',body:'Chassis_CAD_1',key:2090051128,previousKey:648956120,
    remove:[[0,108],[144,180]],face:[3.5,80,0],
  }],
  ['/assets/rm27/robot-2771-spec2027.glb',{
    mount:'Chassis',emitter:'LightBarMain',body:'Chassis_CAD_1',key:3425805404,
    remove:[[12348,12492]],rear45:true,
  }],
]);
const oldNames=new Map([
  ['Turret',['Turret_TeamGlow','Turret_RobotMatteGraphite']],
  ['Chassis',['Chassis_TeamGlow','Chassis_RobotMatteGraphite']],
  ['LightBar',['LightBar_TeamGlow','LightBar_RobotMatteGraphite']],
]);
for(const [url,entry] of Object.entries(exportsByUrl)){
  const [mount,key,start]=entry as [string,number,number];
  const [emitter,body]=oldNames.get(mount)!;
  // Three bevelled Blender boxes with 324 indices apiece.
  cad.set(url,{mount,emitter,body,key,remove:[[start,start+972]]});
}

function trimHousing(mesh:T.Mesh,installation:Installation){
  const g=mesh.geometry as T.BufferGeometry;
  const key=lodKey(g);
  if(!g.index||key===undefined||(key!==installation.key&&key!==installation.previousKey))return false;
  const p=g.getAttribute('position'),src=g.index.array,keep:number[]=[];
  for(let i=0;i<src.length;i+=3){
    if(installation.remove.some(([a,b])=>i>=a&&i<b)){
      // A234 part 297 includes two 17 mm brackets on 105 mm centres,
      // their connector and lead. In this export their vertex bands are
      // 33.650..60.198 mm (next vertices 29.276 and 62.716 mm).
      if(installation.body!=='Turret_Black')continue;
      const a=p.getZ(src[i]),b=p.getZ(src[i+1]),c=p.getZ(src[i+2]);
      if(Math.max(Math.abs(a),Math.abs(b),Math.abs(c))>Math.fround(.060198)||
        Math.min(Math.abs(a),Math.abs(b),Math.abs(c))<Math.fround(.03365))continue;
    }
    keep.push(src[i],src[i+1],src[i+2]);
  }
  if(!keep.length)mesh.removeFromParent();
  else{
    const clean=new T.BufferGeometry();
    for(const [key,attr] of Object.entries(g.attributes))clean.setAttribute(key,attr);
    clean.setIndex(keep);
    mesh.geometry=clean;
  }
  return true;
}

// Transform the installation point with its carrier, but do not scale the
// hardware. Keeping the inverse in the local matrix also handles shear from
// non-uniformly scaled parents. Showroom framing happens outside the rig.
function attach(parent:T.Object3D,position:T.Vector3,rear45:boolean,light:T.MeshStandardMaterial){
  parent.updateWorldMatrix(true,false);
  const rotation=parent.getWorldQuaternion(new T.Quaternion());
  if(rear45)rotation.multiply(new T.Quaternion().setFromEuler(new T.Euler(0,Math.PI,-Math.PI/4,'ZYX')));
  const world=new T.Matrix4().makeRotationFromQuaternion(rotation.normalize())
    .setPosition(position.applyMatrix4(parent.matrixWorld));
  const local=parent.matrixWorld.clone().invert().multiply(world);
  for(const mesh of li01Parts(light)){
    mesh.matrixAutoUpdate=false;
    mesh.matrix.copy(local);
    local.decompose(mesh.position,mesh.quaternion,mesh.scale);
    parent.add(mesh);
  }
}

const prepared=new WeakMap<T.Object3D,T.Object3D>();
export function prepareLightBar(source:T.Object3D,url:string,finish:(rig:T.Object3D)=>T.Object3D){
  const installation=cad.get(url),dual=url==='/assets/robot-heavy-dual.glb';
  const integrated=url==='/assets/rm27/Taurus3National.glb'||Object.prototype.hasOwnProperty.call(rm26Assets,url)||url==='/assets/rm27/TDT.glb'||['/assets/rm27/NJUST.glb','/assets/rm27/NJUSTRegional.glb','/assets/rm27/NJUSTProvincial.glb'].includes(url)||url==='/assets/rm27/ORIGIN.glb';
  if(!installation&&!dual&&!integrated)return finish(source);
  const cached=prepared.get(source);
  if(cached)return cached;
  const rig=source.clone(true);
  // Current Blender exports use a separate, face-centred group. The
  // bracket remains on its carrier and other TeamGlow parts stay intact.
  const module=rig.getObjectByName('LI01');
  if((installation||integrated)&&module?.userData.li01Module===true){
    const lens=module.children.find(o=>o instanceof T.Mesh&&o.material.name==='TeamGlow');
    if(!(lens instanceof T.Mesh)||!(lens.material instanceof T.MeshStandardMaterial))return finish(source);
    module.clear();
    const template=finish(rig);
    attach(template.getObjectByName('LI01')!,new T.Vector3(),false,lens.material);
    prepared.set(source,template);
    return template;
  }
  const name=installation?.mount??'DualBar';
  const parent=rig.getObjectByName(name);
  const byMaterial=(name:string)=>parent?.children.find(o=>o instanceof T.Mesh&&o.material.name===name);
  // A new dual export already contains three named parts. Replace those
  // before batching as well, so the chassis cannot absorb the housing.
  const named=dual&&parent?.getObjectByName('LightBarMain')?.userData.li01Lens===true;
  const old=installation?parent?.getObjectByName(installation.emitter):
    named?parent?.getObjectByName('LightBarMain'):byMaterial('TeamGlow');
  const body=installation?rig.getObjectByName(installation.body):
    named?parent?.getObjectByName('LightBarHousing'):byMaterial('Anodized');
  if(!(old instanceof T.Mesh)||old.parent!==parent||!(old.material instanceof T.MeshStandardMaterial)||
     old.material.name!=='TeamGlow'||!(body instanceof T.Mesh))return finish(source);
  // Measured outer face of the former proxy, relative to its own support.
  const at=old.position.clone();
  if(dual){
    if(named)parent?.getObjectByName('LightBarAux')?.removeFromParent();
    else at.set(...dualFace);
    body.removeFromParent();
  }else if(installation){
    if(!trimHousing(body,installation))return finish(source);
    if(installation.face)at.fromArray(installation.face).multiplyScalar(.001);
    else if(!installation.rear45)at.x+=.002;
  }
  old.removeFromParent();
  // Install after rigid batching so HP clipping and team lamps cannot be
  // merged into another surface. The three buffers are shared by all cars.
  const template=finish(rig);
  attach(template.getObjectByName(name)!,at,!!installation?.rear45,old.material);
  prepared.set(source,template);
  return template;
}
