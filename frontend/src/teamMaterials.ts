import * as THREE from 'three';
import type {TeamId} from './types';

// Broadcast palette: saturated referee-light colours for LEDs and HUD fills; TEAM_COLORS stays the softer UI tint.
export const LED_COLORS:Record<TeamId,string>={red:'#ff3b30',blue:'#2f8cff'};
export const SHELL:Record<TeamId,string>={red:'#1c1517',blue:'#131922'};
// Smallest geometry radius that still casts a shadow: below this a part only costs a draw in every
// shadow refresh, and the field never shows its shadow anyway.
const SHADOW_CASTER_RADIUS=.22;

// Material.clone() does not copy onBeforeCompile. Only the prepared robot
// templates opt in, so structures, uploaded skins and their lights stay stock.
type RobotFinish=(material:THREE.MeshStandardMaterial,geometry:THREE.BufferGeometry,team?:TeamId)=>void;
export const robotFinishes=new WeakMap<THREE.Object3D,RobotFinish>();

// Real robots, bases and outposts are black machines whose team identity is carried by light strips and armour lights.
export function teamMaterial(source:THREE.Material,team?:TeamId){
  const material=source.clone() as THREE.MeshStandardMaterial;
  if(!team||!material.name.startsWith('Team'))return material;
  if(material.name.startsWith('TeamPrimary')){material.color.set(SHELL[team]);material.metalness=Math.max(material.metalness,.35);material.roughness=Math.min(material.roughness,.55);material.emissive?.set('#000000');}
  else{
    material.color.set(LED_COLORS[team]);material.emissive?.set(LED_COLORS[team]);
    // The light bars are the only team colour on a black machine, so they are driven well past
    // the shell's response: at 30 m a pale tint reads as grey, a saturated bar reads as the team.
    material.emissiveIntensity=Math.max(material.emissiveIntensity||1,3.4);
  }
  return material;
}

// Only dedicated LI01 main lenses carry HP. The original four unprepared
// RM27 templates can also be rendered directly by the asset tools.
const barLevels=new WeakMap<THREE.MeshStandardMaterial,{value:number}>();
function healthBar(asset:THREE.Object3D){
  const bar=asset.getObjectByName('LightBarMain');
  if(!(bar instanceof THREE.Mesh))return;
  const model=asset.getObjectByName('Chassis')?.userData.rm27;
  const li01=bar.userData.li01Lens===true;
  if(!li01){
    if(model!=='omni'&&model!=='A234'&&model!=='balance'&&model!=='dogleg')return;
    if(bar.parent?.name!==((model==='omni'||model==='A234')?'Turret':model==='dogleg'?'Chassis':'ArmorMount_2'))return;
  }
  const m=bar.material;
  if(!(m instanceof THREE.MeshStandardMaterial)||m.name!=='TeamGlow')return;
  const existing=barLevels.get(m);
  if(existing)return {m,level:existing};
  let shared=false;
  asset.traverse(o=>{if(o!==bar&&o instanceof THREE.Mesh&&o.material===m)shared=true;});
  if(shared)return;
  if(!bar.geometry.boundingBox)bar.geometry.computeBoundingBox();
  const bounds=bar.geometry.boundingBox;
  if(!bounds||!(bounds.max.z>bounds.min.z))return;
  // Viewed face-on, +Z is the left end of the +X-facing LI01. Two
  // original meshes used +Y as their normal with +Z pointing right.
  const reversed=!li01&&(model==='omni'||model==='dogleg');
  const left=reversed?bounds.min.z:bounds.max.z,right=reversed?bounds.max.z:bounds.min.z;
  const level=bar.userData.li01Level??{value:1};
  barLevels.set(m,level);
  m.customProgramCacheKey=()=>'rm27-main-light';
  m.onBeforeCompile=shader=>{
    shader.uniforms.barLevel=level;
    shader.uniforms.barExtent={value:new THREE.Vector2(left,right-left)};
    shader.vertexShader='varying float vBarZ;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvBarZ=position.z;');
    // 0% at the left edge, 100% at the right. As HP drops the right
    // edge recedes leftwards. The dark portion remains opaque.
    shader.fragmentShader='varying float vBarZ; uniform float barLevel; uniform vec2 barExtent;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
        float fraction=(vBarZ-barExtent.x)/barExtent.y;
        float edge=max(fwidth(fraction)*.5,.0001);
        float onLevel=barLevel>=1.?1.:(barLevel<=0.?0.:1.-smoothstep(barLevel-edge,barLevel+edge,fraction));
        outgoingLight=mix(vec3(.005),outgoingLight,onLevel);
        #include <opaque_fragment>`);
  };
  return {m,level};
}

