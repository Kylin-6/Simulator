import {options} from './player/options';
import {useLayoutEffect,useMemo,useRef,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {RenderFeed,Season} from './types';
import {liveAlpha,robotWorld} from './world';
import {terrainHeight} from './terrain';
import {fieldOcclusion,type FieldRelief} from './fieldOcclusion';
import type {FieldSurface} from './fieldSurfaces';
import {stripBatch} from './lightStrips';
import type {robotStrips} from './robotStrips';
import {reader,readerPower} from './robotSignals';
import {floorBanks,hallCues,hallUniforms,setHallCues,type HallCues} from './hallCues';
import type {IntroSegment} from './intro';

// The capture is only used by standard materials. Nothing is added above the
// play area where it would obstruct the broadcast and top-down cameras.
function hallReflections(gl:THREE.WebGLRenderer){
  const studio=new THREE.Scene(),panel=new THREE.PlaneGeometry();
  studio.background=new THREE.Color('#232735');
  // Spread the same flux over larger panels for a broader highlight on metal.
  const overhead=new THREE.MeshBasicMaterial({color:new THREE.Color(13,12.8,12.5),toneMapped:false});
  const side=new THREE.MeshBasicMaterial({color:new THREE.Color(4,4.5,6),toneMapped:false});
  const end=new THREE.MeshBasicMaterial({color:new THREE.Color(2.6,2.59,2.52),toneMapped:false});
  const generator=new THREE.PMREMGenerator(gl);
  try{
    for(const sign of [-1,1]){
      for(const x of [-8,0,8]){
        const light=new THREE.Mesh(panel,overhead);
        light.scale.set(3.6,1.22,1);
        light.position.set(x,9,sign*4);
        light.lookAt(0,0,0);
        studio.add(light);
      }
      const strip=new THREE.Mesh(panel,side);
      strip.scale.set(22,.84,1);
      strip.position.set(0,2,sign*10);
      strip.lookAt(0,0,0);
      studio.add(strip);
      // A vertical return in the end stands gives machined edges a highlight
      // as the chassis turns away from the long side strips.
      const returnLight=new THREE.Mesh(panel,end);
      returnLight.position.set(14*sign,3,-3*sign);
      returnLight.scale.set(5.6,3,1);
      returnLight.lookAt(0,0,0);
      studio.add(returnLight);
    }
    return generator.fromScene(studio,0,.1,40,{size:128});
  }finally{
    generator.dispose();panel.dispose();overhead.dispose();side.dispose();end.dispose();
  }
}

function livePlate(plate:THREE.Mesh){
  const m=plate.material;
  if(!(m instanceof THREE.MeshStandardMaterial)||!m.visible||!m.emissiveIntensity)return;
  for(let node:THREE.Object3D|null=plate;node;node=node.parent)if(!node.visible)return;
  return m;
}

// Apply to the actual receiving surfaces. The shadow map and contact occlusion
// attenuate hall light only. Armour irradiance is added afterwards in linear
// space, including on painted lines, kerbs and the sides of steps.
export function fieldLighting(capacity:number,simple=options.effects==='low'){
  const cues=hallCues();
  const span=Math.max(1,capacity),centres=Array.from({length:span},()=>new THREE.Vector4());
  const active={value:0},point=new THREE.Vector3(),centre=new THREE.Vector3();
  const strips=new Map<string,ReturnType<typeof robotStrips>>();
  const windows=new Map<string,ReturnType<typeof import('./teamMaterials').chassisLighting>>();
  const plates=new Map<string,THREE.Mesh[]>();
  const axles=new Map<string,THREE.Object3D[]>();
  const tyres=Array.from({length:span*2},()=>new THREE.Vector4());
  const sources=Array.from({length:span*4},()=>new THREE.Vector4());
  const offsets=Array.from({length:span},()=>new THREE.Vector2());
  const readers=Array.from({length:span},()=>new THREE.Vector4());
  const power=new Float32Array(span);
  // One bit per square metre. The shader tests a 1.1 m radius, so include
  // every tile touched by its bounding square, with a margin for float rounding.
  // Clamp both sides to the same edge cells for surfaces outside the grid.
  const rows=new Int32Array(16);
  const column=(x:number)=>Math.max(0,Math.min(31,Math.floor(x+16)));
  const row=(z:number)=>Math.max(0,Math.min(15,Math.floor(z+8)));
  function update(feed:RenderFeed){
    rows.fill(0);
    active.value=0;
    const f=feed.frame;
    if(!f)return;
    const alpha=liveAlpha(feed),a=f.court;
    for(const r of f.robots){
      if(r.role==='aerial'||r.grounded===false||active.value===span)continue;
      robotWorld(feed,r,alpha,point);
      const h=terrainHeight(a,point.x+a.width/2,point.z+a.height/2);
      if(Math.abs(h-point.y)>.16)continue;
      const mask=(-1<<column(point.x-1.11))&(-1>>>(31-column(point.x+1.11)));
      const last=row(point.z+1.11);
      for(let z=row(point.z-1.11);z<=last;z++)rows[z]|=mask;
      const lens=windows.get(r.id)?.reader;
      const readerLight=lens&&livePlate(lens)?readerPower(r,f.time):0;
      if(simple){
        // One footprint per grounded chassis. Keep the actual FI02 pulse
        // and lit plate states, without uploading a matrix for each lamp.
        const i=active.value++;
        const lit=r.alive&&plates.get(r.id)?.some(livePlate);
        power[i]=.62*readerLight+(lit?.38:0);
        centres[i].set(point.x,h,point.z,r.radius*(r.team==='red'?1:-1));
        continue;
      }
      const wheels=axles.get(r.id);
      for(let pair=0;pair<2;pair++){
        const t=tyres[2*active.value+pair].set(99,99,99,99);
        if(!wheels)continue;
        for(let k=0;k<2;k++){
          const wheel=wheels[2*pair+k];
          if(!wheel)continue;
          centre.setFromMatrixPosition(wheel.matrixWorld);
          t.setComponent(2*k,centre.x-point.x);
          t.setComponent(2*k+1,centre.z-point.z);
        }
      }
      const fi=readers[active.value];
      fi.set(1,0,0,0);
      if(lens&&readerLight){
        const matrix=lens.matrixWorld;
        centre.setFromMatrixPosition(matrix);
        const e=matrix.elements;
        offsets[active.value].set(centre.x-point.x,centre.z-point.z);
        fi.set(e[0],e[2],centre.y-h,readerLight);
      }
      // The side plates contribute a smaller, higher pool than FI02.
      const mounts=plates.get(r.id);
      for(let k=0;k<4;k++){
        const lamp=sources[4*active.value+k],plate=mounts?.[k];
        lamp.set(0,0,0,0);
        if(!r.alive||!plate)continue;
        const m=livePlate(plate);
        if(!m)continue;
        centre.setFromMatrixPosition(plate.matrixWorld);
        lamp.set(centre.x-point.x,centre.y-h,centre.z-point.z,Math.min(1.35,m.emissiveIntensity*.56));
      }
      // Signed radius encodes the team. Zero keeps contact for unpowered robots.
      centres[active.value++].set(point.x,h,point.z,r.alive?r.radius*(r.team==='red'?1:-1):0);
    }
  }
  function bind(m:THREE.MeshStandardMaterial,finish:{relief:FieldRelief;grain:THREE.Texture;stepFloor?:boolean},kind:FieldSurface){
    const measured=kind==='rubber'&&finish.stepFloor;
    m.customProgramCacheKey=()=>'field-light-'+span+'-'+kind+(simple?'-contact':'')+(measured?'-step-print':'');
    m.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,cues);
      shader.uniforms.uGrain={value:finish.grain};
      shader.uniforms.uRelief={value:finish.relief.map};
      shader.uniforms.uReliefScale={value:finish.relief.scale};
      shader.fragmentShader=hallUniforms+(simple?fastRelief:fieldOcclusion)+'uniform sampler2D uGrain;\n'+shader.fragmentShader
        .replace('#include <map_fragment>','#include <map_fragment>\n'+(kind==='rubber'?rubber(measured):kind==='aggregate'?kerb:''))
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+
          (kind==='powder'?powder:'const float sand=0.;\n'));
      shader.uniforms.uGroundTiles={value:rows};
      shader.uniforms.uGroundCount=active;
      shader.uniforms.uGroundCentre={value:centres};
      const varying='varying vec3 vFieldPoint;\n';
      shader.vertexShader=varying+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nvFieldPoint=(modelMatrix*vec4(transformed,1.0)).xyz;');
      const common=varying+'uniform int uGroundTiles[16];\nuniform int uGroundCount;\nuniform vec4 uGroundCentre['+span+'];\n';
      if(simple){
        // The matte playing surface needs no specular BRDF. Keep the atlas,
        // paint and grain, and use the same two world-space lights as the rigs.
        shader.uniforms.uGroundPower={value:power};
        shader.fragmentShader=common+'uniform float uGroundPower['+span+'];\n'+shader.fragmentShader
          .replace('#include <lights_physical_fragment>',matteFloor)
          .replace('#include <lights_fragment_begin>','')
          .replace('#include <lights_fragment_maps>','')
          .replace('#include <lights_fragment_end>','')
          .replace('#include <aomap_fragment>','')
          .replace('#include <opaque_fragment>',floorBanks+contact+'\n#include <opaque_fragment>');
        return;
      }
      // The upper decks screen reflected light from the stands. Leave the
      // shadow-mapped key, paint and the local lamps at their own intensities.
      shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
        ${kind==='powder'?'':'#include <aomap_fragment>'}
        reflectedLight.indirectDiffuse*=.58;
        ${kind==='rubber'?`
          reflectedLight.directSpecular*=.28;
          reflectedLight.indirectSpecular*=.24;
        `:''}
      `);
      shader.uniforms.uWheelPair={value:tyres};
      shader.uniforms.uReaderOffset={value:offsets};
      shader.uniforms.uReader={value:readers};
      shader.uniforms.uPlate={value:sources};
      shader.fragmentShader='uniform vec2 uReaderOffset['+span+'];\nuniform vec4 uReader['+span+'];\n'+shader.fragmentShader;
      shader.fragmentShader=common+'uniform vec4 uPlate['+(4*span)+'];\nuniform vec4 uWheelPair['+(2*span)+'];\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',floorBanks+bounce+'\n#include <opaque_fragment>');
    };
  }
  return {update,bind,axles,plates,windows,strips,capacity:span,cues};
}

const fastRelief=/* glsl */`
uniform sampler2D uRelief;
uniform vec3 uReliefScale;
`;
const matteFloor=/* glsl */`
{
  vec3 n=inverseTransformDirection(normal,viewMatrix);
  float key=max(0.,dot(n,normalize(vec3(4.5,23.,-12.))));
  float fill=max(0.,dot(n,normalize(vec3(-3.,5.,9.))));
  vec2 uv=vFieldPoint.xz*uReliefScale.xz+.5;
  float rise=textureLod(uRelief,uv+n.xz*mix(.095,.20,sand)*uReliefScale.xz,3.).r*uReliefScale.y-vFieldPoint.y;
  float shade=1.-mix(.52,.28,sand)*smoothstep(.012,mix(.10,.18,sand),rise);
  // Reuse the same height for the short contact band on the wall.
  float joint=(1.-smoothstep(.25,.78,abs(n.y)))*(1.-smoothstep(0.,.115,abs(rise)));
  shade*=1.-.34*sand*joint;
  #ifdef USE_AOMAP
    shade=mix(shade,1.,sand);
  #endif
  vec2 edge=smoothstep(vec2(.29,.31),vec2(.51,.52),abs(uv-.5));
  shade*=(1.-.19*edge.x)*(1.-.24*edge.y);
  reflectedLight.directDiffuse=diffuseColor.rgb*shade*(
    vec3(.22,.23,.26)+key*vec3(1.13,1.07,1.03)+fill*vec3(.21,.24,.29));
  // Replace the two bank fills omitted on low effects. Leave vertical
  // returns and the local lamp contributions below at their own levels.
  reflectedLight.directDiffuse*=1.+.38*uDriverView*max(0.,n.y);
}
`;
const contact=/* glsl */`
{
  ivec2 tile=ivec2(clamp(floor(vFieldPoint.xz+vec2(16.,8.)),vec2(0.),vec2(31.,15.)));
  if((uGroundTiles[tile.y] & (1 << tile.x))!=0){
    float shadow=0.;
    vec3 spill=vec3(0.);
    for(int i=0;i<uGroundCount;i++){
      vec4 source=uGroundCentre[i];
      vec3 d=vFieldPoint-source.xyz;
      float rr=dot(d.xz,d.xz);
      if(rr>1.21 || abs(d.y)>.16)continue;
      float level=1.-smoothstep(.035,.16,abs(d.y));
      float r2=rr/max(.025,source.w*source.w);
      shadow=max(shadow,(1.-smoothstep(.16,1.55,r2))*level);
      float pool=level*(1.-smoothstep(.4,2.4,r2))*smoothstep(.05,.75,r2);
      spill+=uGroundPower[i]*pool*(source.w>0.?vec3(.13,.001,.0004):vec3(.001,.007,.17));
    }
    outgoingLight=outgoingLight*(1.-.84*shadow)+spill;
  }
}
`;

// RMUC2027_V1.0.0.stp, occurrence #24852. Reflect both axes together:
// the silk screens are related by a half turn, not by an X reflection.
// Signed distances are in metres. Composite before lights and wheel shadows.
const stepPrint=/* glsl */`
  vec2 p=vec2(abs(vFieldPoint.x),-sign(vFieldPoint.x)*vFieldPoint.z);
  float white=1.,teamInk=1.;
  float floorY=.19639441*(1.-abs(p.y)/7.5);
  if(abs(vFieldPoint.y-floorY)<.004){
    // #17563, #21189, #17027, #20428. The 60 mm rails join the
    // 30-degree edges at different heights on the two ends.
    float z=abs(p.y-.021005);
    float end=min(p.x-9.75470,13.22970-p.x);
    float roof=(2.022375-z)*.8660254-.5*abs(p.x-11.79221);
    float lip=p.x<11.79221?.400445:.746865;
    float edge=min(end,roof);
    white=max(lip-z,abs(edge-.03)-.03);
    // Seven 40 mm bars at 161 mm pitch, three at 201 mm pitch.
    float row=p.y-.020;
    float outer=abs(row-.161*clamp(round(row/.161),-3.,3.))-.020;
    float inner=abs(row-.201*clamp(round(row/.201),-1.,1.))-.020;
    teamInk=min(max(12.34531-p.x,outer),max(abs(p.x-10.27470)-.460,inner));
    // #22371, #22399, #23026, #23054. The cropped corners are 45 degrees.
    float side=abs(row);
    float corner=min(min(5.68414-p.x,1.436-side),(6.89714-p.x-side)*.70710678);
    white=min(white,max(4.79414-p.x,abs(corner-.020)-.020));
  }
  // The legacy JPEG includes the same marks at texel precision. Replace
  // only their footprints, keeping the mat and nearby symbols untouched.
  float cleanMat=1.-smoothstep(.055,.095,min(white,teamInk));
  albedo=mix(albedo,vec3(.037,.036,.031),cleanMat);
`;
const printColour=/* glsl */`
  // Only the footprint across the edge contributes at grazing angles.
  float aa=clamp(.6*fwidth(white),.00045,.045);
  float teamAA=clamp(.6*fwidth(teamInk),.00045,.045);
  vec3 ink=vFieldPoint.x<0.?vec3(.624,.053,.034):vec3(.034,.147,.617);
  float paintGrain=1.0+dot(grain,vec3(.15,.18,.08))+.08*wear;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.701,.708,.672)*paintGrain,1.-smoothstep(-aa,aa,white));
  diffuseColor.rgb=mix(diffuseColor.rgb,ink*paintGrain,1.-smoothstep(-teamAA,teamAA,teamInk));
