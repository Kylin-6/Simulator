import {touch} from '../mobile/device';
import {advance,type ShowClock} from './showMotion';
import {Suspense,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {Html,useGLTF} from '@react-three/drei';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as THREE from 'three';
import type {RobotHardware,TeamId} from '../types';
import {PreviewBoundary,PreviewModel,useReducedMotion} from '../RobotPreview';
import {HEAVY_CONCEPT} from '../heavyConcept';
import {HeavyPreview} from '../HeavyPreview';

// Keep the same WebGL scene and interpolate its lens between layouts.
function Lens({wide,reduced,model,studio}:{studio?:ShowClock;wide:boolean;reduced:boolean;model:RobotHardware}){
  const {camera,size,invalidate,gl}=useThree();
  // The model picker grows when a seat offers skins, team controls or both.
  // Frame the unobstructed part of the stage, including at large UI scales.
  const space=useRef({center:.44,height:.46});
  useLayoutEffect(()=>{
    if(wide||studio)return;
    const bay=gl.domElement.closest('.bay-prepare');
    const title=bay?.querySelector<HTMLElement>('.bay-unit-title');
    const controls=bay?.querySelector<HTMLElement>('.bay-console');
    const picker=bay?.querySelector<HTMLElement>('.bay-side-picker');
    if(!title||!controls||!picker)return;
    const measure=()=>{
      const top=title.offsetHeight?title.offsetTop+title.offsetHeight:picker.getBoundingClientRect().bottom;
      const bottom=controls.offsetTop;
      space.current={center:(top+bottom)/(2*size.height),height:Math.max(.15,(bottom-top)/size.height)};
      invalidate();
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(title);observer.observe(controls);observer.observe(picker);
    return()=>observer.disconnect();
  },[wide,studio,gl,size,invalidate]);
  const blend=useRef(wide?1:0),intro=useRef(reduced?1:0);
  useLayoutEffect(()=>{invalidate();},[wide,reduced,size,invalidate]);
  useFrame((_,delta)=>{
    const dt=Math.min(delta,.05),target=wide?1:0;
    const w=reduced?target:THREE.MathUtils.damp(blend.current,target,7.6,dt);
    blend.current=Math.abs(target-w)<.001?target:w;
    intro.current=reduced?1:Math.min(1,intro.current+dt/1.15);
    const start=(1-intro.current)**3;
    const cam=camera as THREE.PerspectiveCamera;
    const aspect=size.width/size.height;
    if(studio){
      cam.zoom=studio.zoom;cam.clearViewOffset();
      const shift=studio.focusY??0;
      cam.position.set(0,(model.drone_count?3.55:1.65)+shift,Math.max(model.leg_type?5.5:4.5,5.2/aspect));
      cam.lookAt(0,(model.leg_type?1:.72)+shift,0);
      return;
    }
    const portrait=size.width<=810&&aspect<1.15;
    // Position the optical centre over the machine, away from the controls.
    const tall=model.leg_type||model.role==='aerial';
    const home=Math.max(tall?4.96:4.25,(tall?6.9:6.35)/aspect);
    const balance=model.slot===305;
    const ready=Math.max(6.5,(balance?3.28:2.94)/space.current.height,(portrait?5.3:10.3)/aspect);
    // The extended legs and the tall camera mast occupy more of the upper half.
    const bias=balance?0:model.leg_type?.1:model.role==='aerial'?.075:.02;
    const offset=.5-space.current.center+bias*6.6/ready;
    const z=THREE.MathUtils.lerp(ready,portrait?Math.max(8.2,5.3/aspect):home,w);
    const height=model.leg_type ? .87 : .69;
    cam.position.set(-1.5*start,(model.drone_count?3.55:1.68)+.7*start,z+1.55*start);
    cam.lookAt(0,height,0);
    cam.setViewOffset(size.width,size.height,portrait?0:-size.width*.185*w,
      size.height*THREE.MathUtils.lerp(offset,portrait?.22:.045,w),size.width,size.height);
    if(blend.current!==target||start>0)invalidate();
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
    scene.environmentIntensity=.44;
    return()=>{scene.environment=null;lighting.dispose();};
  },[gl,scene]);
  useEffect(()=>()=>deck.dispose(),[deck]);
  return <>
    <hemisphereLight args={['#d7e6fb','#7042bc',1.35]}/>
    <directionalLight color="#fff5eb" position={[-2,4,3]} intensity={2.7} castShadow
      shadow-mapSize={[1024,1024]} shadow-camera-left={-1.65} shadow-camera-right={1.65}
      shadow-camera-top={1.9} shadow-camera-bottom={-1.9} shadow-bias={-.0003}/>
    <directionalLight color="#cebaff" position={[2.2,2,-3]} intensity={9}/>
    <pointLight position={[-1.25,1.5,-1]} color="#966aff" intensity={14} distance={6}/>
    <pointLight position={[1.25,.3,.35]} color={team==='red'?'#ff4a49':'#339aff'} intensity={2.7} distance={4}/>
    <mesh rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[3.55,3.55]}/>
      <meshBasicMaterial map={deck} transparent toneMapped={false} depthWrite={false}/>
    </mesh>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,.002,0]} receiveShadow renderOrder={1}>
      <planeGeometry args={[4,4]}/><shadowMaterial transparent opacity={.65} depthWrite={false}/>
    </mesh>
  </>;
}

