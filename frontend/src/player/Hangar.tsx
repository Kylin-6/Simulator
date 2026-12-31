import {options} from './options';
import {touch} from '../mobile/device';
import {createStage,orbitCamera,type Stage} from './hangarView';
import {StageControls,stageHint} from './StageControls';
import {HangarLights} from './HangarLights';
import {HangarShadow} from './HangarShadow';
import {Backdrop} from './Identity';
import './hangarLights.css';
import {clipsFor,legMotion} from './showMotion';
import {bindStagePointer,partPicker} from './partDrag';
import {isCustomAsset} from '../customModels';
import {gimbals} from './formation';
import {Suspense,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {Html,useGLTF} from '@react-three/drei';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as THREE from 'three';
import type {RobotHardware,TeamId} from '../types';
import {PreviewBoundary,PreviewModel,useReducedMotion} from '../RobotPreview';
import {HEAVY_CONCEPT,robotAssetUrl} from '../heavyConcept';
import {HeavyPreview} from '../HeavyPreview';

// Keep a single camera when moving between the menu and the seat picker.
function Lens({wide,reduced,model,gallery,stage,opening}:{
  opening?:boolean;
  wide:boolean;reduced:boolean;model:RobotHardware;gallery:boolean;stage:Stage;
}){
  const {camera,size,invalidate,gl}=useThree();
  const flyIn=useRef(0);
  const space=useRef({center:.44,height:.46});
  useLayoutEffect(()=>{
    if(wide)return;
    const bay=gl.domElement.closest('.bay-prepare');
    const title=bay?.querySelector<HTMLElement>('.bay-unit-title');
    const controls=bay?.querySelector<HTMLElement>('.bay-console');
    const picker=bay?.querySelector<HTMLElement>('.bay-side-picker');
    const quick=bay?.querySelector<HTMLElement>('.bay-quick');
    if(!title||!controls||!picker||!quick)return;
    const measure=()=>{
      const top=title.offsetHeight?title.offsetTop+title.offsetHeight:picker.getBoundingClientRect().bottom;
      const bottom=controls.offsetTop-quick.offsetHeight-5;
      quick.style.top=bottom+'px';
      const stageBox=gl.domElement.closest<HTMLElement>('.bay-prepare');
      stageBox?.style.setProperty('--display-y',(top+bottom)/2+'px');
      stageBox?.style.setProperty('--display-size',Math.max(0,bottom-top)+'px');
      space.current={center:(top+bottom)/(2*size.height),height:Math.max(.12,(bottom-top)/size.height)};
      invalidate();
    };
    measure();
    const observer=new ResizeObserver(measure);
    for(const el of [title,controls,picker,quick])observer.observe(el);
    return()=>observer.disconnect();
  },[wide,gl,size,invalidate]);
  const blend=useRef(wide?1:0);
  const eye=useMemo(()=>({yaw:stage.yaw,pitch:stage.pitch,zoom:1,bench:0,center:new THREE.Vector3()}),[stage]);
  useLayoutEffect(()=>{
    stage.invalidate=invalidate;
    invalidate();
    const canvas=gl.domElement;
    const span=()=>canvas.clientHeight*(wide?1:space.current.height);
    const unbind=bindStagePointer(canvas,camera,stage,span,(dx,dy)=>{
      if(stage.preset){stage.yaw=eye.yaw;stage.pitch=eye.pitch;}
      stage.orbit(dx,dy,span());
    },{wide,gallery,reduced});
    const picker=wide?null:canvas.closest('.bay-prepare')?.querySelector<HTMLElement>('.bay-picker');
    const wheel=(e:WheelEvent)=>{
      if(e.ctrlKey||e.metaKey||e.altKey||!e.deltaY)return;
      e.preventDefault();
      const delta=e.deltaY*(e.deltaMode?30:1);
      stage.magnify(stage.zoom*Math.exp(-delta*.0018));
    };
    if(gallery||!wide)canvas.addEventListener('wheel',wheel,{passive:false});
    picker?.addEventListener('wheel',wheel,{passive:false});
    return()=>{
      unbind();
      canvas.removeEventListener('wheel',wheel);
      picker?.removeEventListener('wheel',wheel);
    };
  },[stage,wide,gallery,eye,gl,camera,invalidate,reduced]);

  // Sample before joints. The camera runs after them so a picked point follows
  // the moving mesh, even while dragging the pose and changing the view.
  useFrame((_,dt)=>{
    if(stage.pose.update(dt))invalidate();
    stage.readout();
  },-1);
  useFrame((_,delta)=>{
    const dt=Math.min(delta,.06);
    const ease=(from:number,to:number,rate=16)=>{
      if(reduced||Math.abs(to-from)<.001)return to;
      invalidate();
      return THREE.MathUtils.damp(from,to,rate,dt);
    };
    const w=blend.current=ease(blend.current,wide?1:0,9);
    const cam=camera as THREE.PerspectiveCamera;
    const aspect=size.width/size.height;
    const portrait=size.width<=810&&aspect<1.15;
    const tall=model.leg_type||model.role==='aerial';
    const home=Math.max(tall?5.15:4.45,(tall?6.9:6.35)/aspect);
    const ready=Math.max(6.5,(model.slot===305?3.34:3.02)/space.current.height,(portrait?5.3:10.3)/aspect);
    const distance=gallery?Math.max(tall?5:4.25,5.12/aspect)
      :THREE.MathUtils.lerp(ready,portrait?Math.max(8.2,6.2/aspect):home,w);
    const height=model.leg_type?.85:model.drone_count?.59:.69;
    // Keep the floor in the shot as the wheels leave it. Orbit still pivots
    // around the same point for any given pose, regardless of drag direction.
    const clock=stage.pose.clock;
    const rise=model.leg_type&&(clock.held?.['轮腿伸缩']!==undefined||['普通跳','大跳','登阶','轮腿伸缩'].includes(clock.action))
      ?Math.max(0,legMotion(model,clock).lift):0;
    const target=eye.center.set(0,height+rise,0);
    eye.bench=ease(eye.bench,clock.action==='四级兑矿'?1:0,10);
    target.x+=.27*eye.bench*Math.cos(stage.rotation);
    target.z-=.27*eye.bench*Math.sin(stage.rotation);
    target.y+=.03*eye.bench;
    if(stage.detail){
      const {node,point}=stage.detail;
      node.localToWorld(target.copy(point));
    }
    eye.yaw=stage.preset?ease(eye.yaw,stage.yaw):stage.yaw;
    eye.pitch=stage.preset?ease(eye.pitch,stage.pitch):stage.pitch;
    eye.zoom=ease(eye.zoom,stage.zoom);
    if(opening)flyIn.current=Math.min(1,flyIn.current+dt/2.65);
    const arc=opening?(1-flyIn.current)**2:0;
    orbitCamera(cam,target,distance+(stage.detail?0:rise*2)+arc*.82,eye.yaw-arc*1.35,eye.pitch+arc*.21);
    cam.zoom=eye.zoom;
    if(gallery)cam.clearViewOffset();
    else cam.setViewOffset(size.width,size.height,-size.width*(portrait?.12:.185)*w,
      size.height*THREE.MathUtils.lerp(.5-space.current.center,portrait?.22:.045,w),size.width,size.height);
  });
  return null;
}

// A feathered contact surface. Keep the studio transparent so the same
// orbital artwork can carry across the menu, loading screen and walk-on.
function platform(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d')!;
  c.translate(512,512);
  const g=c.createRadialGradient(0,0,0,0,0,512);
  g.addColorStop(0,'#050315');g.addColorStop(.31,'#0f072de8');
  g.addColorStop(.59,'#6132b272');g.addColorStop(.76,'#9d76ff25');g.addColorStop(1,'#753fff00');
  c.fillStyle=g;c.fillRect(-512,-512,1024,1024);
  for(const r of [299,305,349,384,390]){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);
    c.strokeStyle=r===349?'#e2d4ffaf':'#d5bfff45';
    c.lineWidth=r===349?2:1;
    c.setLineDash(r===384?[60,32]:[]);c.stroke();
  }
  for(let i=0;i<180;i++){
    c.rotate(Math.PI/90);
    c.fillStyle=i%15===0?'#f4edff':'#d9beff94';
    c.fillRect(-1,354,2,i%15===0?24:8);
    if(i%30===0){c.fillStyle='#afff00';c.fillRect(2,383,41,4);}
  }
  const t=new THREE.CanvasTexture(canvas);t.anisotropy=8;t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

function Studio({team}:{team:TeamId}){
  const deck=useMemo(platform,[]);
  const {gl,scene}=useThree();
  useLayoutEffect(()=>{
    const room=new RoomEnvironment(),generator=new THREE.PMREMGenerator(gl);
    const lighting=generator.fromScene(room,.035,.1,100,{size:touch?64:256});
    room.dispose();generator.dispose();
    scene.environment=lighting.texture;
    scene.environmentIntensity=.78;
    return()=>{scene.environment=null;lighting.dispose();};
  },[gl,scene]);
  useEffect(()=>()=>deck.dispose(),[deck]);
  return <>
    <hemisphereLight args={['#d7e6fb','#7042bc',.86]}/>
    <directionalLight color="#fff5eb" position={[-2,4,3]} intensity={5.25} castShadow
      shadow-mapSize={[1024,1024]} shadow-camera-left={-1.65} shadow-camera-right={1.65}
      shadow-camera-top={2.1} shadow-camera-bottom={-1.6} shadow-camera-near={2} shadow-camera-far={9}
      shadow-bias={-.00012} shadow-normalBias={.002}/>
    <directionalLight color="#cebaff" position={[2.2,1.6,-3]} intensity={4.4}/>
    <directionalLight color="#d3e4ff" position={[1,-3,2]} intensity={.52}/>
    <pointLight position={[-1.25,1.5,-1]} color="#966aff" intensity={5.5} distance={6}/>
    <pointLight position={[1.65,.54,.35]} color={team==='red'?'#ff4a49':'#339aff'} intensity={1.5} distance={4}/>
    <mesh rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[3.55,3.55]}/>
      <meshBasicMaterial map={deck} transparent toneMapped={false} depthWrite={false}/>
    </mesh>
  </>;
}

