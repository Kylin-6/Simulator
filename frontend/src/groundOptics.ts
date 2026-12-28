import * as T from 'three';
import type {Robot} from './types';
import {tdtEye} from './tdt';
import {MUZZLE} from './heavyConcept';

const X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
// Three cameras look down -Z. The GLBs have +X forward, +Y up, +Z right.
const cameraBasis=new T.Quaternion().setFromAxisAngle(Y,-Math.PI/2);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));

// ORIGIN's SM01 top surface enters the 64° view just 21 mm from the glass.
// The same short near plane keeps the sentries' off-axis armour intact.
export function groundNear(robot?:Pick<Robot,'role'|'model_slot'>){
  return robot?.role==='sentry'||robot?.model_slot===2735 ? .01 : .1;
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
  const offset=new T.Vector3(),local=new T.Quaternion(),delta=new T.Quaternion();
  let mount=optical;
  // Earlier TDT exports either lacked the lens or parented it to the chassis.
  const legacyTdt=major&&(!optical||pan?.parent===chassis);
  if(legacyTdt){
    mount=major;
    offset.copy(tdtEye).sub(chassis!.position).sub(major.position);
  }else if(!mount){
    if(cad&&(kind==='balance'||kind==='dogleg'||kind==='omni')){
      // scripts/ground_parts.mjs: actual VT03 glass, in GunPitch_CAD mm.
      mount=cad;
      if(kind==='omni')offset.set(75.9225,18.7,-.99934);
      else offset.set(50.06,33.6,0);
      offset.add(new T.Vector3(73.602,13.9504,0)).multiplyScalar(.001);
    }else if(quick){
      // scripts/heavy_body.mjs: the blue glass alongside the quick connector.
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
  const position=new T.Vector3(),rotation=new T.Quaternion(),forward=new T.Vector3();
  const muzzle=new T.Vector3(),direction=new T.Vector3(),reference=new T.Vector3();
  const base=new T.Vector3();
  const pose={base,position,rotation,forward,muzzle,direction,reference};
  // VT03 is level relative to the large yaw stage. Only GunPitch elevates.
  const sightPitch=(elevation:number)=>kind==='TDT'?0:elevation;
  function steer(yaw:number,elevation:number){
    if(pan&&tilt){
      // The parent already supplied the large yaw, including its fold motion.
      pan.rotation.y=yaw-(major?.rotation.y??0);
      tilt.rotation.z=sightPitch(elevation);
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
    if(legacyTdt||!optical&&(!mount&&!arm||kind==='TDT')){
      rotation.multiply(local.setFromAxisAngle(Y,yaw-(major?.rotation.y??0))).multiply(delta.setFromAxisAngle(Z,sightPitch(elevation)));
    }
    forward.copy(X).applyQuaternion(rotation);
    const gun=cad??pitch??connector;
    if(gun){
      gun.updateWorldMatrix(true,false);
      direction.copy(X).transformDirection(gun.matrixWorld);
      if(bore)bore.getWorldPosition(muzzle);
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
