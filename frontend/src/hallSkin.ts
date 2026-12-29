import * as THREE from 'three';
import {hallUniforms,type HallCues} from './hallCues';

// One extra byte per vertex keeps the stadium in the original three opaque
// batches. No second scene or full-screen bloom pass.
export const circuit={house:0,crowd:1,ribbon:2,portal:3,arrows:4,lane:5,screen:6} as const;
export const trussLights=[[3.83,13.55],[13.28,11.8]] as const;

export function hallSkin(map:THREE.Texture,cues:HallCues){
  const skin=new THREE.MeshBasicMaterial({map,vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
  skin.customProgramCacheKey=()=>'finals-hall';
  skin.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,cues);
    const varying='varying vec4 vHall;\n';
    shader.vertexShader=varying+'attribute float circuit;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvHall=vec4(position,circuit);');
    shader.fragmentShader=varying+hallUniforms+shader.fragmentShader.replace('#include <opaque_fragment>',lighting+'\n#include <opaque_fragment>');
  };
  return skin;
}

// A pair of soft shafts on each truss, directed away from the safety net.
// The vertex shader expands each cone across the eye ray and the beam axis.
// This lets the lights retain their width in a low onboard view.
export function trussHaze(cues:HallCues){
  const g=new THREE.BufferGeometry(),pos:number[]=[],uv:number[]=[],ix:number[]=[];
  for(const [x,z] of trussLights)for(const side of [-1,1])for(const end of [-1,1]){
    for(const pan of [-1,1]){
      const n=pos.length/3;
      for(const u of [-1,1])for(const v of [0,1]){
        pos.push(side*x,3.16,end*z);
        uv.push(u,v,pan);
      }
      ix.push(n,n+1,n+2,n+1,n+3,n+2);
    }
  }
  g.setIndex(ix);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('fan',new THREE.Float32BufferAttribute(uv,3));
  const material=new THREE.ShaderMaterial({
    uniforms:cues,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:hallUniforms+/* glsl */`
      attribute vec3 fan;
      varying vec2 ray;
      varying vec3 hue;
      void main(){
        float t=uHallCue.x;
        float side=sign(position.x);
        float turn=sin(t*1.25+abs(position.x)*.54);
        float depth=fan.y;
        vec3 axis=vec3(side*(fan.z*3.3+turn*2.4),7.,sign(position.z)*6.5);
        vec3 across=cross(axis,cameraPosition-position);
        across*=inversesqrt(max(dot(across,across),.001));
        vec3 p=position+axis*depth+across*fan.x*(.15+depth*1.36);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        ray=fan.xy;
        vec3 team=side<0.?vec3(1.,.12,.28):vec3(.17,.34,1.);
        float focus=1.+side*uHallCue.z*.46;
        hue=mix(team,uFinalWash.rgb,uFinalWash.w)*
          (uHallCue.y*focus*.43+.46*uFinalWash.w);
      }
    `,
    fragmentShader:/* glsl */`
      varying vec2 ray;
      varying vec3 hue;
      void main(){
        float falloff=exp2(-ray.x*ray.x*6.)*(1.-smoothstep(0.,1.,ray.y));
        gl_FragColor=vec4(hue,falloff/(1.+ray.y*2.));
      }
    `,
  });
  const mesh=new THREE.Mesh(g,material);
  mesh.frustumCulled=false;
  mesh.raycast=()=>{};
  return mesh;
}

const lighting=/* glsl */`
{
  vec3 p=vHall.xyz;
  float t=uHallCue.x;
  float show=uHallCue.y;
  float accent=uHallCue.w;
  vec3 team=p.x<0.?vec3(1.,.016,.059):vec3(.02,.112,1.);
  float focus=1.+.48*uHallCue.z*sign(p.x);
  float win=uFinalWash.w;
  vec3 gel=uFinalWash.rgb;
  vec3 lamp=mix(team,gel,win);
  float side=abs(p.x);
  float along=p.x+p.z;
  int id=int(vHall.w+.5);
  if(id==${circuit.crowd}){
    // Raking light across the spectators, with violet spill from the balcony.
    float bar=cos(.62*along+.43*p.y+1.3*t);
    float beam=pow(max(bar,0.),5.);
    float level=.18+.82*beam;
    float rail=exp2(-.76*abs(9.8-p.y));
    outgoingLight*=vec3(.43,.47,.84);
    outgoingLight+=(.036+outgoingLight*6.)*(rail*vec3(.145,.08,.42)
      +lamp*(level*show*focus*.75+win*(.67+level)));
  }else if(id==${circuit.ribbon}){
    float sheen=smoothstep(.83,1.,cos(along*.32-1.3*t));
    outgoingLight*=1.+.15*sheen+accent*.54;
    outgoingLight=mix(outgoingLight,gel*(.19+1.6*outgoingLight),win*.85);
  }else if(id==${circuit.portal}){
    outgoingLight*=lamp*(.33+show*focus*1.72+accent*.92+win);
  }else if(id==${circuit.arrows}){
    // The two banks travel inwards. Use world units so the pitch stays
    // constant over interruptions for steps and access lanes.
    float x=side*2.25;
    float y=abs((p.y-.485)*3.15);
    float d=abs(fract(x-.74*y)-.5);
    float aa=min(.22,fwidth(x-.74*y));
    float led=(1.-smoothstep(.083,.125+aa,d))*(1.-smoothstep(.75,.96,y));
    float run=smoothstep(.08,.98,cos(side*1.38+t*2.3));
    vec3 lit=mix(vec3(.65,.79,1.),lamp,clamp(.24+show+win,0.,1.));
    outgoingLight=vec3(.002,.003,.008)+lit*(.023+led+.13*exp2(-18.*d*d))*
      (.17+.51*run+show*focus*.38+accent*.58+win);
  }else if(id==${circuit.lane}){
    // Flood from the floor strips fades out before it reaches the barrier.
    float lane=abs(abs(p.z)-12.);
    float strip=abs(abs(side-10.8)-1.65);
    float pool=exp2(-1.3*strip*strip-.34*lane*lane);
    float end=abs(side-18.);
    float gate=abs(abs(p.z)-1.6);
    pool+=exp2(-1.3*gate*gate-.38*end*end);
    outgoingLight+=lamp*pool*(.075+.34*show*focus+.18*win);
  }else if(id==${circuit.screen}){
    outgoingLight*=.64+accent*.36;
    outgoingLight=mix(outgoingLight,gel*(.07+outgoingLight*1.3),win*.72);
  }else{
    outgoingLight*=vec3(.49,.53,.72);
    outgoingLight+=outgoingLight*lamp*(.22*show*focus+.85*win);
  }
  // The cockpit feed exposes for the mat. Only the high LED ribbon
  // and lamps stand out against the dark stands behind the safety net.
  if(uDriverView>0.){
    if(id==${circuit.ribbon}){
      outgoingLight*=vec3(1.95,1.65,1.09);
      outgoingLight+=vec3(.16,.115,.062)*smoothstep(9.3,9.6,p.y);
    }else if(id==${circuit.crowd}){
      outgoingLight*=vec3(.53,.46,.25);
      outgoingLight+=vec3(.041,.029,.016)*exp2(-4.5*abs(p.y-9.82));
    }else if(id==${circuit.house}||id==${circuit.screen}){
      outgoingLight*=vec3(.51,.46,.32);
    }else if(id==${circuit.arrows}){
      outgoingLight*=.63;
    }
  }
}
`;

