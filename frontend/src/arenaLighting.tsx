import {useLayoutEffect,useMemo,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {RenderFeed,Season} from './types';
import {liveAlpha,robotWorld} from './world';
import {touch} from './mobile/device';
import {terrainHeight} from './terrain';
import {fieldOcclusion,type FieldRelief} from './fieldOcclusion';
import type {FieldSurface} from './fieldSurfaces';

// The capture is only used by standard materials. Nothing is added above the
// play area where it would obstruct the broadcast and top-down cameras.
function hallReflections(gl:THREE.WebGLRenderer){
  const studio=new THREE.Scene(),panel=new THREE.PlaneGeometry();
  studio.background=new THREE.Color('#232735');
  const overhead=new THREE.MeshBasicMaterial({color:new THREE.Color(26,25.6,25),toneMapped:false});
  const side=new THREE.MeshBasicMaterial({color:new THREE.Color(8,9,12),toneMapped:false});
  const generator=new THREE.PMREMGenerator(gl);
  try{
    for(const sign of [-1,1]){
      for(const x of [-8,0,8]){
        const light=new THREE.Mesh(panel,overhead);
        light.scale.set(3.6,.61,1);
        light.position.set(x,9,sign*4);
        light.lookAt(0,0,0);
        studio.add(light);
      }
      const strip=new THREE.Mesh(panel,side);
      strip.scale.set(22,.42,1);
      strip.position.set(0,2,sign*10);
      strip.lookAt(0,0,0);
      studio.add(strip);
    }
    return generator.fromScene(studio,0,.1,40,{size:128});
  }finally{
    generator.dispose();panel.dispose();overhead.dispose();side.dispose();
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
export function fieldLighting(capacity:number){
  const span=Math.max(1,capacity),centres=Array.from({length:span},()=>new THREE.Vector4());
  const active={value:0},point=new THREE.Vector3(),centre=new THREE.Vector3();
  const plates=new Map<string,THREE.Mesh[]>();
  const axles=new Map<string,THREE.Object3D[]>();
  const tyres=Array.from({length:span*2},()=>new THREE.Vector4());
  const sources=Array.from({length:span*4},()=>new THREE.Vector4());
  function update(feed:RenderFeed){
    active.value=0;
    const f=feed.frame;
    if(!f)return;
    const alpha=liveAlpha(feed),a=f.arena;
    for(const r of f.robots){
      if(r.role==='aerial'||r.grounded===false||active.value===span)continue;
      robotWorld(feed,r,alpha,point);
      const h=terrainHeight(a,point.x+a.width/2,point.z+a.height/2);
      if(Math.abs(h-point.y)>.16)continue;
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
      // Sample the posed lights, including mounts lifted by the suspension.
      // A negative first weight identifies older rigs without side plate meshes.
      const mounts=plates.get(r.id);
      for(let k=0;k<4;k++){
        const lamp=sources[4*active.value+k],plate=mounts?.[k];
        lamp.set(0,0,0,!mounts?.length&&k===0?-1:0);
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
  function bind(m:THREE.MeshStandardMaterial,finish:{relief:FieldRelief;grain:THREE.Texture},kind:FieldSurface){
    m.customProgramCacheKey=()=>'field-light-'+span+'-'+kind;
    m.onBeforeCompile=shader=>{
      shader.uniforms.uGrain={value:finish.grain};
      shader.uniforms.uRelief={value:finish.relief.map};
      shader.uniforms.uReliefScale={value:finish.relief.scale};
      shader.fragmentShader=fieldOcclusion+'uniform sampler2D uGrain;\n'+shader.fragmentShader
        .replace('#include <map_fragment>','#include <map_fragment>\n'+(kind==='rubber'?rubber:kind==='aggregate'?kerb:''));
      // The rough rubber scatters overhead light with very little clear reflection.
      if(kind==='rubber')shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        reflectedLight.directSpecular*=.22;
        reflectedLight.indirectSpecular*=.22;
      `);
      shader.uniforms.uWheelPair={value:tyres};
      shader.uniforms.uPlate={value:sources};
      shader.uniforms.uGroundCount=active;
      shader.uniforms.uGroundCentre={value:centres};
      const varying='varying vec3 vFieldPoint;\n';
      shader.vertexShader=varying+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nvFieldPoint=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader=varying+'uniform vec4 uPlate['+(4*span)+'];\nuniform vec4 uWheelPair['+(2*span)+'];\nuniform int uGroundCount;\nuniform vec4 uGroundCentre['+span+'];\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',bounce+'\n#include <opaque_fragment>');
    };
  }
  return {update,bind,axles,plates,capacity:span};
}

// Rebalance the two neutral albedos in the JPEG without flattening its
// baked shading or recolouring the lines. Use world metres across UV seams.
const rubber=/* glsl */`
{
  vec3 albedo=diffuseColor.rgb;
  float chroma=max(max(albedo.r,albedo.b),albedo.g)-min(min(albedo.r,albedo.b),albedo.g);
  float grey=(1.0-smoothstep(.018,.046,chroma))*(1.0-smoothstep(.19,.28,albedo.g))*smoothstep(.0,.018,albedo.g);
  float band=smoothstep(.051,.103,albedo.g);
  vec3 neutral=mix(vec3(.045,.046,.057),vec3(.146,.146,.156),band);
  vec3 tint=mix(vec3(1.13,1.22,1.65),vec3(1.15,1.18,1.32),band);
  vec3 grain=texture2D(uGrain,vFieldPoint.xz*.44).rgb-.5;
  float wear=texture2D(uGrain,vFieldPoint.zx*.153).b-.5;
  diffuseColor.rgb=mix(albedo,mix(albedo*tint,neutral,.53),grey);
  diffuseColor.rgb*=1.0+dot(grain,vec3(.83,.52,.17))+.17*wear;
}
`;

// The CAD returns have no UVs. Project a coarser aggregate along the
// dominant plane so that vertical faces do not stretch the floor grain.
const kerb=/* glsl */`
{
  vec3 face=abs(cross(dFdx(vFieldPoint),dFdy(vFieldPoint)));
  vec2 st=face.y>max(face.x,face.z)?vFieldPoint.xz:(face.x>face.z?vFieldPoint.zy:vFieldPoint.xy);
  vec3 grain=texture2D(uGrain,st*.42).rgb-.5;
  float aggregate=texture2D(uGrain,st.yx*.93).b-.5;
  diffuseColor.rgb*=1.0+dot(grain,vec3(.54,.68,.32))+.34*aggregate;
}
`;

const bounce=/* glsl */`
{
  float contact=0.0;
  vec3 spill=vec3(0.0);
  float tread=0.0;
  vec3 surfaceNormal=inverseTransformDirection(normal,viewMatrix);
  outgoingLight*=floorShade(vFieldPoint,surfaceNormal);
  for(int i=0;i<uGroundCount;i++){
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
    if(uPlate[4*i].w<0.0){
      float facing=dot(surfaceNormal,vec3(-d.x,.23-d.y,-d.z));
      energy=smoothstep(-.02,.18,facing)*exp2(-1.32*r2-18.0*d.y*d.y);
    }else{
      for(int k=0;k<4;k++){
        vec4 source=uPlate[4*i+k];
        vec3 ray=source.xyz-d;
        float incidence=max(0.0,dot(surfaceNormal,ray));
        float dist2=dot(ray,ray);
        // Diffuse light also reaches the rubber between the wheels.
        float beam=.72+.28*smoothstep(-.07,.033,-dot(ray.xz,source.xz));
        float contribution=source.w*beam*incidence*exp2(-12.0*dist2)/(.04+dist2);
        if(contribution>.002)contribution*=lightPath(lamp.xyz+source.xyz,vFieldPoint);
        energy+=contribution;
      }
      energy*=1.0-smoothstep(.09,.32,abs(d.y)*abs(surfaceNormal.y));
    }
    spill+=energy*(lamp.w>0.0?vec3(.48,.004,.001):vec3(.005,.024,.66));
  }
  outgoingLight*=(1.0-.78*contact)*(1.0-.94*tread);
  // The tyre itself blocks the LED in its small contact patch.
  outgoingLight+=spill*(.12+diffuseColor.rgb*1.18)*(1.0-.91*tread);
}
`;


export function ArenaLighting({season}:{season:Season}){
  const {gl,scene}=useThree();
  useLayoutEffect(()=>{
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
  },[gl,scene]);
  // A rear key throws the gantry shadow towards the broadcast camera.
  // The slight diagonal needs extra vertical coverage at the far corners.
  // Keep the same shadow texture on camera changes.
  const width=touch?1024:season==='2027'?2048:1536;
  return <>
    <hemisphereLight args={['#e8edff','#af9e97',.35]}/>
    <directionalLight key={width} color="#fff9f5" position={[4.5,23,-12]} intensity={3.55}
      castShadow shadow-mapSize={[width,width*5/8]} shadow-camera-near={12} shadow-camera-far={39}
      shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={11} shadow-camera-bottom={-11}
      shadow-bias={-.00043} shadow-normalBias={.025} shadow-radius={1.6}/>
    <directionalLight position={[-3,5,9]} color="#d9e4ff" intensity={.43}/>
    {/* Short throw keeps the two side fills off the centre of the raised deck. */}
    {[-9,9].map(x=><pointLight key={x} position={[x,7,1.6]} color="#edf2ff" intensity={86} distance={13} decay={2}/>)}
  </>;
}

// One depth-tested sprite batch for the twin diffusers on each side plate.
// Follow the actual posed mounts. Never re-light a disabled or hidden plate.
export function ArmourHalos({lighting,feed}:{lighting:ReturnType<typeof fieldLighting>;feed:MutableRefObject<RenderFeed>}){
  const {scene,camera}=useThree();
  const data=useMemo(()=>{
    const geo=new THREE.BufferGeometry(),n=lighting.capacity*4*2*3;
    const positions=new THREE.BufferAttribute(new Float32Array(n*3),3).setUsage(THREE.DynamicDrawUsage);
    const colors=new THREE.BufferAttribute(new Float32Array(n*3),3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position',positions);geo.setAttribute('color',colors);
    return {geo,positions,colors,p:new THREE.Vector3(),v:new THREE.Vector3(),pending:false};
  },[lighting]);
  useLayoutEffect(()=>()=>data.geo.dispose(),[data]);
  // Three calls scene.onBeforeRender after posing the entire hierarchy, but
  // before it uploads the point buffers. Reuse those matrices instead of
  // walking every axle and lamp's parent chain again. All lenses share a tick.
  useFrame(()=>{data.pending=true;},.4);
  useLayoutEffect(()=>{
    const previous=scene.onBeforeRender;
    scene.onBeforeRender=function(...args){
      previous.apply(this,args);
      if(!data.pending)return;
      data.pending=false;
      lighting.update(feed.current);
      updateHalos();
    };
    return ()=>{scene.onBeforeRender=previous;};
    function updateHalos(){
      const {geo,positions,colors,p,v}=data;
      let n=0;
      for(const plates of lighting.plates.values())for(const plate of plates){
        const m=livePlate(plate);
        if(!m)continue;
        p.setFromMatrixPosition(plate.matrixWorld);
        v.subVectors(camera.position,p);
        if(v.lengthSq()>144||v.dot(p.setFromMatrixColumn(plate.matrixWorld,0))<=0)continue;
        const box=plate.geometry.boundingBox!;
        const intensity=Math.min(1.75,m.emissiveIntensity*.72);
        for(const sign of [-1,1])for(let k=-1;k<=1;k++){
          if(n===positions.count)break;
          p.set(box.max.x+.002,k*box.max.y*.63,sign*box.max.z*.94).applyMatrix4(plate.matrixWorld);
          positions.setXYZ(n,p.x,p.y,p.z);
          colors.setXYZ(n++,m.emissive.r**2*intensity,m.emissive.g**2*intensity,m.emissive.b**2*intensity);
        }
      }
      geo.setDrawRange(0,n);
      if(n)positions.needsUpdate=colors.needsUpdate=true;
    }
  },[scene,camera,lighting,feed,data]);
  return <points geometry={data.geo} frustumCulled={false} raycast={()=>{}}>
    <pointsMaterial vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending}
      toneMapped={false} size={.14} onBeforeCompile={haloShader}/>
  </points>;
}

function haloShader(shader:THREE.WebGLProgramParametersWithUniforms){
  shader.vertexShader=shader.vertexShader.replace('#include <logdepthbuf_vertex>',
    'gl_PointSize *= projectionMatrix[1][1];\n#include <logdepthbuf_vertex>');
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec2 xy=gl_PointCoord*2.0-1.0;
    float r=length(xy);
    float glow=pow(max(1.0-r,0.0),3.0);
    diffuseColor.a=glow*.46;
    outgoingLight+=vec3(.80)*exp2(-46.0*r*r);
    #include <opaque_fragment>
  `);
}

