import {Mesh,MeshStandardMaterial,Quaternion,Vector3,type Object3D} from 'three';
import type {Robot} from './types';
import {tdtFine} from './sentryYaw';

// Coordinates in metres in the approved rig (+X nose, +Y up, +Z right).
// In the 852 x 532 hangar image the centre hits the bevel of the left armour.
// At zero yaw the lens is 20 mm above the annotated point. The horizontal
// offset stays fixed on the large yaw stage throughout a chassis spin.
const tilt=Math.PI/12;
export const tdtEye=new Vector3(.0635-.007,.123+.0625*Math.cos(tilt)+.006*Math.sin(tilt)+.020,
  -.251+.0625*Math.sin(tilt)-.006*Math.cos(tilt));

const deg=Math.PI/180,knots=[0,.23,.44,.55,.67,.78,1];
const smooth=(p:number)=>{const u=Math.min(1,Math.max(0,p));return u*u*(3-2*u);};
// The feed shares the small yaw axis in X/Z. Distribute twist along the
// free section only, leaving both strain reliefs rigid in their own frames.
export function bindTdtLoom(asset:Object3D,unitsPerMm=.001){
  const mesh=asset.getObjectByName('TdtGimbalFeed')?.children.find(o=>o instanceof Mesh);
  if(!(mesh instanceof Mesh))return;
  const geometry=mesh.geometry=mesh.geometry.clone();
  const pos=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
  const rest=pos.clone(),normals=normal.clone();
  const weights=Array.from({length:pos.count},(_,i)=>smooth((pos.getY(i)/unitsPerMm-32)/42));
  let last=0;
  return (angle:number)=>{
    if(mesh.parent?.visible===false)return;
    if(angle===last)return;
    last=angle;
    for(let i=0;i<weights.length;i++){
      const a=angle*weights[i],c=Math.cos(a),s=Math.sin(a);
      const x=rest.getX(i),z=rest.getZ(i),nx=normals.getX(i),nz=normals.getZ(i);
      pos.setXYZ(i,x*c+z*s,rest.getY(i),z*c-x*s);
      normal.setXYZ(i,nx*c+nz*s,normals.getY(i),nz*c-nx*s);
    }
    pos.needsUpdate=normal.needsUpdate=true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  };
}
export function tdtAxes(y:number,elevation:number,p:number,fine=0){
  const u=p*6,j=Math.min(5,Math.floor(u)),track=1-smooth(p/.33);
  const yaw=Math.atan2(Math.sin(y),Math.cos(y)),pitch=Math.max(-10*deg,Math.min(35*deg,elevation))+10*deg;
  const trim=Math.atan2(Math.sin(fine),Math.cos(fine));
  return {
    major:(yaw-trim)*track,
    trim:trim*track-13*deg*smooth((p-.22)/.68),
    roll:-Math.PI/2*smooth(knots[j]+(knots[j+1]-knots[j])*(u-j)),
    pitch:-10*deg+pitch*track
  };
}

const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1);
function attitude(r:Robot){
  const a=r.quaternion;
  return a?new Quaternion(-a[0],-a[2],-a[1],a[3]).normalize():new Quaternion().setFromAxisAngle(Y,-r.heading);
}
const angle=(a:number,b:number,t:number)=>a+t*Math.atan2(Math.sin(b-a),Math.cos(b-a));

// The bearing is on the vertical centreline. Only the bore follows roll and trim.
// Position offsets and direction in the Three world axes, relative to robotWorld.
export function tdtOptics(r:Robot,old=r,t=1){
  const aim=angle(old.aim,r.aim,t);
  const start=old.transform_progress??0;
  const axis=tdtAxes(angle(old.heading,r.heading,t)-aim,
    old.pitch+(r.pitch-old.pitch)*t,Math.max(0,Math.min(1,start+((r.transform_progress??0)-start)*t)),tdtFine(old,r,t));
  const q=attitude(old).slerp(attitude(r),t).normalize();
  const muzzle=new Vector3(0,.186,0).applyQuaternion(q);
  const rot=new Quaternion();
  q.multiply(rot.setFromAxisAngle(Y,axis.major));
  const eye=tdtEye.clone().applyQuaternion(q);
  q.multiply(rot.setFromAxisAngle(X,axis.roll));
  muzzle.add(new Vector3(.136,.176,0).applyQuaternion(q));
  q.multiply(rot.setFromAxisAngle(Y,axis.trim)).multiply(rot.setFromAxisAngle(Z,axis.pitch));
  const direction=X.clone().applyQuaternion(q);
  muzzle.add(new Vector3(0,.010,0).applyQuaternion(q)).addScaledVector(direction,r.muzzle_reach_m??0);
  return {eye,muzzle,direction};
}

export function tdtLockOrigins(r:Robot){
  if(r.model_slot!==2774)return;
  const {eye,muzzle}=tdtOptics(r);
  const court=(v:Vector3):[number,number,number]=>[r.x+v.x,r.y+v.z,r.z+v.y];
  return {eye:court(eye),muzzle:court(muzzle)};
}

// At 900 px height and 64° vertical FOV, clear a 30 px radius around
// the view centre and feather the TDT body back in out to 60 px.
// Only self fragments which approach the crosshair are masked. A stationary
// screen-space pattern gives overlapping parts the same feather and no shimmer.
export const tdtClearRadius=30*Math.tan(32*deg)/450;
export function bindTdtSightMask(asset:Object3D,enabled:{value:number}){
  const materials=new Set<MeshStandardMaterial>();
  asset.traverse(o=>{
    if(o.parent?.name==='MuzzleSpeedModule')return;
    if(o instanceof Mesh&&o.material instanceof MeshStandardMaterial)materials.add(o.material);
  });
  const undo:Array<()=>void>=[];
  for(const m of materials){
    const compile=m.onBeforeCompile,key=m.customProgramCacheKey,cache=key.call(m);
    m.customProgramCacheKey=()=>cache+'-tdt-optics';
    m.onBeforeCompile=(shader,renderer)=>{
      compile.call(m,shader,renderer);
      if(shader.uniforms.tdtClear) return;
      shader.uniforms.tdtClear=enabled;
      shader.fragmentShader='uniform float tdtClear;\n'+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(tdtClear>0.0){
          float radius=length(vViewPosition.xy)/max(vViewPosition.z,0.0001);
          float rim=smoothstep(tdtClear,2.0*tdtClear,radius);
          float threshold=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          if(rim<=threshold)discard;
        }`);
    };
    m.needsUpdate=true;
    undo.push(()=>{m.onBeforeCompile=compile;m.customProgramCacheKey=key;m.needsUpdate=true;});
  }
  return ()=>undo.forEach(fn=>fn());
}
