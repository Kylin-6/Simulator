import {Quaternion,type Object3D} from 'three';
import {poseLegs,type LegRig} from './robotRig';

// Same samples used for the simulation envelope in folding_infantry.rs.
// Keep the original CAD frame for the six driven links on each ORIGIN leg.
export function bindFoldingInfantry(asset:Object3D){
  const joint=(name:string)=>{
    const o=asset.getObjectByName(name);
    if(!o)throw Error('Missing folding infantry joint '+name);
    return o;
  };
  const deck=joint('Chassis'),yaw=joint('Turret'),head=joint('GunPitch');
  const yawMotor=asset.getObjectByName('YawMotorPulley');
  const minor=asset.getObjectByName('SmallYaw');
  const pitchCrank=asset.getObjectByName('TaurusPitchCrank');
  const pitchRod=pitchCrank?joint('TaurusPitchRod'):undefined;
  const tracks=(deck.userData.foldTracks as [string,number[]][]).map(([name,keys])=>({node:joint(name),keys}));
  // The exported DreamChaser thread makes 56 turns over 132 mm.
  const screw=asset.getObjectByName('LiftScrew'),table=screw?joint('LiftTable'):undefined;
  const top=tracks.find(track=>track.node===table)?.keys[1];
  const count=tracks[0].keys.length/7-1,delta=new Quaternion();
  const path=deck.userData.legPath as number[]|undefined;
  const cad=path?joint('Robot'):undefined;
  const data=cad?.userData.originLeg;
  const rig:LegRig|undefined=cad?{kind:'serial',geometry:typeof data==='string'?JSON.parse(data):data,
    thigh:['R','L'].map(n=>joint('Leg'+n+'_Thigh')),shank:['R','L'].map(n=>joint('Leg'+n+'_Shank'))}:undefined;
  const wheels=cad?[joint('Wheel_0'),joint('Wheel_1')]:[],lengths=[0,0];
  return (progress:number,legs?:number[],hip=0,_fine?:number,dead=false)=>{
    const t=Math.max(0,Math.min(1,progress)),u=t*count,i=Math.min(count-1,Math.floor(u)),f=u-i;
    const k=i*7;
    for(const {node,keys} of tracks){
      node.position.set(keys[k]+(keys[k+7]-keys[k])*f,keys[k+1]+(keys[k+8]-keys[k+1])*f,keys[k+2]+(keys[k+9]-keys[k+2])*f);
      if(!node.name.startsWith('Wheel_'))node.quaternion.fromArray(keys,k+3).slerp(delta.fromArray(keys,k+10),f);
    }
    if(screw&&table&&top!==undefined)screw.rotation.y=(table.position.y-top)*56*2*Math.PI/.132;
    const a=yaw.rotation.y;
    const travel=Math.max(0,1-t/(deck.userData.foldAlignment??1));
    yaw.rotation.y=Math.atan2(Math.sin(a),Math.cos(a))*travel;
    // Equal pitch diameters, open belt. Local +Z of the motor maps to +Y.
    if(yawMotor)yawMotor.rotation.z=yaw.rotation.y;
    head.rotation.z*=travel;
    // Upper parallelogram follows live aim. The lower four-bar uses foldTracks.
    if(pitchCrank&&pitchRod){
      pitchCrank.rotation.z=head.rotation.z;
      pitchRod.rotation.z=-head.rotation.z;
    }
    // The forward stage turns around its own, offset pivot. The two angles sum to aim.
    if(minor){
      minor.rotation.y=Math.sin(yaw.rotation.y)*Math.PI/18;
      yaw.rotation.y-=minor.rotation.y;
    }
    if(path&&cad&&rig?.kind==='serial'){
      const j=i*2,span=path[j]+(path[j+2]-path[j])*f,swing=path[j+1]+(path[j+3]-path[j+1])*f;
      const rest=path[0]*cad.scale.x;
      for(let side=0;side<2;side++){
        const shift=legs?(legs[side]-rest)/cad.scale.x:0;
        // The tunnel track controls hip swing, but cannot retract a dead robot's gas springs.
        const reach=dead&&legs?legs[side]/cad.scale.x:span+shift*(1-t);
        lengths[side]=reach-(rig.geometry.cadRadiusDelta??0);
      }
      poseLegs(rig,lengths,wheels,swing+hip*(1-t));
    }
  };
}