`;

// Rebalance the two neutral albedos without tinting paint or losing seams.
const rubber=(measured=false)=>/* glsl */`
{
  vec3 albedo=diffuseColor.rgb;
  #ifdef USE_MAP
    // Smooth magnified JPEG grain. Keep anisotropic filtering in the distance.
    vec2 texels=vec2(textureSize(map,0));
    vec2 footprint=fwidth(vMapUv)*texels;
    float closeUp=1.-smoothstep(.55,1.65,max(footprint.x,footprint.y));
    if(closeUp>0.)albedo=mix(albedo,textureLod(map,vMapUv,1.).rgb,closeUp*.85);
  #endif
  ${measured?stepPrint:''}
  float chroma=max(max(albedo.r,albedo.b),albedo.g)-min(min(albedo.r,albedo.b),albedo.g);
  float grey=(1.0-smoothstep(.018,.046,chroma))*(1.0-smoothstep(.19,.28,albedo.g))*smoothstep(.0,.018,albedo.g);
  float band=smoothstep(.051,.103,albedo.g);
  vec3 neutral=mix(vec3(.031,.032,.041),vec3(.125,.122,.131),band);
  vec3 tint=mix(vec3(.81,.89,1.21),vec3(.99,.98,1.10),band);
  vec3 grain=texture2D(uGrain,vFieldPoint.xz*.44).rgb-.5;
  float wear=texture2D(uGrain,vFieldPoint.zx*.153).b-.5;
  diffuseColor.rgb=mix(albedo,mix(albedo*tint,neutral,.53),grey);
  if(uDriverView>0.){
    // The two rubber compounds read charcoal and pale grey on the feed.
    // Keep logos, markings, coloured paint and the darkest seams intact.
    vec3 mat=mix(vec3(.049,.052,.059),vec3(.221,.225,.225),band);
    float luma=dot(albedo,vec3(.213,.715,.072));
    mat*=clamp(.74+.26*luma/mix(.038,.125,band),.8,1.16);
    diffuseColor.rgb=mix(albedo,mat*(1.+.36*wear),grey);
  }
  // Keep the original rubber flecks and wear underneath the smoother ink.
  diffuseColor.rgb*=1.0+dot(grain,vec3(.86,.43,.12))+.13*wear;
  ${measured?printColour:''}
}
`;

// These CAD faces have no UVs. Project onto their dominant plane so
// vertical returns have the same grain size as horizontal faces.
const fieldPlane=/* glsl */`
  // At lens contact adjacent world positions round to the same float.
  // Take derivatives near the eye, then rotate the face back to world axes.
  vec3 face=abs(cross(dFdx(vViewPosition),dFdy(vViewPosition))*mat3(viewMatrix));
  vec2 st=face.y>max(face.x,face.z)?vFieldPoint.xz:(face.x>face.z?vFieldPoint.zy:vFieldPoint.xy);
