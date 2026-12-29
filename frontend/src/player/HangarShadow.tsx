import {useLayoutEffect,useMemo,type RefObject} from 'react';
import * as THREE from 'three';
import {HEAVY_CONCEPT} from '../heavyConcept';
import {isCustomAsset} from '../customModels';
import type {RobotHardware} from '../types';

// Reuse the studio key's depth map. The blocker search estimates how far
// the casting surface sits above the deck, keeping contact edges tighter
// than the head's shadow. Sample in shadow space so orbiting stays stable.
const deckShadow=/* glsl */`
  uniform vec4 uTyres[4];
  varying vec2 vDeck;
  float getShadowMask(){
    float visibility=1.;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec4 projected=vDirectionalShadowCoord[0];
      vec3 coord=projected.xyz/projected.w;
      coord.z+=directionalLightShadows[0].shadowBias;
      if(all(greaterThan(coord,vec3(0.))) && all(lessThan(coord,vec3(1.)))){
        vec2 texel=1./directionalLightShadows[0].shadowMapSize;
        vec2 offset=vec2(1.,0.);
        mat2 spiral=mat2(-.73737,.67549,-.67549,-.73737);
        float depth=0.,hits=0.;
        for(int i=0;i<8;i++){
          vec2 uv=coord.xy+offset*texel*(float(i)+.5);
          float gap=coord.z-unpackRGBAToDepth(texture2D(directionalShadowMap[0],uv));
          depth+=max(gap,0.);
          hits+=step(.00001,gap);
          offset=spiral*offset;
        }
        float radius=clamp(95.*depth/max(hits,1.),1.4,9.);
        float lit=0.;
        for(int i=0;i<20;i++){
          vec2 uv=coord.xy+offset*texel*radius*sqrt((float(i)+.5)/20.);
          lit+=texture2DCompare(directionalShadowMap[0],uv,coord.z);
          offset=spiral*offset;
        }
        visibility=lit/20.;
      }
    #endif
    float contact=0.;
    for(int i=0;i<4;i++){
      vec4 tyre=uTyres[i];
      vec2 dp=(vDeck-tyre.xy)/max(.001,tyre.z);
      contact=max(contact,tyre.w*exp(-2.4*dot(dp,dp)));
    }
    return 1.-mix(.84*(1.-visibility),1.35,contact);
  }
`;

export function HangarShadow({rig,model}:{rig:RefObject<THREE.Group|null>;model:RobotHardware}){
  const data=useMemo(()=>{
    const wheels:THREE.Object3D[]=[],tyres=Array.from({length:4},()=>new THREE.Vector4(0,0,0,0));
    const prefix=model.asset===HEAVY_CONCEPT?'HCWheel':'Wheel_';
    const compile:THREE.ShadowMaterial['onBeforeCompile']=shader=>{
      shader.uniforms.uTyres={value:tyres};
      shader.vertexShader='varying vec2 vDeck;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvDeck=(modelMatrix*vec4(transformed,1.)).xz;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmask_pars_fragment>',deckShadow);
    };
    return {wheels,tyres,prefix,compile};
  },[model.asset]);
  useLayoutEffect(()=>{
    if(!model.wheel_radius_m||isCustomAsset(model.asset))return;
    for(let i=0;i<4;i++){
      const wheel=rig.current?.getObjectByName(data.prefix+i);
      if(wheel)data.wheels.push(wheel);
    }
    return ()=>{data.wheels.length=0;};
  },[data,model.wheel_radius_m,model.asset,rig]);
  // Sample after the chassis pose and suspension have updated world matrices.
  return <mesh rotation={[-Math.PI/2,0,0]} position={[0,.002,0]} receiveShadow renderOrder={1}
    onBeforeRender={()=>{
      for(let i=0;i<data.wheels.length;i++){
        const wheel=data.wheels[i],m=wheel.matrixWorld,e=m.elements;
        const r=model.wheel_radius_m*m.getMaxScaleOnAxis();
        const gap=(e[13]-.006-r)/Math.max(r,.001);
        data.tyres[i].set(e[12],e[14],r,1-THREE.MathUtils.smoothstep(gap,.04,.72));
      }
    }}>
    <planeGeometry args={[4,4]}/>
    <shadowMaterial transparent opacity={.62} depthWrite={false} onBeforeCompile={data.compile}/>
  </mesh>;
}
