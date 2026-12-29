import * as THREE from 'three';

// Rigid vertex runs from the 43,105-vertex DartAssembly export. The same
// position stream feeds every LOD. The upper bearings and side frames stay
// fixed. Each pair of side arms turns about its own projected CAD pin.
const tray=[
  22371,22508,22819,22847,22906,23031,23327,23447,23558,23669,23713,23739,
  23780,23808,24169,24226,24270,24299,24543,24569,36928,37087,37126,37160,
  37187,37221,38833,38917,38992,39114,39231,39490,39612,39640,39713,39780,
  39839,39896,40077,40153,40960,40989,41776,41814,42096,42280,42948,42981,
];
const motor=[22847,22906,23031,23090];
const arms=[
  [22218,22268,22706,22750,23256,23288,23491,23523,24101,24130,24226,24270,
   24299,24338,24377,24416,24514,24543,36899,36928,37087,37126,37365,37391,40849,40889,41920,41966],
  [22508,22607,23157,23256,23288,23327,23447,23491,23523,23558,23669,23713,
   23739,23780,23885,23917,23946,24029,24130,24169,24338,24377,24416,24445],
  [22087,22154,22639,22706,23808,23885,23917,23946],
  [22304,22371,23090,23157],
  [24029,24101,24445,24514],
  [22750,22819,24569,24641],
];

// Baked from the two scissor linkages in 飞镖发射架装配体, at equal intervals
// of tray travel. Columns: centre offset in the side plane, then rotations of
// the two crossed arms, two upper links and two lower links. Angles unwrapped.
const keys=[
  [0,0,0,0,0,0,0,0],
  [.0003178,.007402,.092702,-.0763669,-.0442305,.0730906,.0833037,-.0759827],
  [.0005573,.0147494,.1817443,-.1463457,-.0815001,.1400891,.1632066,-.1441844],
  [.0007636,.0220409,.2689826,-.2111499,-.112042,.2026953,.2409999,-.2058282],
  [.0009716,.0292777,.356014,-.2714649,-.1356769,.2621776,.3177222,-.261387],
  [.0012136,.0364672,.4444428,-.3275952,-.1518167,.319664,.3942798,-.3106964],
  [.0015243,.0436289,.5361354,-.3795093,-.1593886,.3763712,.4715069,-.3528604],
  [.0019438,.0508073,.6335746,-.4268214,-.156648,.4338687,.5501596,-.385907],
  [.0025181,.058097,.7404962,-.4687397,-.1407844,.4944758,.6307678,-.4059819],
];
const centre=[-.36576,.42911],bottom=[-.34374,.30309];
const pins=[centre,centre,[-.39377,.55063],[-.38079,.55143],bottom,bottom];
const axis=new THREE.Vector3(.0199733594,0,.999800513).normalize();
const horizontal=new THREE.Vector3(axis.z,0,-axis.x);
export const trayTravel=horizontal.clone().multiplyScalar(-.06104).setY(.99813).multiplyScalar(.14283245);

// Premerge uploads across short gaps in the fixed frame (indices in vertices).
function uploadSpans(groups:number[][]){
  const spans:{start:number;end:number}[]=[];
  for(const runs of groups)for(let i=0;i<runs.length;i+=2)spans.push({start:runs[i],end:runs[i+1]});
  const merged:typeof spans=[];
  for(const span of spans.sort((a,b)=>a.start-b.start)){
    const last=merged.at(-1);
    if(last&&span.start-last.end<=64)last.end=Math.max(last.end,span.end);
    else merged.push(span);
  }
  return merged;
}
const positions=uploadSpans([tray,motor,...arms]),normals=uploadSpans(arms);

