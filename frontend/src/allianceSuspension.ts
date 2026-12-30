import type {Object3D} from 'three';

// Millimetres in the Alliance 省赛 最大‘ configuration. The rod ends are
// POS5 centres, the guide runs parallel to the upper arm at Y = -10.25.
export function screwPose(theta:number,nut:Object3D,rod:Object3D,units:number){
  const c=Math.cos(theta),s=Math.sin(theta);
  const u=5*c-75*s,v=-5*s-75*c;
  const x=u+Math.sqrt(Math.max(0,80**2-(v+10.25)**2));
  nut.position.x=(x-130.0186971)*units;
  rod.rotation.z=Math.atan2(x*s-10.25*c+75,x*c+10.25*s-5)+.358531484526;
}
