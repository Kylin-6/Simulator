import * as THREE from 'three';
import type {Frame,Robot} from './types';

export type StationCamera='hangar'|'wall'|'map'|'deck'|'launcher';
export type HangarGimbal={yaw:number;pitch:number;mode:StationCamera;team?:Robot['team'];side?:number;views?:{yaw:number;pitch:number}[];indicator?:SVGGElement|null;dartCamera?:import('./dartCamera').DartCamera};
export const sideNames=['进攻侧','外场侧','防守侧'] as const;
export function sideAngles(side:number,g?:HangarGimbal){
  const pose=side===(g?.side??0)?g:g?.views?.[side];
  return {pan:(side===1?0:-.55)+(pose?.yaw??0),pitch:pose?.pitch??-.17};
}
export function mastAngles(g?:HangarGimbal){
  return {pan:g?.yaw??0,pitch:g?.pitch??-.17};
}
export function cycleSide(g:HangarGimbal,step:number){
  const old=g.side??0;
  g.views??=[];
  g.views[old]={yaw:g.yaw,pitch:g.pitch};
  g.side=(old+step+3)%3;
  g.yaw=g.views[g.side]?.yaw??0;
  g.pitch=g.views[g.side]?.pitch??-.17;
  return g.side;
}
export const fleetDown=(r:Robot)=>!!r.drones?.length&&r.drones.every(d=>d.state==='down'||d.state==='disabled'||d.battery_wh<=0);
export const commandChannels=[1,2,3,4] as const;