function Machine({model,team,slot,reduced,onInspect,stage}:{
  model:RobotHardware;team:TeamId;slot:number;reduced:boolean;onInspect:()=>void;stage:Stage;
}){
  const rig=useRef<THREE.Group>(null),age=useRef(0);
  const scale=model.role==='aerial'?.78:model.role==='sentry'?1.09:1;
  const clock=stage.pose.clock;
  useLayoutEffect(()=>{stage.inspect=onInspect;},[stage,onInspect]);
  useLayoutEffect(()=>{
    stage.pick=partPicker(rig.current!,stage.clips);
    return()=>{stage.pick=undefined;};
  },[stage]);
  useFrame(({invalidate},dt)=>{
    if(!rig.current)return;
    age.current=reduced||!stage.preset?1:Math.min(1,age.current+Math.min(.06,dt)/.38);
    const enter=(1-age.current)**3;
    rig.current.scale.setScalar(scale*(1-.07*enter));
    rig.current.rotation.y=stage.rotation-.18*enter;
    if(enter)invalidate();
  },-1);
  return <><group ref={rig} rotation={[0,stage.rotation,0]} position={[0,.006,0]}>
    {model.asset===HEAVY_CONCEPT?<HeavyPreview team={team} demo playing={false} clock={clock} playhead={clock} onStage={()=>{}}/>:
      <PreviewModel model={model} team={team} slot={slot} clock={clock} stage={stage} reduced={reduced} demo/>}
  </group><HangarShadow rig={rig} model={model}/></>;
}

