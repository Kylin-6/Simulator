import * as THREE from 'three';
import {robotFinishes} from './teamMaterials';
import type {TeamId} from './types';

// Material grain follows the exported parts. Do not project fake vents,
// bolt heads, seams or cable routes across unrelated robot assemblies.
const enum Surface { Plain, Carbon, Alloy, Rubber, Plate, Laminate, Twill }
type Finish=readonly [color:string,roughness:number,metalness:number,surface:Surface];
const stock:Record<string,Finish>={
  CarbonPlate:['#222328',.61,.04,Surface.Carbon],
  RobotMatteGraphite:['#202023',.73,.02,Surface.Laminate],
  RobotMatteAluminum:['#35353b',.55,.36,Surface.Alloy],
  MachinedAlloy:['#9a9a97',.44,.69,Surface.Alloy],
  MotorHousing:['#2b2b2e',.48,.38,Surface.Alloy],
  MotorCapSilver:['#b6b6b1',.4,.71,Surface.Alloy],
  PolyurethaneRoller:['#373535',.84,.015,Surface.Rubber],
  TireRubber:['#262526',.9,.01,Surface.Rubber],
  RefereeModuleGray:['#383738',.66,.08,Surface.Plain],
  SpringSteelOrange:['#41444a',.53,.44,Surface.Alloy],
};
const dualSurfaces:Record<string,Finish>={
  Carbon:['#212329',.61,.04,Surface.Carbon],
  Anodized:['#171920',.52,.31,Surface.Alloy],
  Gunmetal:['#3c404a',.51,.46,Surface.Alloy],
  Steel:['#878f99',.41,.71,Surface.Alloy],
  Rubber:['#17191e',.84,.02,Surface.Rubber],
  Windings:['#bc7346',.41,.52,Surface.Alloy],
  Optics:['#165579',.16,.33,Surface.Plain],
};
const sticker:Finish=['#19191a',.76,.035,Surface.Plate];
const surround:Finish=['#131315',.64,.09,Surface.Plain];
const numeral:Finish=['#faf9f2',.77,.01,Surface.Plain];
const silver:Finish=['#a2a199',.43,.67,Surface.Alloy];
const ivory:Finish=['#e3d6af',.69,.03,Surface.Rubber];
function surfaceFor(mesh:THREE.Mesh,material:string):Finish|undefined {
  const group=mesh.parent!;
  // Static cards show the exported identifier. The live rig replaces it
  // with the actual roster number when a model is assigned to a slot.
  if(group.name.startsWith('ArmorNumber'))return numeral;
  if(group.children.some(o=>o.name.startsWith('ArmorNumber'))){
    if(material==='CeramicPanels'||material==='RefereeModuleGray')return sticker;
    if(material==='RobotMatteGraphite')return surround;
    if(material==='RobotMatteAluminum')return silver;
  }
  if(mesh.name==='GunPitch_RobotMatteAluminum')return stock.RobotMatteAluminum;
  if(mesh.name==='GunPitch_PolyurethaneRoller')return ivory;
  if(mesh.name==='GunPitch_MachinedAlloy')return ['#424144',.5,.46,Surface.Alloy];
  return stock[material];
}

// Keep a part-local coordinate in tenths of a millimetre across both batching
// passes. UV islands in the exported primitives have no shared physical scale.
// Eight bytes per vertex, once per template. No per-frame uploads or samplers.
function encodePart(mesh:THREE.Mesh,kind:Surface){
  const geometry=!Array.isArray(mesh.material)&&mesh.material.name==='RobotHardware'?mesh.geometry:mesh.geometry.clone();
  const pos=geometry.getAttribute('position');
  const data=new Int16Array(pos.count*4),v=new THREE.Vector3();
  mesh.updateMatrix();
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i);
    v.applyMatrix4(mesh.matrix);
    data[i*4]=Math.round(v.x*10000);
    data[i*4+1]=Math.round(v.y*10000);
    data[i*4+2]=Math.round(v.z*10000);
    data[i*4+3]=kind;
  }
  geometry.setAttribute('aFinish',new THREE.BufferAttribute(data,4));
  mesh.geometry=geometry;
}