// Keep the two sensor sizes on the GPU between exposures and camera cuts.
// Each aircraft occupies one quadrant, independent of canvas size and device DPR.
const GIMBAL={width:1280,height:720,fps:30};
const DRONE={width:192,height:108,fps:15};
function createVideo(gl:THREE.WebGLRenderer){
  const hdr=gl.extensions.has('EXT_color_buffer_half_float')||gl.extensions.has('EXT_color_buffer_float');
  const type=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
  const gimbal=new THREE.WebGLRenderTarget(GIMBAL.width,GIMBAL.height,{type});
  const drones=new THREE.WebGLRenderTarget(2*DRONE.width,2*DRONE.height,{type});
  const fit=new THREE.Vector2();
  const material=new THREE.ShaderMaterial({
    uniforms:{picture:{value:gimbal.texture},wall:{value:false},fit:{value:fit}},
    depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      uniform sampler2D picture;
      uniform bool wall;
      uniform vec2 fit;
      varying vec2 vUv;
      void main(){
        // Fit each 16:9 lens inside its own HUD cell without sampling its neighbours.
        float grid=wall?2.:1.;
        vec2 cell=vUv*grid;
        vec2 p=(fract(cell)-.5)*fit+.5;
        if(any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)))){
          gl_FragColor=vec4(0.,0.,0.,1.);
          return;
        }
        vec2 inset=.5*grid/vec2(textureSize(picture,0));
        vec2 uv=(floor(cell)+clamp(p,inset,1.-inset))/grid;
        gl_FragColor=vec4(texture2D(picture,uv).rgb,1.);
        #include <tonemapping_fragment>
        if(wall)gl_FragColor.rgb=vec3(dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722)));
        #include <colorspace_fragment>
      }
    `
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  const screen=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  screen.add(quad);
  return {
    gimbal,drones,warmed:false,
    show(w:number,h:number,wall:boolean){
      const target=wall?drones:gimbal;
      const ratio=Math.max(1,w)/Math.max(1,h)*target.height/target.width;
      fit.set(Math.max(1,ratio),Math.max(1,1/ratio));
      material.uniforms.picture.value=target.texture;
      material.uniforms.wall.value=wall;
      gl.render(screen,camera);
    },
    dispose(){gimbal.dispose();drones.dispose();material.dispose();quad.geometry.dispose();}
  };
}

// Track the interpolated airframe with a stabilized camera. Legacy replays
// have no angular rates and use course over ground for heading.
export class CommandView{
  private video?:ReturnType<typeof createVideo>;
  private source='';
  private nextFrame=0;
  dispose(){
    this.video?.dispose();
    this.video=undefined;
    this.source='';
  }
  private eyes=commandChannels.map(()=>new THREE.PerspectiveCamera(78,1,.01,160));
  private lens=new THREE.PerspectiveCamera(78,1,.01,160);
  private deck=new THREE.PerspectiveCamera(52,1,.006,160);
  private launcher=new THREE.PerspectiveCamera(76,1,.006,160);
  private aim=new THREE.Vector3();
  private deckWide=0;
  private bearings=new Map<string,number>();
  private last=0;
  private objects=new Map<string,THREE.Object3D>();
  private flashLevels=new Map<THREE.PointLight,number>();
  private object(scene:THREE.Scene,name:string){
    const current=this.objects.get(name);
    if(current?.parent)return current;
    const object=scene.getObjectByName(name);
    if(object)this.objects.set(name,object);
    return object;
  }
  private top=new THREE.OrthographicCamera(-1,1,1,-1,.1,160);

  // The tutorial's camera can approach this lens before the first video exposure.
  hangarLens(frame:Frame,hangar:Robot,gimbal?:HangarGimbal){
    const bay=frame.court.hangars?.[hangar.team];
    const eye=this.lens,side=gimbal?.side??0;
    const mast=hangar.model_slot===2764;
    const mount=bay?bay.yaw+(mast?0:(side-1)*Math.PI/2):(hangar.team==='red'?0:Math.PI);
    const {pan,pitch}=mast?mastAngles(gimbal):bay?sideAngles(side,gimbal):{pan:gimbal?.yaw??0,pitch:gimbal?.pitch??-.24};
    if(bay){
      // Keep the deployed optical centre while the folding mast is parked.
      if(mast){
        eye.position.set(bay.x-frame.court.width/2-.0095*Math.cos(bay.yaw),bay.z+.287,
          bay.y-frame.court.height/2-.0095*Math.sin(bay.yaw));
      }else eye.position.set(bay.x-frame.court.width/2+.208*Math.cos(mount),bay.z+.156,
        bay.y-frame.court.height/2+.208*Math.sin(mount));
    }else{
      eye.position.set(hangar.x-frame.court.width/2,Math.max(...hangar.drones!.map(d=>d.dock[2]))+hangar.radius,
        hangar.y-frame.court.height/2);
    }
    gimbal?.indicator?.setAttribute('transform','rotate('+(-pan*180/Math.PI)+' 48 48)');
    eye.rotation.set(pitch,-Math.PI/2-mount-pan,0,'YXZ');
    eye.aspect=GIMBAL.width/GIMBAL.height;
    eye.updateProjectionMatrix();
    return eye;
  }

  outgoingLens(gimbal?:HangarGimbal){
    return gimbal?.mode==='deck'?this.deck:gimbal?.mode==='launcher'?this.launcher:this.lens;
  }

  draw(gl:THREE.WebGLRenderer,scene:THREE.Scene,frame:Frame,hangar:Robot,w:number,h:number,gimbal?:HangarGimbal){
    const now=performance.now();
    // All exposures see one physics instant. Only prepare the scene when
    // a feed really captures, before any contact body or map mask is hidden.
    const auto=scene.matrixWorldAutoUpdate;
    try{
      gimbal?.dartCamera?.draw(gl,scene,frame,hangar,now,()=>{
        if(!scene.matrixWorldAutoUpdate)return;
        scene.updateMatrixWorld();
        scene.matrixWorldAutoUpdate=false;
      });
      this.drawStation(gl,scene,frame,hangar,w,h,now,gimbal);
    }finally{
      scene.matrixWorldAutoUpdate=auto;
    }
  }
  private drawStation(gl:THREE.WebGLRenderer,scene:THREE.Scene,frame:Frame,hangar:Robot,w:number,h:number,now:number,gimbal?:HangarGimbal){
    const mode=gimbal?.mode??'hangar';
    const map=mode==='map',wall=mode==='wall'&&!fleetDown(hangar);
    const darts=frame.darts?.[hangar.team];
    const station=mode==='launcher'&&darts&&darts.phase!=='disabled'&&!hangar.red_card
      ?this.object(scene,'DartStation_'+hangar.team):undefined;
    if(station&&darts){
      // Cut between two clear sightlines. Flying a lens through the gate
      // would put it inside the housing during the opening sequence.
      this.source='';
      const inside=darts.gate>=.5;
      const cam=this.launcher;
      if(inside){
        cam.position.set(-.206,.41,.421);
        this.aim.set(-.24,.467,0);
      }else{
        cam.position.set(3.12,1.17,.34);
        this.aim.set(.3,.85,0);
      }
      station.localToWorld(cam.position);
      cam.lookAt(station.localToWorld(this.aim));
      cam.aspect=Math.max(1,w)/Math.max(1,h);
      const half=(inside?44.5:25)*Math.PI/180;
      cam.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(half)*Math.max(1,1.45/cam.aspect)));
      cam.updateProjectionMatrix();
      const exposure=gl.toneMappingExposure;
      if(inside)gl.toneMappingExposure=exposure*1.35;
      try{gl.render(scene,cam);}finally{gl.toneMappingExposure=exposure;}
      return;
    }
    const video=map||(mode==='deck'&&frame.court.hangars?.[hangar.team])?null:(this.video??=createVideo(gl));
    if(video){
      const source=hangar.team+':'+(wall?'wall':hangar.model_slot===2764?'mast':gimbal?.side??0);
      const period=1000/(wall?DRONE.fps:GIMBAL.fps);
      // Keep the sampling clock in phase across uneven display refreshes. A
      // camera cut always gets a new exposure, even inside the current period.
      if(source!==this.source){this.source=source;this.nextFrame=now;}
      if(now+.001<this.nextFrame){video.show(w,h,wall);return;}
      this.nextFrame+=(1+Math.floor((now+.001-this.nextFrame)/period))*period;
    }else this.source='';
    const dt=Math.min(wall ? .1 : .05,(now-this.last)/1000);
    this.last=now;
    const hidden:THREE.Object3D[]=[];
    const hide=(id:string)=>{
      const obj=this.object(scene,id);
      if(obj?.visible){obj.visible=false;hidden.push(obj);}
    };
    if(map){
      // Removing the flash lights changes NUM_POINT_LIGHTS and recompiles
      // every lit material on the first map cut. Keep the light slots, but
      // reveal neither the particle positions nor the light from a hit.
      const effects=this.object(scene,'command-effects');
      if(effects)for(const child of effects.children){
        if(!child.visible)continue;
        if(child instanceof THREE.PointLight){
          this.flashLevels.set(child,child.intensity);
          child.intensity=0;
        }else{
          child.visible=false;
          hidden.push(child);
        }
      }
      for(const r of frame.robots)if(r.team!==hangar.team){
        hide('robot:'+r.id);
        r.drones?.forEach(d=>hide(d.id));
      }
    }
    if(!map&&!wall&&mode!=='deck'&&hangar.model_slot!==2764)hide('Gimbal-'+hangar.team+'-'+(gimbal?.side??0));
    const previous=video?gl.getRenderTarget():null;
    try{
      if(video){
        const target=wall?video.drones:video.gimbal;
        target.viewport.set(0,0,target.width,target.height);
        target.scissorTest=false;
        gl.setRenderTarget(target);
        // CourtScene prewarms the canvas shaders. The video target uses linear
        // output, so compile its variants too once the match models are mounted.
        if(!video.warmed&&this.object(scene,'robot:'+hangar.id)){
          video.warmed=true;
          // Submit the linear variants without polling transient materials
          // after a switch away from the command station.
          gl.compile(scene,this.lens);
        }
      }
      this.render(gl,scene,frame,hangar,w,h,gimbal,map,wall,dt);
    }finally{
      if(video)gl.setRenderTarget(previous);
      for(const obj of hidden)obj.visible=true;
      if(map){
        for(const [flash,level] of this.flashLevels)flash.intensity=level;
        this.flashLevels.clear();
      }
    }
    video?.show(w,h,wall);
  }
  private render(gl:THREE.WebGLRenderer,scene:THREE.Scene,frame:Frame,hangar:Robot,w:number,h:number,
    gimbal:HangarGimbal|undefined,map:boolean,wall:boolean,dt:number){
    const height=Math.max(2,h);
    if(map){
      const scale=Math.min(w/frame.court.width,height/frame.court.height);
      const cam=this.top;
      cam.left=-w/2/scale;cam.right=-cam.left;
      cam.top=h/2/scale;cam.bottom=-cam.top;
      cam.position.set(0,32,0);
      cam.up.set(0,0,-1);
      cam.lookAt(0,0,0);
      cam.updateProjectionMatrix();
      gl.render(scene,cam);
      return;
    }
    const bay=frame.court.hangars?.[hangar.team];
    if(gimbal?.mode==='deck'&&bay){
      const cam=this.deck;
      const x=bay.x-frame.court.width/2,z=bay.y-frame.court.height/2;
      // Leave room above the aircraft for the scoreboard throughout the climb.
      // Ease back in after the aircraft clears the pad, or settles onto it.
      const wide=hangar.drones?.some(d=>d.flight_phase==='launch'||
        (d.state==='docked'&&d.flight_phase==='dispatch'&&(d.phase_until??0)-frame.time<1)||
        d.flight_phase==='align'||(d.flight_phase==='descend'&&d.z>d.dock[2]+.05));
      this.deckWide=THREE.MathUtils.damp(this.deckWide,wide?1:0,wide?4:2.5,dt);
      const scale=hangar.model_slot===2764
        ?Math.max(1,1.5*h/w)*(1.45+2.1*this.deckWide)
        :Math.max(1,1.3*h/w)*(1+.56*this.deckWide);
      const azimuth=bay.yaw+.32;
      cam.position.set(x+.36*scale*Math.cos(azimuth),bay.z+.18+.42*scale,z+.36*scale*Math.sin(azimuth));
      cam.lookAt(x,bay.z+.166+.175*this.deckWide,z);
      cam.aspect=w/h;
      cam.updateProjectionMatrix();
      gl.render(scene,cam);
      return;
    }
    if(!wall){
      gl.render(scene,this.hangarLens(frame,hangar,gimbal));
      return;
    }
    const target=this.video!.drones;
    const {width,height:half}=DRONE;
    gl.clear();
    target.scissorTest=true;
    // All four lenses see one physics instant. Update world matrices once.
    const auto=scene.matrixWorldAutoUpdate;
    try{
      if(auto)scene.updateMatrixWorld();
      scene.matrixWorldAutoUpdate=false;
      for(const channel of commandChannels){
        const d=hangar.drones?.find(item=>item.index===channel);
        if(!d||d.state!=='flying'||d.battery_wh<=0)continue;
        const body=this.object(scene,d.id);
        if(!body?.visible)continue;
        const i=channel-1,eye=this.eyes[i];
        const speed=Math.hypot(d.vx,d.vy);
        const home=hangar.team==='red'?0:Math.PI;
        const q=body.quaternion;
        const course=d.angular_velocity?Math.atan2(2*(q.x*q.z-q.w*q.y),1-2*(q.y*q.y+q.z*q.z)):
          speed>.7?Math.atan2(d.vy,d.vx):home;
        const prev=this.bearings.get(d.id);
        let yaw=prev??course;
        if(d.angular_velocity||speed>.7){
          // Take the shortest arc through ±π. Ignore hover jitter and rate-limit rebounds.
          const delta=Math.atan2(Math.sin(course-yaw),Math.cos(course-yaw));
          yaw+=THREE.MathUtils.clamp(delta*(1-Math.exp(-3*dt)),-1.4*dt,1.4*dt);
        }
        this.bearings.set(d.id,yaw);
        // The body already follows interpolated physics. A second position
        // filter leaves the lens trailing through obstacles after a rebound.
        eye.position.copy(body.position);
        eye.rotation.set(-.24,-Math.PI/2-yaw,0,'YXZ');
        eye.aspect=width/half;
        eye.updateProjectionMatrix();
        const x=(i%2)*width,y=i<2?half:0;
        // Render-target rectangles use physical pixels. Renderer viewport
        // setters would multiply these dimensions by the display pixel ratio.
        target.viewport.set(x,y,width,half);
        target.scissor.copy(target.viewport);
        gl.setRenderTarget(target);
        body.visible=false;
        try{gl.render(scene,eye);}finally{body.visible=true;}
      }
    }finally{
      scene.matrixWorldAutoUpdate=auto;
    }
  }
}