function FirstFrame({onDraw}:{onDraw:()=>void}){
  const frames=useRef(0);
  useFrame(({gl,invalidate})=>{
    if(gl.getContext().isContextLost())return;
    if(++frames.current===1)invalidate();
    else if(frames.current===2)onDraw();
  });
  return null;
}

function FlightLines({exitDuration}:{exitDuration:number}){
  const exit=useRef(0);
  const rig=useRef<THREE.Group>(null),age=useRef(0);
  useFrame(({invalidate},delta)=>{
    const t=age.current+=Math.min(delta,.06),root=rig.current!;
    const rise=1-(1-Math.min(1,t/1.45))**3;
    if(exitDuration)exit.current=Math.min(1,exit.current+delta*1000/exitDuration);
    const fold=exit.current**2;
    root.scale.setScalar((.48+.52*rise)*(1-.91*fold));
    root.position.y=.68*(1-fold);
    root.rotation.y=t*.32;
    root.children.forEach((axis,i)=>{
      axis.rotation.x=((i-1)*(.48+.14*Math.sin(t*1.3))+.1)*(1-fold);
      axis.children[0].rotation.z=(i===1?-1:1)*(t*(1.15+i*.38)+i*2.1);
    });
    invalidate();
  });
  return <group ref={rig} position={[0,.68,0]}>
    {[1.03,1.16,1.31].map((radius,i)=><group key={radius}>
      <group rotation={[Math.PI/2,0,0]}>
        <mesh><ringGeometry args={[radius-.002,radius,160]}/>
          <meshBasicMaterial color="#c4b0ff" transparent opacity={.55} side={THREE.DoubleSide} depthWrite={false} toneMapped={false}/>
        </mesh>
        <mesh><ringGeometry args={[radius-.009,radius,80,1,-1.3,1.3]}/>
          <meshBasicMaterial color={i===1?'#afff00':'#eadfff'} side={THREE.DoubleSide} toneMapped={false}/>
        </mesh>
        <mesh position={[radius,0,0]}><octahedronGeometry args={[.034]}/>
          <meshBasicMaterial color="#eaffc8" toneMapped={false}/>
        </mesh>
      </group>
    </group>)}
  </group>;
}