const templates=new WeakMap<THREE.Object3D,THREE.Object3D>();
// HeavyConcept shares the RM27 surface shader. The coupler status stays
// independent and the four small plates retain their fixed white numeral.
export function finishHeavyLights(scene:THREE.Object3D){
  return finishCadRobot(scene);
}
export function finishRobot(source:THREE.Object3D,url:string,batch:(scene:THREE.Object3D)=>THREE.Object3D){
  const cached=templates.get(source);if(cached)return cached;
  if(url==='/assets/robot-heavy-concept.glb')return finishHeavyLights(batch(source));
  // Only the construction-manual palette. In particular the independently
  // authored heavy concept and the legacy low-poly robots keep their materials.
  const dual=url==='/assets/robot-heavy-dual.glb';
  let construction=dual;
  source.traverse(o=>{if(o instanceof THREE.Mesh&&o.material.name==='RobotMatteGraphite')construction=true;});
  if(!construction)return batch(source);
  const scene=source.clone(true);
  if(dual)scene.userData.whiteArmorDigits=true;
  const materials=new Map<THREE.Material,Map<Finish,THREE.MeshStandardMaterial>>();
  const optics=new Map<THREE.MeshStandardMaterial,THREE.MeshStandardMaterial>();
  scene.traverse(o=>{
    if(!(o instanceof THREE.Mesh)||!(o.material instanceof THREE.MeshStandardMaterial))return;
    let m=o.material;
    if(dual&&m.vertexColors&&o.geometry.getAttribute('color')?.itemSize===4)return;
    if(url==='/assets/robot-2771-spec2027.glb'&&o.name==='Chassis_TeamGlow'&&m.name==='TeamGlow'){
      m=m.clone();
      m.name='RobotMatteGraphite';
      m.emissive.set(0);
    }
    if(m.name==='CameraLens'){
      let lens=optics.get(m);
      if(!lens){
        lens=m.clone();
        lens.color.set('#26434e');lens.emissive.set('#13313b');lens.emissiveIntensity=.35;
        lens.roughness=.13;lens.metalness=.48;
        optics.set(m,lens);
      }
      o.material=lens;
      return;
    }
    const finish=(dual?dualSurfaces[m.name]:undefined)??surfaceFor(o,m.name);
    if(finish===sticker)scene.userData.whiteArmorDigits=true;
    if(finish){
      let variants=materials.get(m);
      if(!variants){variants=new Map();materials.set(m,variants);}
      let part=variants.get(finish);
      if(!part){
        part=m.clone();part.color.set(finish[0]);part.roughness=finish[1];part.metalness=finish[2];
        variants.set(finish,part);
      }
      o.material=part;
    }
    if(finish||(!m.name.startsWith('Team')&&m.emissive.getHex()===0))encodePart(o,finish?.[3]??Surface.Plain);
  });
  const template=batch(scene);
  if(dual){
    for(let i=0;i<4;i++){
      const plate=template.getObjectByName('DualPlate_'+i)!;
      for(const o of plate.children)if(o instanceof THREE.Mesh&&o.material.name==='TeamGlow')o.name='SideArmorLamps';
    }
    for(const key of ['ChestModule','LeftUnit','RightUnit'])template.getObjectByName(key)!.visible=false;
  }
  robotFinishes.set(template,dual?(m,g,team)=>{
    if(g.getAttribute('color')?.itemSize===4)applyCadFinish(m,g,team);
    else applyFinish(m,g,team);
  }:applyFinish);
  templates.set(source,template);
  return template;
}

