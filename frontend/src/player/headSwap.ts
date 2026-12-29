import * as THREE from 'three';
import {bindBalanceDrive} from '../balancePitch';
import {installFeedLight} from '../feedLight';
import {bindLauncherRollers} from '../robotRig';

// Both assemblies share the GunPitch datum. Leave the upright, coupler,
// feed and all chassis parts on the original robot during the exchange.
export function bindHeadSwap(robot:THREE.Object3D,alternate:THREE.Object3D,three:boolean){
  const a=robot.getObjectByName('GunPitch')!,b=alternate.getObjectByName('GunPitch')!;
  const pivot=a.position.clone(),drive=bindBalanceDrive(alternate),roll=bindLauncherRollers(alternate);
  const lights=[a.getObjectByName('FeedFluorescence'),installFeedLight(alternate)];
  const ends=[a,b];
  const turret=a.parent!;
  const bodies=new Set<THREE.Material>();
  robot.traverse(o=>{
    if(o instanceof THREE.Mesh&&!a.getObjectById(o.id))for(const m of [o.material].flat())bodies.add(m);
  });
  const surfaces=ends.map(head=>{
    // Never fade a chassis or a lamp sharing the same source material.
    const refs=new Map<THREE.Material,THREE.Material>();
    function own(m:THREE.Material){
      const prev=refs.get(m);
      if(prev)return prev;
      const out=bodies.has(m)?m.clone():m;
      if(out!==m){out.onBeforeCompile=m.onBeforeCompile;out.customProgramCacheKey=m.customProgramCacheKey;}
      refs.set(m,out);
      return out;
    }
    head.traverse(o=>{
      if(!(o instanceof THREE.Mesh)||lights.includes(o))return;
      o.material=Array.isArray(o.material)?o.material.map(own):own(o.material);
    });
    return Array.from(refs.values(),m=>({m,opacity:m.opacity,transparent:m.transparent}));
  });
  const smooth=THREE.MathUtils.smoothstep;
  let progress=Number(three);
  function pose(index:number,t:number){
    const head=ends[index];
    const lift=smooth(t,0,.31),slide=smooth(t,.24,.83);
    const opacity=1-smooth(t,.54,.81);
    head.visible=opacity>0;
    // Detached geometry cannot be picked or change the self-righting bounds.
    if(head.visible&&!head.parent)turret.add(head);
    if(!head.visible&&head.parent)head.removeFromParent();
    head.position.copy(pivot);
    head.position.y+=.122*lift;
    head.position.z+=(index?1:-1)*.345*slide;
    if(lights[index])lights[index]!.visible=t===0;
    for(const {m,transparent,opacity:base} of surfaces[index]){
      m.opacity=base*opacity;
      const alpha=transparent||opacity<1;
      if(m.transparent!==alpha){m.transparent=alpha;m.needsUpdate=true;}
    }
  }
  function update(three:boolean,dt:number,reduced:boolean,spin:number){
    const target=Number(three);
    const step=Math.min(dt,.08)/1.35;
    progress=reduced?target:progress+THREE.MathUtils.clamp(target-progress,-step,step);
    pose(0,progress);pose(1,1-progress);
    b.quaternion.copy(a.quaternion);
    drive(a.rotation.z);roll(spin);
    return progress!==target;
  }
  return {
    get progress(){return progress;},
    mount(out:THREE.Vector3){return turret.localToWorld(out.copy(pivot));},
    gun:b.getObjectByName('GunPitch_CAD')??b,
    muzzle:b.getObjectByName('Bore')??b.getObjectByName('MuzzleSpeedModule'),
    attach:()=>{b.removeFromParent();pose(0,progress);pose(1,1-progress);},
    detach:()=>{b.removeFromParent();pose(0,0);},
    update,
  };
}
