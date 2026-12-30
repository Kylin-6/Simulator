import {heavyCamera} from './heavyCamera';
import * as T from 'three';
import type {Robot} from './types';
import type {VisionPose} from './scope';
import {tdtEye} from './tdt';
import {MUZZLE} from './heavyConcept';

const X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
// Three cameras look down -Z. The GLBs have +X forward, +Y up, +Z right.
const cameraBasis=new T.Quaternion().setFromAxisAngle(Y,-Math.PI/2);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));

// At 64 degrees the 305 and 2733 SM01 front faces are only 91 and
// 70 mm ahead of the lens. Keep the physical lens pose and clear the shell.
export function groundNear(robot?:Pick<Robot,'role'|'model_slot'|'launcher'>){
  const slot=robot?.model_slot;
  return robot?.role==='sentry'||slot===305||slot===2733||slot===2735||slot===2711||slot===2712 ? .01 : .1;
}

export function bindGroundOptics(asset:T.Object3D){
  const get=(name:string)=>asset.getObjectByName(name);
  const chassis=get('Chassis'),kind=chassis?.userData.rm27;
  const optical=get('OpticalCenter'),pitch=get('GunPitch'),cad=get('GunPitch_CAD');
  const quick=get('HCEndPitch'),glass=get('VisionGlass')??get('CameraLens');
  const arm=get('ArmCamera'),aux=get('Aux_ArmCamera'),lens=get('GunPitch_Lens');
  const pan=get('MastYaw')??get('TdtSightYaw'),tilt=get('MastPitch')??get('TdtSightPitch');
  const major=kind==='TDT'?get('Turret'):undefined;
  const bore=get('Bore'),connector=get('HCLauncher')??get('ChestModule');
  // Lens datums from scripts/hik_camera.test.cjs and omni_drive.mjs.
  // NJUST mounts the camera on the barrel shroud. TDT mounts it after roll and trim.
  const detector=connector?.name==='HCLauncher'?heavyCamera(connector):undefined;
  const visionMount=detector??get('AimCamera')??get('OriginAimLens')??
    (kind==='NJUST'?get('OpticFrame'):kind==='TDT'?pitch:kind==='omni'?cad:undefined);
  const visionOffset=new T.Vector3();
  if(kind==='NJUST')visionOffset.set(.031,-.001,0);
  if(kind==='TDT')visionOffset.set(.155,-.029,0);
  if(kind==='omni')visionOffset.set(.1397,.033,-.065);
  const offset=new T.Vector3(),local=new T.Quaternion(),delta=new T.Quaternion();
  let mount=optical;
  // Earlier TDT exports either lacked the lens or parented it to the chassis.
  if(major&&pan&&pan.parent===chassis)major.attach(pan);
  const legacyTdt=major&&!optical;
  if(legacyTdt){
    mount=major;
    offset.copy(tdtEye).sub(chassis!.position).sub(major.position);
  }else if(!mount){
    if(cad&&(kind==='balance'||kind==='dogleg'||kind==='omni')){
      // scripts/ground_parts.mjs: actual VT03 glass, in GunPitch_CAD mm.
      mount=cad;
      if(kind==='omni')offset.set(75.9225,27.15,-8.325);
      else offset.set(50.06,33.6,0);
      offset.add(new T.Vector3(73.602,13.9504,0)).multiplyScalar(.001);
    }else if(quick){
      // H01 exports before the quick-change socket carried OpticalCenter.
      mount=quick;offset.set(.113,.063,0);
    }else if(kind==='A234'&&lens instanceof T.Mesh){
      mount=lens;
      lens.geometry.computeBoundingBox();
      lens.geometry.boundingBox!.getCenter(offset);
    }else if(kind==='TDT'){
      // An unarticulated shell has only the neutral offset.
      mount=asset;offset.copy(tdtEye);
    }else if(glass&&pitch){
      // The cylinder mesh itself is rotated for export. Use the pitch frame for its axes.
      mount=pitch;pitch.worldToLocal(glass.getWorldPosition(offset));
    }else mount=pitch;
  }
  let cameraRoll:T.Object3D|undefined;
  const position=new T.Vector3(),rotation=new T.Quaternion(),forward=new T.Vector3();
  const muzzle=new T.Vector3(),direction=new T.Vector3(),reference=new T.Vector3();
  const base=new T.Vector3();
  const vision=new T.Vector3(),visionForward=new T.Vector3(),visionUp=new T.Vector3();
  const pose={detectorReady:true,base,position,rotation,forward,muzzle,direction,reference,vision,visionForward,visionUp};
  // VT03 is level relative to the large yaw stage. Only GunPitch elevates.
  function steer(yaw:number,elevation:number){
    if(kind!=='TDT'&&pan&&tilt){
      pan.rotation.y=yaw;
      tilt.rotation.z=elevation;
    }
  }
  function sample(r:Robot,yaw:number,elevation:number){
    let node=mount;
    position.copy(offset);
    const working=r.role==='engineer'||r.role==='heavy'&&r.launcher!=='installed'&&r.launcher!=='fitted';
    if(!optical&&working&&arm){
      node=r.unit_pickup?.arm===1&&aux?aux:arm;
      // assets/blender/robot_specs.py: vtm_camera, in the slew frame.
      position.set(.042,.018,0);
    }
    if(!node){
      // Historical and uploaded shells without joints only have the simulated mount.
      node=chassis??asset;
      position.set(0,r.muzzle_height_m??0,0);
    }
    node.updateWorldMatrix(true,false);
    // RobotModel's parent group follows the wheel contact plane, independently
    // of articulated parts, the camera offset and the balance recovery pose.
    base.setFromMatrixPosition((asset.parent??asset).matrixWorld);
    position.applyMatrix4(node.matrixWorld);
    rotation.setFromRotationMatrix(localMatrix.extractRotation(node.matrixWorld)).normalize();
    if(kind!=='TDT'&&!optical&&!mount&&!arm){
      rotation.multiply(local.setFromAxisAngle(Y,yaw)).multiply(delta.setFromAxisAngle(Z,elevation));
    }
    // The inverted transmitter remains physically attached to its cradle.
    // Derotate its video about the optical axis without moving the pupil.
    if(quick){
      cameraRoll??=quick.getObjectByName('CameraRoll');
      if(cameraRoll)rotation.multiply(local.setFromAxisAngle(X,-cameraRoll.rotation.x));
    }
    forward.copy(X).applyQuaternion(rotation);
    pose.detectorReady=!detector||!working;
    if(visionMount&&!(detector&&working)){
      visionMount.updateWorldMatrix(true,false);
      vision.copy(visionOffset).applyMatrix4(visionMount.matrixWorld);
      visionForward.copy(X).transformDirection(visionMount.matrixWorld);
      visionUp.copy(Y).transformDirection(visionMount.matrixWorld);
    }else{
      vision.copy(position);
      visionForward.copy(forward);
      visionUp.copy(Y).applyQuaternion(rotation);
    }
    const gun=cad??pitch??connector;
    if(gun){
      gun.updateWorldMatrix(true,false);
      direction.copy(X).transformDirection(gun.matrixWorld);
      if(bore)bore.getWorldPosition(muzzle);
      else if(kind==='omni')muzzle.set(.219326,0,-.008866534).applyMatrix4(gun.matrixWorld);
      else if(connector&&!pitch)muzzle.set(MUZZLE,0,0).applyMatrix4(gun.matrixWorld);
      else muzzle.set(r.muzzle_reach_m??0,kind==='TDT'?.010:0,0).applyMatrix4(gun.matrixWorld);
    }else{
      muzzle.copy(position);
      direction.copy(forward);
    }
    reference.copy(muzzle).addScaledVector(direction,10);
    return pose;
  }
  const localMatrix=new T.Matrix4();
  // A wall can bring the near plane inside the glass around the optical center.
  const cover=mount===pitch&&!optical&&glass&&pitch?glass:undefined;
  const visible=cover?.visible;
  function cockpit(active:boolean){
    if(cover)cover.visible=!active&&!!visible;
  }
  return {steer,sample,cockpit};
}

