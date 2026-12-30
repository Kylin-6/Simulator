import * as THREE from 'three';
import {inheritWorld} from './matchBatches';

const standard=THREE.Object3D.prototype;
const origin=new THREE.Vector3(),unit=new THREE.Vector3(1,1,1),neutral=new THREE.Quaternion();

// Only flat-walk standard transforms and the known CAD identity shortcut.
// A batch, rack or other custom updater owns its entire subtree, even when
// currently hidden. It must run in the same order as Three's traversal.
class Pose{
  readonly matrix:THREE.Matrix4;
  readonly world:THREE.Matrix4;
  readonly p:THREE.Vector3;
  readonly q:THREE.Quaternion;
  readonly s:THREE.Vector3;
  method:THREE.Object3D['updateMatrixWorld'];
  readonly custom:boolean;
  identity:boolean;
  lastP:THREE.Vector3;
  lastQ:THREE.Quaternion;
  lastS:THREE.Vector3;
  moved=true;
  end=0;

  constructor(readonly o:THREE.Object3D,readonly parent:Pose|null){
    this.method=o.updateMatrixWorld;
    this.identity=this.method===inheritWorld;
    this.custom=parent!==null&&(this.method!==standard.updateMatrixWorld&&!this.identity||
      !o.matrixAutoUpdate||!o.matrixWorldAutoUpdate||o.updateMatrix!==standard.updateMatrix);
    this.matrix=o.matrix;this.world=o.matrixWorld;
    this.p=o.position;this.q=o.quaternion;this.s=o.scale;
    this.lastP=this.identity?origin:this.p.clone();
    this.lastQ=this.identity?neutral:this.q.clone();
    this.lastS=this.identity?unit:this.s.clone();
  }
}

// The renderer forces every descendant of the scene, including the thousands
// of original mounts behind hardware and joint batches. Track exact local
// poses in traversal order and propagate changes through the parent links.
export function bindDriveMatrices(scene:THREE.Scene){
  const original=scene.updateMatrixWorld;
  if(original!==standard.updateMatrixWorld)return;
  const poses:Pose[]=[];
  const lastRoot=new THREE.Matrix4();
  let stale=true;
  function invalidate(){stale=true;}
  function clear(){
    for(const {o,custom} of poses)if(!custom){
      o.removeEventListener('childadded',invalidate);
      o.removeEventListener('childremoved',invalidate);
    }
    poses.length=0;
  }
  function visit(o:THREE.Object3D,parent:Pose|null){
    const state=new Pose(o,parent);
    poses.push(state);
    if(state.custom)return;
    o.addEventListener('childadded',invalidate);
    o.addEventListener('childremoved',invalidate);
    for(const child of o.children)visit(child,state);
    state.end=poses.length;
  }
  function update(force?:boolean){
    if(force||scene.parent||!scene.matrixAutoUpdate||!scene.matrixWorldAutoUpdate||scene.updateMatrix!==standard.updateMatrix){
      stale=true;
      original.call(scene,force);
      return;
    }
    if(stale){
      clear();
      original.call(scene,force);
      visit(scene,null);
      lastRoot.copy(scene.matrixWorld);
      stale=false;
      return;
    }
    const root=poses[0];
    scene.updateMatrix();
    // A camera probe may already have evaluated this root, but not its
    // other descendants. Compare against the previous full traversal.
    root.moved=!lastRoot.equals(scene.matrix);
    if(root.moved)lastRoot.copy(scene.matrix);
    scene.matrixWorld.copy(scene.matrix);
    scene.matrixWorldNeedsUpdate=false;
    for(let i=1;i<poses.length;i++){
      const state=poses[i],o=state.o;
      if(state.custom){
        o.updateMatrixWorld(true);
        continue;
      }
      if(o.updateMatrixWorld!==state.method||o.updateMatrix!==standard.updateMatrix||
        o.matrix!==state.matrix||o.matrixWorld!==state.world||
        !o.matrixAutoUpdate||!o.matrixWorldAutoUpdate){
        o.updateMatrixWorld(true);
        i=state.end-1;
        stale=true;
        continue;
      }
      const local=!state.p.equals(state.lastP)||!state.q.equals(state.lastQ)||!state.s.equals(state.lastS);
      const parent=state.parent!;
      // Explicit mount and camera queries use updateWorldMatrix and can
      // have written an intermediate pose since the previous draw.
      state.moved=local||parent.moved||o.matrixWorldNeedsUpdate;
      if(!state.moved)continue;
      if(local||o.matrixWorldNeedsUpdate){
        if(local&&state.identity){
          // inheritWorld's one-way transition, without rebuilding the
          // entire scene when a resting joint first starts moving.
          state.identity=false;
          state.method=o.updateMatrixWorld=standard.updateMatrixWorld;
          state.lastP=state.p.clone();
          state.lastQ=state.q.clone();
          state.lastS=state.s.clone();
        }else if(local){
          state.lastP.copy(state.p);
          state.lastQ.copy(state.q);
          state.lastS.copy(state.s);
        }
        state.matrix.compose(state.p,state.q,state.s);
        o.matrixWorldNeedsUpdate=false;
      }
      if(state.identity)state.world.copy(parent.world);
      else state.world.multiplyMatrices(parent.world,state.matrix);
    }
  }
  scene.updateMatrixWorld=update;
  return ()=>{clear();if(scene.updateMatrixWorld===update)scene.updateMatrixWorld=original;};
}