`;
const kerb=/* glsl */`
{
  ${fieldPlane}
  vec3 grain=texture2D(uGrain,st*.42).rgb-.5;
  float aggregate=texture2D(uGrain,st.yx*.93).b-.5;
  diffuseColor.rgb*=1.0+dot(grain,vec3(.17,.28,.16))+.17*aggregate;
}
`;

// Step27_Powder also carries white inserts. The sand coating is encoded
// as linear UNORM8 RGB in the terrain, including after the static merge.
const powder=/* glsl */`
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
  float sand=all(equal(floor(vColor.rgb*255.+.5),vec3(147.,147.,116.)))?1.:0.;
  {
    ${fieldPlane}
    vec3 grain=texture2D(uGrain,st*.86).rgb-.5;
    float fleck=dot(grain,vec3(.24,.14,.018));
    diffuseColor.rgb*=mix(vec3(1.),vec3(1.10,1.025,.91)*(1.+fleck),sand);
    roughnessFactor=mix(roughnessFactor,.965+.045*grain.g,sand);
    metalnessFactor*=1.-sand;
    #ifdef USE_AOMAP
      // Shade the diffuse coating once. Live cast shadows and lamp spill
      // still follow the scene, including on the low-effects path.
      float cover=1.-texture2D(aoMap,vAoMapUv).r;
      diffuseColor.rgb*=1.-sand*min(.82,1.12*cover);
    #endif
  }