export type GroundPose=ReturnType<ReturnType<typeof bindGroundOptics>['sample']>;

// Test the actual posed meshes of intervening robots, including wrecks.
// The HUD rings and shield effects are siblings of the rig, not occluders.
export function visionObstacles(rigs:Map<string,T.Object3D>,observer:string){
  const ray=new T.Raycaster(),hits:T.Intersection[]=[];
  const end=new T.Vector3(),label=new T.Vector3();
  const test=(part:T.Object3D)=>{
    if(!hits.length&&part instanceof T.Mesh)part.raycast(ray,hits);
  };
  return (lens:GroundPose,dx:number,dz:number):NonNullable<VisionPose['blocked']>=>(point,target,visible)=>{
    ray.ray.origin.copy(lens.vision);
    end.set(point[0]-dx,point[2],point[1]-dz);
    const panel=target===undefined?undefined:rigs.get(target);
    let labelled=false;
    if(panel){
      if(!panel.visible)return true;
      // Match the closest number within one plate width of the physics datum.
      // Test the rendered surface before sending the physics face to the solver.
      let nearest=.135;
      panel.traverseVisible(node=>{
        if(node instanceof T.Mesh||!node.name.startsWith('ArmorNumber'))return;
        label.setFromMatrixPosition(node.matrixWorld);
        const gap=label.distanceTo(end);
        if(gap<nearest){
          nearest=gap;
          labelled=true;
          ray.ray.direction.copy(label);
        }
      });
      if(labelled){
        end.copy(ray.ray.direction);
        if(visible&&!visible([end.x+dx,end.z+dz,end.y]))return true;
      }
    }
    const d=ray.ray.direction.copy(end).sub(lens.vision);
    const distance=d.length();
    d.normalize();
    hits.length=0;
    for(const [id,rig] of rigs){
      if(id===observer)continue;
      // Unlabelled panels are baked into the hull. Allow half a plate
      // height around their datum only for the target mesh.
      ray.far=distance-(id===target?(labelled?1e-6:.125/2):0);
      rig.traverseVisible(test);
      if(hits.length)return true;
    }
    return false;
  };
}
const scopeDir=new T.Vector3(),scopeTurn=new T.Quaternion();
export function rideLens(camera:T.Camera,pose:GroundPose,scope?:{yaw:number;pitch:number},levelHorizon=false){
  camera.position.copy(pose.position);
  camera.quaternion.copy(pose.rotation).multiply(cameraBasis);
  if(scope){
    // The separate lob sight has its own ray. Carry the mount's roll through
    // the shortest rotation onto it, without a singular world-up lookAt.
    const a=wrap(scope.yaw),c=Math.cos(scope.pitch);
    scopeDir.set(c*Math.cos(a),Math.sin(scope.pitch),c*Math.sin(a));
    camera.quaternion.premultiply(scopeTurn.setFromUnitVectors(pose.forward,scopeDir));
  }
  camera.up.copy(Y).applyQuaternion(camera.quaternion);
  // Roll only around the optical axis. Fade out near vertical or overturned
  // poses where the horizon is ambiguous. Keep the lens and reticle ray fixed.
  if(levelHorizon&&camera.up.y>0){
    const rightY=scopeDir.copy(X).applyQuaternion(camera.quaternion).y;
    const weight=T.MathUtils.smoothstep(camera.up.y,0,.5);
    camera.rotateZ(-Math.atan2(rightY,camera.up.y)*weight);
    camera.up.copy(Y).applyQuaternion(camera.quaternion);
  }
}