// Run after the joint samplers. Save the hit in the moving mesh's own
// frame so rotating the turntable or scrubbing never loses that point.
function DetailLens({clock}:{clock:ShowClock}){
  const target=useMemo(()=>new THREE.Vector3(),[]),direction=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera})=>{
    if(!clock.detail)return;
    const {node,point}=clock.detail;
    node.localToWorld(target.copy(point));
    target.y+=clock.focusY??0;
    const distance=camera.position.z;
    camera.position.copy(target).addScaledVector(camera.getWorldDirection(direction),-distance);
    camera.lookAt(target);
  });
  return null;
}

function Machine({model,team,slot,reduced,onInspect,clock}:{clock?:ShowClock;model:RobotHardware;team:TeamId;slot:number;reduced:boolean;onInspect:()=>void}){
  const rig=useRef<THREE.Group>(null),playhead=useRef(0);
  const {gl,invalidate}=useThree();
  const angle=useRef(model.drone_count?-.43:-2.31),age=useRef(0),manual=useRef(false);
  useFrame((_,dt)=>{
    if(clock)advance(clock,dt);
  },-1);
  const scale=model.role==='aerial' ? .78 : model.role==='sentry' ? 1.09 : 1;
  useFrame((_,delta)=>{
    if(!rig.current)return;
    age.current+=Math.min(.05,delta);
    const ease=reduced||manual.current?0:Math.max(0,1-age.current/.92)**3;
    const drift=reduced||manual.current?0:Math.sin(age.current*.45)*.16;
    rig.current.rotation.y=angle.current+drift-.86*ease;
    rig.current.scale.setScalar(scale*(1-.12*ease));
  });
  useEffect(()=>{
    if(clock)clock.invalidate=invalidate;
    invalidate();if(clock?!clock.playing:reduced)return;
    const timer=window.setInterval(()=>{if(!document.hidden)invalidate();},1000/(touch?18:30));
    return()=>clearInterval(timer);
  },[invalidate,reduced,clock,clock?.playing]);
  useEffect(()=>{
    const canvas=gl.domElement;
    let last:number|null=null,lastY=0;
    const down=(e:PointerEvent)=>{manual.current=true;angle.current=rig.current?.rotation.y??angle.current;last=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);};
    const move=(e:PointerEvent)=>{
      if(last===null||!rig.current)return;
      if(clock){
        clock.focusY=THREE.MathUtils.clamp((clock.focusY??0)+(e.clientY-lastY)*2.5/(canvas.clientHeight*clock.zoom),-.7,.9);
        lastY=e.clientY;
      }
      angle.current+=(e.clientX-last)*.009;last=e.clientX;invalidate();
    };
    const up=()=>{last=null;};
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('pointermove',move);
    canvas.addEventListener('lostpointercapture',up);
    return()=>{
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('lostpointercapture',up);
    };
  },[gl,invalidate,clock]);
  return <group ref={rig} rotation={[0,-2.31,0]} position={[0,.006,0]} onDoubleClick={event=>{
    if(!clock)return;
    event.stopPropagation();
    clock.detail={node:event.object,point:event.object.worldToLocal(event.point.clone())};
    clock.focusY=0;clock.zoom=3;
    clock.report(clock);invalidate();
  }} onClick={event=>{
    event.stopPropagation();
    if(event.nativeEvent.isTrusted&&event.button===0&&event.delta<=3)onInspect();
  }}>
    {model.asset===HEAVY_CONCEPT?<HeavyPreview team={team} demo={!!clock||!reduced} playing={!clock} clock={clock} playhead={clock??playhead} onStage={()=>{}}/>:
      <PreviewModel model={model} team={team} slot={slot} clock={clock} demo={!!clock||!reduced}/>}
  </group>;
}

export function Hangar({model,slot,team,wide,onInspect,clock}:{clock?:ShowClock;model:RobotHardware;slot:number;team:TeamId;wide:boolean;onInspect:()=>void}){
  const reduced=useReducedMotion();
  const [attempt,setAttempt]=useState(0);
  return <div className="bay-stage" aria-label={model.name+' · 拖动旋转机体'}>
    <PreviewBoundary key={attempt} onRetry={()=>{useGLTF.clear(model.asset);setAttempt(a=>a+1);}}>
      <Canvas frameloop="demand" shadows dpr={touch?1:[1,1.5]} camera={{fov:33,near:.05,far:45}} gl={{antialias:!touch,alpha:true}}>
        <Lens wide={wide} studio={clock} reduced={!!clock||reduced} model={model}/>
        <Studio team={team}/>
        <Suspense fallback={<Html center position={[0,.7,0]}><span className="bay-loading">装载机体…</span></Html>}>
          <Machine clock={clock} reduced={!!clock||reduced} key={model.asset+team+slot} model={model} slot={slot} team={team} onInspect={onInspect}/>
          {clock&&<DetailLens clock={clock}/>}
        </Suspense>
      </Canvas>
    </PreviewBoundary>
  </div>;
}