// Bind after the LOD baker's indices have been looked up against the static
// source. Both teams share the index buffers, never their animated vertices.
export function bindDartLoader(mesh:THREE.Mesh){
  const source=mesh.geometry;
  const p=source.attributes.position,n=source.attributes.normal;
  if(p.count!==43105||source.index?.count!==72096)return ()=>{};
  const g=new THREE.BufferGeometry();
  for(const [name,attr] of Object.entries(source.attributes))g.setAttribute(name,attr);
  const position=p.clone().setUsage(THREE.DynamicDrawUsage),normal=n.clone().setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position',position);
  g.setAttribute('normal',normal);
  g.boundingSphere=source.boundingSphere;
  g.boundingBox=source.boundingBox;
  // The exported positions and normals are tightly packed float triples.
  const src=p.array,dst=position.array,srcN=n.array,dstN=normal.array;
  const offset=new THREE.Vector3(),hub=new THREE.Vector3();
  const pivot=new THREE.Vector3(),rotation=new THREE.Quaternion();
  function pose(runs:number[],shift?:THREE.Vector3,pin?:number[],angle=0){
    if(pin)rotation.setFromAxisAngle(axis,angle);
    const dx=shift?.x??0,dy=shift?.y??0,dz=shift?.z??0;
    const qx=rotation.x,qz=rotation.z,qw=rotation.w;
    for(let r=0;r<runs.length;r+=2){
      const start=runs[r],end=runs[r+1];
      if(pin){
        const front=p.getZ(start)>0;
        pivot.copy(horizontal).multiplyScalar(pin[0]+(front?.00167:0));
        pivot.y=pin[1]+(front?.00111:0);
      }
      if(!pin){
        for(let i=start*3;i<end*3;i+=3){
          dst[i]=src[i]+dx;
          dst[i+1]=src[i+1]+dy;
          dst[i+2]=src[i+2]+dz;
        }
        continue;
      }
      // Same operation order as Vector3.applyQuaternion. The hinge axis
      // has no Y component. Normals rotate about the origin, without shift.
      const px=pivot.x,py=pivot.y,pz=pivot.z;
      for(let i=start*3;i<end*3;i+=3){
        const x=src[i]-px,y=src[i+1]-py,z=src[i+2]-pz;
        const tx=-2*qz*y,ty=2*(qz*x-qx*z),tz=2*qx*y;
        dst[i]=x+qw*tx-qz*ty+px+dx;
        dst[i+1]=y+qw*ty+qz*tx-qx*tz+py+dy;
        dst[i+2]=z+qw*tz+qx*ty+pz+dz;
        const nx=srcN[i],ny=srcN[i+1],nz=srcN[i+2];
        const ux=-2*qz*ny,uy=2*(qz*nx-qx*nz),uz=2*qx*ny;
        dstN[i]=nx+qw*ux-qz*uy;
        dstN[i+1]=ny+qw*uy+qz*ux-qx*uz;
        dstN[i+2]=nz+qw*uz+qx*uy;
      }
    }
  }
  let last=-1;
  return (lift:number)=>{
    if(mesh.geometry!==g){
      g.setIndex(mesh.geometry.index);
      mesh.geometry=g;
    }
    if(last===lift)return;
    last=lift;
    const progress=lift*(keys.length-1),step=Math.min(keys.length-2,Math.floor(progress));
    const sample=(k:number)=>THREE.MathUtils.lerp(keys[step][k],keys[step+1][k],progress-step);
    hub.copy(horizontal).multiplyScalar(sample(0)).setY(sample(1));
    offset.copy(trayTravel).multiplyScalar(lift);
    position.clearUpdateRanges();
    normal.clearUpdateRanges();
    pose(tray,offset);
    pose(motor,hub);
    for(let i=0;i<arms.length;i++)pose(arms[i],i<2?hub:i<4?undefined:offset,pins[i],sample(i+2));
    for(const {start,end} of positions)position.addUpdateRange(3*start,3*(end-start));
    for(const {start,end} of normals)normal.addUpdateRange(3*start,3*(end-start));
    position.needsUpdate=normal.needsUpdate=true;
  };
}
