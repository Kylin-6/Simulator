import * as THREE from 'three';
import type {RenderFeed} from './types';
import type {motionLevels} from './player/options';

// Reproject the current ray into the previous lens. The canvas already
// contains resolved MSAA and tone mapping. Never accumulate colour history.
export function firstPersonBlur(level:typeof motionLevels[number]){
  const size=new THREE.Vector2(),lastView=new THREE.Matrix4();
  const previous=new THREE.Quaternion(),position=new THREE.Vector3();
  let at=0,time=0,generation='',seat='',width=0,height=0,fov=0;
  const uniforms={
    image:{value:null as THREE.FramebufferTexture|null},
    resolution:{value:size},focal:{value:new THREE.Vector2()},
    eyeToPrevious:{value:new THREE.Matrix4()},exposure:{value:0},
    ground:{value:new THREE.Vector4()},
  };
  const material=new THREE.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 screen;
      void main(){screen=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 screen;
      uniform sampler2D image;
      uniform vec2 resolution,focal;
      uniform vec4 ground;
      uniform mat4 eyeToPrevious;
      uniform float exposure;
      void main(){
        vec2 ndc=screen*2.-1.;
        vec3 ray=vec3(ndc/focal,-1.);
        // Estimate parallax below the horizon from the ground under the
        // chosen chassis. Distant stands mostly see angular velocity.
        float invDepth=clamp(-dot(ray,ground.xyz)/ground.w,.045,.85);
        vec3 old=(eyeToPrevious*vec4(ray,invDepth)).xyz;
        vec2 travel=.5*(focal*old.xy/max(.2,-old.z)-ndc)*resolution*exposure;
        vec2 radial=ndc*vec2(resolution.x/resolution.y,1.);
        float mask=smoothstep(.14,.90,length(radial));
        // The lower centre is occupied by the camera's own rigid mount.
        mask*=1.-.94*smoothstep(.36,.78,-ndc.y)*(1.-smoothstep(.25,.72,abs(ndc.x)));
        float span=length(travel);
        vec2 stepUV=travel*(mask*.166667*min(1.,12./max(span,.001)))/resolution;
        vec4 colour=texture2D(image,screen);
        if(span*mask>.45){
          colour*=.22;
          colour+=.18*(texture2D(image,screen-stepUV)+texture2D(image,screen+stepUV));
          colour+=.13*(texture2D(image,screen-2.*stepUV)+texture2D(image,screen+2.*stepUV));
          colour+=.08*(texture2D(image,screen-3.*stepUV)+texture2D(image,screen+3.*stepUV));
        }
        gl_FragColor=colour;
      }
    `,
  });
  const screen=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;screen.add(quad);
  function reset(){seat='';}
  function draw(gl:THREE.WebGLRenderer,eye:THREE.PerspectiveCamera,feed:RenderFeed,id:string,now:number){
    const f=feed.frame;
    if(!id||!f||f.status!=='running'||feed.paused||level==='off'){
      reset();return false;
    }
    gl.getDrawingBufferSize(size);
    const dt=(now-at)/1000,angle=eye.quaternion.angleTo(previous),distance=eye.position.distanceTo(position);
    const continuous=seat===id&&feed.generation===generation&&dt>0&&dt<.095&&
      f.time>=time&&f.time-time<.25&&distance<.65&&angle<.4&&
      width===size.x&&height===size.y&&width>1&&height>1&&fov===eye.fov;
    uniforms.eyeToPrevious.value.multiplyMatrices(lastView,eye.matrixWorld);
    lastView.copy(eye.matrixWorldInverse);previous.copy(eye.quaternion);position.copy(eye.position);
    at=now;time=f.time;generation=feed.generation;seat=id;width=size.x;height=size.y;fov=eye.fov;
    if(!continuous)return false;
    const exposure=Math.min(1,(level==='light'?.003:.006)/dt);
    const p=eye.projectionMatrix.elements;
    if((angle+distance*.85)*exposure*height*p[5]<.85)return false;
    const body=f.robots.find(o=>o.id===id);
    if(!body)return false;
    const basis=eye.matrixWorld.elements;
    uniforms.ground.value.set(basis[1],basis[5],basis[9],Math.max(.18,eye.position.y-(body.z??0)));
    uniforms.focal.value.set(p[0],p[5]);uniforms.exposure.value=exposure;
    let image=uniforms.image.value;
    if(!image||image.image.width!==width||image.image.height!==height){
      image?.dispose();
      uniforms.image.value=image=new THREE.FramebufferTexture(width,height);
      image.minFilter=image.magFilter=THREE.LinearFilter;
    }
    gl.copyFramebufferToTexture(image);
    const clear=gl.autoClear,auto=gl.info.autoReset;
    gl.autoClear=false;gl.info.autoReset=false;
    try{gl.render(screen,ortho);}finally{gl.autoClear=clear;gl.info.autoReset=auto;}
    return true;
  }
  return {draw,reset,warm(gl:THREE.WebGLRenderer){if(level!=='off')void gl.compileAsync(screen,ortho);},dispose(){
    reset();uniforms.image.value?.dispose();uniforms.image.value=null;
    quad.geometry.dispose();material.dispose();
  }};
}