export function Hangar({model,slot,team,wide,onInspect,gallery=false,children,onDraw,opening,onFailure,exitDuration=0}:{
  exitDuration?:number;
  onDraw?:()=>void;opening?:boolean;onFailure?:()=>void;
  model:RobotHardware;slot:number;team:TeamId;wide:boolean;onInspect:()=>void;gallery?:boolean;children?:ReactNode;
}){
  const reduced=useReducedMotion();
  const [attempt,setAttempt]=useState(0);
  const heads=gimbals[model.slot];
  const chassis=heads&&model.asset===heads.alternate?heads.base:model.asset;
  const stage=useMemo(()=>createStage(!!model.drone_count,
    isCustomAsset(model.asset)?[]:clipsFor(model)),[chassis,model.slot,model.drone_count,team,slot,wide,gallery,attempt]);
  useLayoutEffect(()=>{
    if(stage.detail){stage.detail=undefined;stage.magnify(1);}
  },[model.asset,stage]);
  const scene=<div className="bay-stage" aria-label={model.name+' · '+stageHint(!!stage.clips.length&&(!touch||!wide||gallery))}>
    {gallery?<Backdrop/>:wide&&<div className="bay-orbit" key={team+slot+model.asset} aria-hidden="true"><i/><i/></div>}
    <PreviewBoundary key={attempt} onFailure={onFailure} onRetry={()=>{useGLTF.clear(robotAssetUrl(model.asset));setAttempt(a=>a+1);}}>
      <Canvas frameloop="demand" shadows dpr={touch?window.devicePixelRatio:[1,1.5]} camera={{fov:33,near:.05,far:45}} gl={{antialias:!touch||options.quality==='high',alpha:true}}>
        <Studio team={team}/>
        <Suspense fallback={<Html center position={[0,.7,0]}><span className="bay-loading">装载机体…</span></Html>}>
          <Machine stage={stage} reduced={reduced} key={chassis+team+slot} model={model} slot={slot} team={team} onInspect={onInspect}/>
          {onDraw&&<FirstFrame onDraw={onDraw}/>}
          {opening&&<FlightLines exitDuration={exitDuration}/>}
          <HangarLights stage={stage} reduced={reduced}/>
        </Suspense>
        <Lens opening={opening} stage={stage} wide={wide} gallery={gallery} reduced={reduced} model={model}/>
      </Canvas>
    </PreviewBoundary>
  </div>;
  if(gallery)return <StageControls model={model} stage={stage} reduced={reduced} gallery>{scene}{children}</StageControls>;
  return <>{scene}{!wide&&<StageControls model={model} stage={stage} reduced={reduced} gallery={false}/>}</>;
}