function applyFinish(m:THREE.MeshStandardMaterial,g:THREE.BufferGeometry,team?:TeamId){
  if(team&&m.name==='TeamGlow'){
    // Keep saturated referee reds out of the ACES orange shoulder. The
    // cockpit still drives hit flash, breathing, power loss and revival.
    m.toneMapped=false;
    m.color.set(team==='red'?'#920908':'#023895');
    m.emissive.set(team==='red'?'#ff2015':'#005aff');
    m.emissiveIntensity=1.45;
  }
  if(!g.hasAttribute('aFinish'))return;
  if(m.name==='TeamPrimaryShell')m.color.set('#8d8883');
  const batch=g.hasAttribute('aSurface');
  m.customProgramCacheKey=()=>batch?'robot-finish-batch':'robot-finish';
  m.onBeforeCompile=shader=>{
    const varying='varying vec4 vFinish;\n'+(batch?'varying vec2 vSurface;\n':'');
    shader.vertexShader=varying+'attribute vec4 aFinish;\n'+(batch?'attribute vec2 aSurface;\n':'')+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFinish = vec4(aFinish.xyz * 0.1, aFinish.w);\n'+(batch?'vSurface = aSurface;':''));
    shader.fragmentShader=varying+finishShader(shader.fragmentShader,
      batch?'roughnessFactor=vSurface.x; metalnessFactor=vSurface.y;\n':'');
  };
}

// Soften the broad reflection of a resin or dyed finish while retaining the
// grazing highlight. This runs before both direct lights and environment lighting.
function finishShader(fragment:string,surface:string){
  return fragment.replace('#include <metalnessmap_fragment>',
    '#include <metalnessmap_fragment>\n'+surface+detail)
    .replace('#include <lights_physical_fragment>',`
      #include <lights_physical_fragment>
      material.specularColor*=finishReflectance;
    `);
}
// All distances in millimetres. Fade subpixel tooling out at broadcast range.
// vFinish is constant in the moving part's frame, including a spinning wheel.
const detail=/* glsl */`
float finishReflectance=1.;
{
  vec3 p=vFinish.xyz;
  int kind=int(vFinish.w+0.5);
  float px=max(0.01,length(fwidth(p))*0.55);
  float nearDetail=1.0-smoothstep(0.8,3.5,px);
  vec2 q=vec2(p.x+p.z,p.y+p.z);
  vec3 hashP=fract(floor(p*1.7)*vec3(.1031,.1030,.0973));
  hashP+=dot(hashP,hashP.yzx+33.33);
  float grain=(fract((hashP.x+hashP.y)*hashP.z)-.5)*nearDetail;
  float shade=1.0+.085*grain;
  float polish=.06*grain;
  if(kind==${Surface.Twill}){
    // Two-over-two diagonal weave on the computer lid, in its local XZ plane.
    vec2 weave=p.xz/2.25;
    float over=step(2.,mod(floor(weave.x)-floor(weave.y),4.));
    float strand=mix(fract(weave.x),fract(weave.y),over);
    float fibre=(.32*(over-.5)-.14*cos(6.283185*strand))*(1.-smoothstep(.65,2.6,px));
    shade+=fibre;
    polish-=fibre*.34;
    finishReflectance=.55;
  }else if(kind==${Surface.Carbon}){
    finishReflectance=.48;
    vec2 t=vec2(q.x+q.y,q.x-q.y)*.24;
    float twill=sin(3.14159*t.x)*sin(3.14159*t.y)*(1.-smoothstep(.48,1.9,px));
    shade+=.13*twill;
    polish+=.036*twill;
  }else if(kind==${Surface.Laminate}){
    finishReflectance=.42;
    shade+=.065*grain;
  }else if(kind==${Surface.Alloy}){
    finishReflectance=mix(.56,.84,smoothstep(.32,.74,metalnessFactor));
    float tool=sin((q.y+.025*q.x)*4.4+grain*.55)*(1.-smoothstep(.35,1.1,px));
    shade+=.055*tool;
    polish+=.055*tool;
  }else if(kind==${Surface.Rubber}||kind==${Surface.Plate}){
    shade+=.13*grain;
  }
  if(kind!=${Surface.Plain}){
    diffuseColor.rgb*=shade;
    roughnessFactor=clamp(roughnessFactor+polish,.09,.98);
  }
}
`;

