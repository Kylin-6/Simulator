import {useEffect,useMemo} from 'react';
import {useFrame} from '@react-three/fiber';
import * as T from 'three';
import {hallUniforms,type HallCues} from './hallCues';

// The emitter positions are collected while building the actual ceiling.
// All shafts share one draw. Front faces reject occluded rays against the
// match depth buffer, including the scoreboard and the net posts.
export function lightVolumes(lamps:number[],cues:HallCues){
  const geometry=new T.CylinderGeometry(.17,1.85,1,16);
  const material=new T.ShaderMaterial({
    uniforms:cues,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      varying vec3 toSurface;
      varying vec3 origin;
      varying float height;
      void main(){
        vec3 lamp=instanceMatrix[3].xyz;
        height=lamp.y-2.7;
        origin=cameraPosition-lamp;
        toSurface=vec3(position.x,(position.y-.5)*height,position.z)-origin;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+toSurface,1.);
      }
    `,
    fragmentShader:hallUniforms+/* glsl */`
      varying vec3 toSurface;
      varying vec3 origin;
      varying float height;
      void main(){
        // Solve |o.xz+t*d.xz|² = (r-k*(o.y+t*d.y))². A ray inside
        // the infinite cone can also leave through either horizontal cap.
        vec3 d=normalize(toSurface);
        float k=1.68/height;
        float r=.17-k*origin.y;
        float a=dot(d.xz,d.xz)-k*k*d.y*d.y;
        float b=dot(origin.xz,d.xz)+r*k*d.y;
        float c=dot(origin.xz,origin.xz)-r*r;
        float entry=length(toSurface);
        float cap=(d.y>0.?-origin.y:height+origin.y)/max(.00001,abs(d.y));
        float exitAt=cap;
        if(a>.00001)exitAt=min(cap,(-b+sqrt(max(0.,b*b-a*c)))/a);
        float lengthInCone=max(0.,exitAt-entry);
        float sum=0.;
        for(int i=0;i<6;i++){
          vec3 p=origin+(entry+(float(i)+.5)*lengthInCone/6.)*d;
          float t=clamp(-p.y/height,0.,1.);
          float radius=.17+1.68*t;
          float radial=max(0.,1.-dot(p.xz,p.xz)/(radius*radius));
          sum+=radial*radial*(1.-smoothstep(.35,1.,t))/(.24+radius*radius);
        }
        float density=1.-exp(-.134*sum*lengthInCone/6.);
        vec3 white=mix(vec3(.76,.84,1.),vec3(.88,.93,1.),uDriverView);
        vec3 hue=mix(white,uFinalWash.rgb,uFinalWash.w);
        gl_FragColor=vec4(hue,density*(1.-.5*uHallCue.y));
      }
    `,
  });
  const mesh=new T.InstancedMesh(geometry,material,lamps.length/3);
  const matrix=new T.Matrix4();
  for(let i=0;i<mesh.count;i++)mesh.setMatrixAt(i,matrix.makeTranslation(lamps[3*i],lamps[3*i+1],lamps[3*i+2]));
  mesh.name='Overhead light volumes';mesh.frustumCulled=false;mesh.raycast=()=>{};
  return mesh;
}

export function WorkingLights({lamps,cues,ceiling}:{lamps:number[];cues:HallCues;ceiling:number}){
  const beams=useMemo(()=>lightVolumes(lamps,cues),[lamps,cues]);
  useFrame(({camera})=>{beams.visible=camera.position.y<ceiling;},.5);
  useEffect(()=>()=>{beams.geometry.dispose();beams.material.dispose();beams.dispose();},[beams]);
  return <primitive object={beams}/>;
}