// Transparency changes the GPU program for each PBR material. Keep the original
// shader, depth and alpha modes throughout a kill/revive cycle, and restore the
// exact colours of the current skin (including shared materials) on revival.
export function chassisLighting(asset:THREE.Object3D){
  const materials=new Set<THREE.MeshStandardMaterial>(),lenses=new Set<THREE.MeshStandardMaterial>();
  asset.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    for(const m of Array.isArray(o.material)?o.material:[o.material])
      if(m instanceof THREE.MeshStandardMaterial){
        materials.add(m);
        if(o.userData.li01Lens===true)lenses.add(m);
      }
  });
  const parts=Array.from(materials,m=>({m,color:m.color.clone(),emissive:m.emissive.clone(),intensity:m.emissiveIntensity}));
  const bar=healthBar(asset);
  const lamps=parts.filter(p=>p.m!==bar?.m&&p.m.name.startsWith('TeamGlow'));
  let disabled=false;
  function power(alive:boolean,hp=1,maxHp=1){
    if(bar)bar.level.value=alive&&maxHp>0?THREE.MathUtils.clamp(hp/maxHp,0,1):0;
    if(disabled===!alive)return;
    disabled=!alive;
    for(const {m,color,emissive,intensity} of parts){
      m.color.copy(color);
      m.emissive.copy(emissive);
      if(disabled){
        // LI01 lenses have dedicated materials. Extinguish the team-coloured
        // base as well as emission on both auxiliary lenses.
        if(lenses.has(m))m.color.setScalar(.005);
        else m.color.multiplyScalar(.32);
      }
      m.emissiveIntensity=disabled?0:intensity;
    }
  }
  return {lamps,power};
}

export function cloneForTeam(scene:THREE.Object3D,team?:TeamId){
  const clone=scene.clone(true);
  // The dogleg camera bridge now travels in the pitch batch. Preserve the
  // two original sub-threshold casters' policy after merging their bounds.
  const compactHead=clone.getObjectByName('Chassis')?.userData.rm27==='dogleg'
    ?clone.getObjectByName('GunPitch_CAD'):null;
  // One tinted clone per source material, shared by every mesh that used it: a team swap used to
  // hand each mesh its own material, which multiplied state changes, defeated batching and made the
  // renderer sort the whole field one draw at a time.
  const tinted=new Map<string,THREE.Material>(),finish=robotFinishes.get(scene);
  const tint=(m:THREE.Material,geometry:THREE.BufferGeometry)=>{
    const hit=tinted.get(m.uuid);if(hit)return hit;
    const made=teamMaterial(m,team);
    if(finish&&made instanceof THREE.MeshStandardMaterial)finish(made,geometry,team);
    tinted.set(m.uuid,made);
    return made;
  };
  clone.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    // Only parts big enough to read on the floor throw a shadow: forcing every bolt and light bar to
    // cast one doubled the shadow pass for shadows nobody can see from a broadcast camera.
    if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();
    const radius=o.geometry.boundingSphere?.radius??0;
    o.castShadow=o.parent!==compactHead&&(radius===0||radius>=SHADOW_CASTER_RADIUS);
    o.receiveShadow=true;
    const list=Array.isArray(o.material)?o.material as THREE.Material[]:[o.material as THREE.Material];
    const shared=list.map(m=>tint(m,o.geometry));
    o.material=Array.isArray(o.material)?shared:shared[0];
  });
  // Fiber leaves a <primitive> to its owner. Release only the materials this
  // clone created. The geometry and maps still belong to the GLTF template.
  if(finish)clone.addEventListener('removed',()=>tinted.forEach(m=>m.dispose()));
  return clone;
}