// The CAD files are already combined by moving joint, sharing a single
// vertex-coloured material. Register the template without cloning, regrouping,
// mutating buffers or passing it through the photo-model geometry builder.
export function finishCadRobot(scene:THREE.Object3D){
  robotFinishes.set(scene,applyCadFinish);
  return scene;
}

// The folding chassis and A234 retain separate named materials on some links.
// Preserve their original hue and the different grades of silver hardware.
const namedCad=new Map<string,readonly [Surface,number,number,number]>([
  // surface, linear albedo scale, minimum roughness, metalness
  ['NjustTwill',[Surface.Twill,1,.48,.08]],
  ['Carbon',[Surface.Carbon,.72,.61,.04]],
  ['Tyre',[Surface.Rubber,1,.86,.015]],
  ['Rubber',[Surface.Rubber,1,.86,.015]],
  ['OmniRoller',[Surface.Rubber,1,.72,.025]],
  ['TdtRoller',[Surface.Rubber,1,.8,.025]],
  ['TdtAnodized',[Surface.Alloy,.8,.5,.36]],
  ['TdtSatin',[Surface.Alloy,.82,.42,.69]],
  ['Casing',[Surface.Laminate,.86,.7,.02]],
  ['Black',[Surface.Laminate,.73,.64,.04]],
  ['Anodized',[Surface.Alloy,.74,.5,.3]],
  ['Purple',[Surface.Alloy,.65,.5,.36]],
  ['Gunmetal',[Surface.Alloy,.67,.49,.46]],
  ['Steel',[Surface.Alloy,.79,.4,.69]],
  ['Alloy',[Surface.Alloy,.69,.43,.7]],
  ['MachinedAlloy',[Surface.Alloy,.69,.43,.7]],
  ['Copper',[Surface.Alloy,.74,.44,.63]],
]);
const partVarying='varying vec4 vFinish;\n';