#else
  const float sand=0.;
#endif
`;

const bounce=/* glsl */`
{
  float contact=0.0;
  vec3 spill=vec3(0.0);
  float tread=0.0;
  vec3 surfaceNormal=inverseTransformDirection(normal,viewMatrix);
  outgoingLight*=floorShade(vFieldPoint,surfaceNormal,sand);
  ivec2 tile=ivec2(clamp(floor(vFieldPoint.xz+vec2(16.,8.)),vec2(0.),vec2(31.,15.)));
  int count=(uGroundTiles[tile.y] & (1 << tile.x))!=0 ? uGroundCount : 0;
  for(int i=0;i<count;i++){
    vec4 lamp=uGroundCentre[i];
    vec3 d=vFieldPoint-lamp.xyz;
    float rr=dot(d.xz,d.xz);
    if(rr>1.21 || abs(d.y)>.8)continue;
    float radius=lamp.w==0.0?.32:abs(lamp.w);
    float r2=rr/(radius*radius);
    contact=max(contact,(1.0-smoothstep(.16,1.4,r2))*(1.0-smoothstep(.04,.17,abs(d.y))));
    if(r2<1.9 && abs(d.y)<.12){
      for(int j=0;j<2;j++){
        vec4 offset=d.xzxz-uWheelPair[2*i+j];
        float gap=min(dot(offset.xy,offset.xy),dot(offset.zw,offset.zw));
        tread=max(tread,exp2(-440.0*gap));
      }
    }
    if(lamp.w==0.0)continue;
    float energy=0.0;
    vec4 fi=uReader[i];
    // Fold the receiver into FI02's local quadrant. Two finite line
    // segments are the nearest pair of the four recessed side diffusers.
    if(fi.w>0.0 && rr<.36 && fi.z>.0 && fi.z<.18){
      vec2 local=d.xz-uReaderOffset[i];
      vec2 q=abs(vec2(dot(local,fi.xy),dot(local,vec2(-fi.y,fi.x))));
      vec2 gap=q-vec2(${reader.x},${reader.z});
      vec2 off=max(q.yx-.022,vec2(0.));
      vec2 dist2=gap*gap+off*off;
      vec2 beam=.16+.84*smoothstep(vec2(-.055),vec2(.04),gap);
      vec3 ray=vec3(-local.x,fi.z-d.y,-local.y);
      float incidence=max(0.,dot(surfaceNormal,ray)/max(length(ray),.0001));
      float height=fi.z-.062;
      float falloff=exp2(-82.*height*height)*smoothstep(.0,.034,ray.y);
      float power=dot(beam,exp2(-dist2*39.))*fi.w*falloff*(.32+incidence);
      if(power>.002)energy=power*2.25*lightPath(lamp.xyz+vec3(uReaderOffset[i].x,fi.z,uReaderOffset[i].y),vFieldPoint);
    }
    float plateEnergy=0.;
    {
      for(int k=0;k<4;k++){
        vec4 source=uPlate[4*i+k];
        vec3 ray=source.xyz-d;
        float incidence=max(0.0,dot(surfaceNormal,ray));
        float dist2=dot(ray,ray);
        // Diffuse light also reaches the rubber between the wheels.
        float beam=.72+.28*smoothstep(-.07,.033,-dot(ray.xz,source.xz));
        float contribution=source.w*beam*incidence*exp2(-12.0*dist2)/(.04+dist2);
        if(contribution>.002)contribution*=lightPath(lamp.xyz+source.xyz,vFieldPoint);
        plateEnergy+=contribution;
      }
      energy+=.34*plateEnergy*(1.0-smoothstep(.09,.32,abs(d.y)*abs(surfaceNormal.y)));
    }
    spill+=energy*(lamp.w>0.0?vec3(.48,.004,.001):vec3(.005,.024,.66));
  }
  outgoingLight*=(1.0-.78*contact)*(1.0-.94*tread);
  // Wheels and the chassis interrupt the spill directly under the machine.
  outgoingLight+=spill*(.11+diffuseColor.rgb*1.18)*(1.0-.91*tread)*(1.0-.42*contact);
}
`;


const redGel=new THREE.Color('#ff2049'),blueGel=new THREE.Color('#2250ff');
function bankLight(lamp:THREE.PointLight|null,show:number,side:number,accent:number,gel:THREE.Color,level:number){
  if(!lamp)return;
  const left=lamp.position.x<0;
  const focus=show*(side===0 ? .68 : left===(side<0) ? 1 : .38);
  lamp.intensity=86*(1+.6*focus+.1*accent);
  lamp.color.setRGB(.85,.89,1).lerp(left?redGel:blueGel,focus).lerp(gel,level);
}

export function CourtLighting({season,feed,cues,segment,finishStart}:{season:Season;feed:MutableRefObject<RenderFeed>;
  cues:HallCues;segment?:IntroSegment;finishStart?:number}){
  const {gl,scene}=useThree();
  const simple=options.effects==='low';
  const key=useRef<THREE.DirectionalLight>(null),fill=useRef<THREE.DirectionalLight>(null);
  const red=useRef<THREE.PointLight>(null),blue=useRef<THREE.PointLight>(null);
  const gel=useMemo(()=>new THREE.Color(),[]);
  const motion=useMemo(()=>window.matchMedia('(prefers-reduced-motion: reduce)'),[]);
  useFrame(()=>{
    const {frame,prematch}=feed.current;
    if(!frame)return;
    setHallCues(cues,frame,prematch,segment,motion.matches,
      finishStart===undefined?Infinity:(performance.now()-finishStart)/1000);
    const {y:show,z:side,w:accent}=cues.uHallCue.value;
    const wash=cues.uFinalWash.value,driver=cues.uDriverView.value;
    gel.setRGB(wash.x,wash.y,wash.z);
    if(key.current){
      key.current.intensity=(driver?4.05:3.55)*(1-.29*show+.045*accent);
      if(driver)key.current.color.setRGB(.99,1,1);
      else key.current.color.setRGB(.81,.855,1);
      key.current.color.lerp(gel,.86*wash.w);
    }
    if(fill.current){
      fill.current.intensity=(simple?1.1:.43)*(1+.17*show);
      if(driver)fill.current.color.setRGB(.84,.9,1);
      else fill.current.color.setRGB(.65,.76,1);
      fill.current.color.lerp(gel,.8*wash.w);
    }
    bankLight(red.current,show,side,accent,gel,wash.w);
    bankLight(blue.current,show,side,accent,gel,wash.w);
  },.1); // Read the lens selected by Director before rendering the hall.
  useLayoutEffect(()=>{
    if(simple)return;
    const previous=scene.environment,intensity=scene.environmentIntensity;
    let target=hallReflections(gl);
    scene.environment=target.texture;scene.environmentIntensity=.52;
    const restore=()=>{
      target.dispose();target=hallReflections(gl);
      scene.environment=target.texture;gl.shadowMap.needsUpdate=true;
    };
    gl.domElement.addEventListener('webglcontextrestored',restore);
    return ()=>{
      gl.domElement.removeEventListener('webglcontextrestored',restore);
      scene.environment=previous;scene.environmentIntensity=intensity;target.dispose();
    };
  },[gl,scene,simple]);
  // A rear key throws the gantry shadow towards the broadcast camera.
  // The slight diagonal needs extra vertical coverage at the far corners.
  // Keep the same shadow texture on camera changes.
  const width=options.quality==='performance'?1024:season==='2027'&&options.quality==='high'?2048:1536;
  return <>
    <hemisphereLight args={['#e8edff','#af9e97',simple?1.35:.35]}/>
    <directionalLight ref={key} key={width} color="#e8edff" position={[4.5,23,-12]} intensity={3.55}
      castShadow={!simple} shadow-mapSize={[width,width*5/8]} shadow-camera-near={12} shadow-camera-far={39}
      shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={11} shadow-camera-bottom={-11}
      shadow-bias={-.00034} shadow-normalBias={.016} shadow-radius={1.8}/>
    <directionalLight ref={fill} position={[-3,5,9]} color="#d9e4ff" intensity={simple?1.1:.43}/>
    {/* Short throw keeps the two side fills off the centre of the raised deck. */}
    {!simple&&[-9,9].map(x=><pointLight ref={x<0?red:blue} key={x} position={[x,7,1.6]} color="#edf2ff" intensity={86} distance={13} decay={2}/>)}
  </>;
}

// Pose once, then project each continuous lens separately in every camera.
// Mounts with disabled layers still drive the side-plate and hardware batches.
export function ArmourHalos({lighting,feed,driver=lighting.cues.uDriverView}:{lighting:ReturnType<typeof fieldLighting>;feed:MutableRefObject<RenderFeed>;driver?:{value:number}}){
  const {scene}=useThree();
  const data=useMemo(()=>({
    // Four plate pairs, LI01 main + auxiliaries, four FI02 windows and
    // both faces of up to two heat displays per robot.
    batch:stripBatch(lighting.capacity*(8+3+4+4),driver),
    pending:false
  }),[lighting,driver]);
  useLayoutEffect(()=>()=>{data.batch.dispose();},[data]);
  useFrame(()=>{data.pending=true;},.4);
  useLayoutEffect(()=>{
    const previous=scene.onBeforeRender;
    const overheat=new THREE.Color(1,.045,.38);
    const a=new THREE.Vector3(),b=new THREE.Vector3(),half=new THREE.Vector3();
    const {batch}=data;
    scene.onBeforeRender=function(...args){
      previous.apply(this,args);
      if(!data.pending)return;
      data.pending=false;
      lighting.update(feed.current);
      for(const strips of lighting.strips.values())strips.draw(batch);
      // SM01/SM11 keep the real dot grid. Only a faint diffusion layer
      // spans the lit columns, never the grey cells or the opposite face.
      for(const state of lighting.windows.values())for(const mesh of state.windows){
        const detector=state.detectorGrid(mesh);
        if(!detector)continue;
        const m=livePlate(mesh);
        if(!m)continue;
        const {grid,pitch}=detector,level=state.display?.value??0;
        const count=Math.round(Math.min(1,level)*grid.z);
        if(!count)continue;
        const box=mesh.geometry.boundingBox!;
        const x=(grid.x-grid.z*pitch*.5)*.001;
        const y=grid.y*.001;
        for(const side of [-1,1]){
          const z=side>0?box.max.z+.0005:box.min.z-.0005;
          batch.add(mesh.matrixWorld,a.set(x,y,z),b.set(x+count*pitch*.001,y,z),
            half.set(0,side*grid.w*.0015,0),level===2?overheat:m.emissive,
            Math.min(.22,.13*m.emissiveIntensity)*Math.min(1,count/3));
        }
      }
      batch.commit();
    };
    return ()=>{scene.onBeforeRender=previous;};
  },[scene,lighting,feed,data]);
  return <primitive object={data.batch.mesh}/>;
}
