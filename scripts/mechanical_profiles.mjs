import {compileJoints} from './mechanical_joints.mjs';
import {jointTree,hangarTree} from './joint_tree.mjs';
// Bake metric joint-local collision cells from the same rigs as the player.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Vector3,Quaternion,Box3} from 'three';
import {prepareRobotScene} from '../frontend/src/customModels.ts';
import {playerHardware,gimbals} from '../frontend/src/player/formation.ts';
import {legRig} from '../frontend/src/robotRig.ts';
import {bindFoldingOmni} from '../frontend/src/foldingOmni.ts';
const models=playerHardware(JSON.parse(readFileSync('player/catalog.json'))['drive/models']).models;
const designs=JSON.parse(readFileSync('config/rules.json')).robot_designs;
const out=[];
const vec=v=>[v.x,v.z,v.y];
const vecq=q=>[-q.x,-q.z,-q.y,q.w];
function bounds(node,exclude,grid) {
  const cells=new Map(),p=new Vector3(),origin=node.getWorldPosition(new Vector3()),inv=node.getWorldQuaternion(new Quaternion()).invert();
  function visit(o) {
    if(exclude?.includes(o)||!o.visible)return;
    if(o.isMesh){
      const a=o.geometry.attributes.position;
      for(let i=0;i<a.count;i++){
        p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).sub(origin).applyQuaternion(inv);
        const id=vec(p).map(x=>Math.floor(x/grid)).join(',');
        if(!cells.has(id))cells.set(id,new Box3());
        cells.get(id).expandByPoint(p);
      }
    }
    o.children.forEach(visit);
  }
  visit(node);
  // Outward rounding at 0.1 mm. Never collapse sheet metal into a zero-volume box.
  return [...cells.values()].map(b=>[...vec(b.min).map(x=>Math.floor(x*1e4)),...vec(b.max).map(x=>Math.ceil(x*1e4))]);
}
function frame(o){return [...vec(o.getWorldPosition(new Vector3())),...vecq(o.getWorldQuaternion(new Quaternion()))]}
for(const [key,model] of Object.entries(models)){
  const id=Number(key),d=designs[id],heavy=d.role==='heavy';
  for(const alt of (id===2736||gimbals[id])?[false,true]:[false]){
    const url=d.drone?d.asset.replace('/robot-','/drone-'):alt&&id===2736?"/assets/rm27/Taurus3National.glb":alt?gimbals[id].alternate:model.asset;
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'');
    const rig=prepareRobotScene(scene,url,false);rig.updateMatrixWorld(true);
    const get=n=>{const o=rig.getObjectByName(n);assert.ok(o,id+' '+n);return o};
    const entry={id,alt,head:[],base:[],link:[],track:[],leg:[],rotors:[]};
    if(d.drone){
      entry.rotors=Array.from({length:4},(_,i)=>frame(get('Rotor_'+i)).slice(0,3));
    }else{
      const head=get(heavy?'HCLauncher':'GunPitch');
      head.visible=true;
      const yaw=heavy?null:get('Turret');
      if(yaw)yaw.rotation.y=0;
      if(!heavy)head.rotation.z=0;
      const fold=d.transform_allowed?bindFoldingOmni(rig):null;
      fold?.(0);rig.updateMatrixWorld(true);
      entry.head=bounds(head,null,.085);
      const linkName={2733:'FoldArm',2736:'ElevationLink',2737:'ElevationLink',2738:'ElevationLink',2773:'FoldArm',2774:'Roll',2775:'ElevationLink'}[id];
      const link=linkName?get(linkName):null;
      if(link)entry.link=bounds(link,[head],.085);
      if(yaw)entry.base=bounds(yaw,[link,head],.12);
      if(id===305||id===2735){
        const robot=get('Robot'),g=legRig(rig,id===305?robot.userData.leg_geometry:robot.userData.originLeg).geometry;
        const scale=robot.getWorldScale(new Vector3()).x;
        entry.leg=[scale*g.upper_m,scale*g.lower_m,(g.cadRadiusDelta??0)*scale,g.cadForwardKnee?-1:1];
      }
      for(let j=0;j<=(fold?32:0);j++){
        if(yaw)yaw.rotation.y=0;
        if(!heavy)head.rotation.z=0;
        fold?.(j/32);rig.updateMatrixWorld(true);
        entry.track.push([frame(yaw??head),frame(head),frame(link??head)]);
      }
      assert.ok(entry.head.length);
    }
    console.log(id,alt,entry.head.length,entry.base.length,entry.leg,entry.rotors[0]??'');
    if(!d.drone)entry.tree=jointTree(rig,id,d,get);else hangarTree(entry,d);
    compileJoints(entry);
    const massArea=upper=>entry.tree.filter(row=>row.upper===upper).reduce((a,row)=>a+row.weight,0);
    const upper=massArea(true),lower=massArea(false);
    // Keep the total exact in units of 10 g. The detachable module is outside the bare carrier.
    const units=kg=>Math.round((kg+Number.EPSILON)*100);
    const total=units(d.mass_kg);
    const topMass=units(d.gimbal_mass_kg??d.launcher_module_kg??(d.mass_kg*upper/(upper+lower)));
    const chassis=d.chassis_mass_kg===undefined?total-(d.launcher_module_kg?0:topMass):units(d.chassis_mass_kg);
    assert.ok(chassis>0&&topMass>=0);
    entry.gimbal_kg=topMass/100;
    entry.chassis_kg=chassis/100;
    out.push(entry);
  }
}
const data=JSON.stringify(out,(k,v)=>typeof v==='number'?Math.round(v*1e7)/1e7:v)+'\n';
const file='simulation/src/mechanical_profiles.json';
if(process.argv.includes('--check'))assert.equal(readFileSync(file,'utf8').replaceAll('\r\n','\n'),data);
else writeFileSync(file,data);