function applyCadFinish(m:THREE.MeshStandardMaterial,g:THREE.BufferGeometry,team?:TeamId){
  if(m.name==='TeamGlow'){
    applyFinish(m,g,team);
    if(team){
      m.emissive.set(team==='red'?'#ff6442':'#407bff');
      m.emissiveIntensity=1.85;
    }
    return;
  }
  const colors=g.getAttribute('color');
  const packed=colors?.itemSize===4&&colors.normalized&&colors.array.BYTES_PER_ELEMENT===2;
  const named=namedCad.get(m.name);
  if(!packed&&named){
    const [kind,scale,roughness,metalness]=named;
    m.color.multiplyScalar(scale);
    m.roughness=Math.max(m.roughness,roughness);
    m.metalness=metalness;
    m.customProgramCacheKey=()=>'rm27-part-'+kind;
    m.onBeforeCompile=shader=>{
      shader.vertexShader=partVarying+shader.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>\nvFinish=vec4(position*1000.,${kind}.);`);
      shader.fragmentShader=partVarying+finishShader(shader.fragmentShader,'');
    };
    return;
  }
  if(m.name==='MachinedAlloy'){
    m.roughness=.39;
    if(!packed)return;
  }else if(m.name!=='RobotMatteGraphite')return;
  if(!m.vertexColors||(!packed&&(colors?.itemSize!==3||colors.normalized)))return;
  m.customProgramCacheKey=()=>'rm27-cad-finish';
  m.onBeforeCompile=shader=>{
    const varying=partVarying+'varying vec2 vCadSurface;\n';
    shader.vertexShader=varying+shader.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\nvFinish=vec4(position*1000.,0.);\n'+(packed?bakedSurface:cadSurface));
    shader.fragmentShader=varying+finishShader(shader.fragmentShader,
      'roughnessFactor=vCadSurface.x; metalnessFactor=vCadSurface.y;\n');
  };
}

// ground_finish.mjs packs two UNORM8 values into alpha. Match the original
// pairs before interpolation so the baked cavity shade in RGB stays intact.
function packedCode(r:number,m:number){
  return (Math.round(r*255)*256+Math.round(m*255)).toFixed(1);
}
const bakedSurface=/* glsl */`
{
  float code=floor(color.a*65535.+.5);
  vCadSurface=vec2(floor(code/256.),mod(code,256.))/255.;
  vColor.a=1.;
  if(code==${packedCode(.86,.015)}||code==${packedCode(.66,.025)}){
    vFinish.w=${Surface.Rubber}.;
  }else if(code==${packedCode(.40,.31)}){
    vFinish.w=${Surface.Carbon}.;
    vColor.rgb*=.65;
    vCadSurface=vec2(.59,.045);
  }else if(code==${packedCode(.59,.10)}){
    vFinish.w=${Surface.Laminate}.;
    vColor.rgb*=.81;
    vCadSurface=vec2(.71,.025);
  }else if(code==${packedCode(.36,.52)}||code==${packedCode(.32,.54)}){
    // Black and dyed rails share a satin finish.
    vFinish.w=${Surface.Alloy}.;
    vColor.rgb*=.57;
    vCadSurface=vec2(.49,.36);
  }else if(code==${packedCode(.32,.74)}||code==${packedCode(.34,.69)}||
           code==${packedCode(.32,.66)}||code==${packedCode(.36,.64)}){
    vFinish.w=${Surface.Alloy}.;
    vColor.rgb*=.74;
    vCadSurface.x+=.095;
  }
}
`;

// The earlier parametric exports use linear THREE.Color triples.
// Compare the exact palette entries as integers in the vertex stage. This
// separates the rubber from the armour even though they share a draw call.
// Keep the exported material defaults for all unlisted parts.
function paint(hex:number){
  const key=new THREE.Color(hex).toArray().map(x=>Math.round(Math.fround(x)*65535));
  return 'all(equal(pigment,ivec3('+key.join(',')+')))';
}
const cadSurface=/* glsl */`
{
  ivec3 pigment=ivec3(floor(color.rgb*65535.0+.5));
  vCadSurface=vec2(.56,.26);
  if(${paint(0x11151d)} || ${paint(0x0c0f16)}) {
    // Front panel and the dark moulded surround. No surface overlays.
    vCadSurface=vec2(.77,.035);
    vColor.rgb=vec3(vColor.g);
  } else if(${paint(0x11151b)}) {
    vFinish.w=${Surface.Rubber}.;
    vCadSurface=vec2(.89,.015);
    vColor.rgb=mix(vColor.rgb,vec3(vColor.g),.72);
  } else if(${paint(0x20232d)} || ${paint(0x404653)}) {
    vFinish.w=${Surface.Carbon}.;
    vCadSurface=vec2(.62,.045);
    vColor.rgb=mix(vColor.rgb,vec3(vColor.g),.68)*.61;
  } else if(${paint(0x947acb)} || ${paint(0x5f508b)}) {
    vFinish.w=${Surface.Alloy}.;
    vColor.rgb*=.64;
    vCadSurface=vec2(.51,.35);
  } else if(${paint(0xd3cdbb)} || ${paint(0x595654)} || ${paint(0x545653)} || ${paint(0xe0d7bf)}) {
    vFinish.w=${Surface.Rubber}.;
    vCadSurface=vec2(.79,.025);
  } else if(${paint(0x737981)} || ${paint(0xbbbdbc)} || ${paint(0x83909d)} || ${paint(0xbecbd5)}) {
    vFinish.w=${Surface.Alloy}.;
    vCadSurface=vec2(.43,.69);
  } else if(${paint(0x242629)} || ${paint(0x393b40)} || ${paint(0x515763)} || ${paint(0x3879c7)}) {
    vFinish.w=${Surface.Alloy}.;
    vCadSurface=vec2(.5,.36);
  } else if(${paint(0x204564)}) {
    vCadSurface=vec2(.2,.045);
  }
}
`;
