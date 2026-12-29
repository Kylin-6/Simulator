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
  const a=new THREE.Vector3(),b=new THREE.Vector3(),offset=new THREE.Vector3(),hub=new THREE.Vector3();
  const pivot=new THREE.Vector3(),rotation=new THREE.Quaternion();
  function pose(runs:number[],shift?:THREE.Vector3,pin?:number[],angle=0){
    if(pin)rotation.setFromAxisAngle(axis,angle);
    for(let r=0;r<runs.length;r+=2){
      const start=runs[r],end=runs[r+1];
      if(pin){
        const front=p.getZ(start)>0;
        pivot.copy(horizontal).multiplyScalar(pin[0]+(front?.00167:0));
        pivot.y=pin[1]+(front?.00111:0);
      }
      for(let i=start;i<end;i++){
        a.fromBufferAttribute(p,i);
        if(pin){
          a.sub(pivot).applyQuaternion(rotation).add(pivot);
          b.fromBufferAttribute(n,i).applyQuaternion(rotation);
          normal.setXYZ(i,b.x,b.y,b.z);
        }
        if(shift)a.add(shift);
        position.setXYZ(i,a.x,a.y,a.z);
      }
      position.addUpdateRange(3*start,3*(end-start));
      if(pin)normal.addUpdateRange(3*start,3*(end-start));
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
    position.needsUpdate=normal.needsUpdate=true;
  };
}
