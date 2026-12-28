import {installFeedLight} from './feedLight';
import {options} from './player/options';
import {touch,webBuild} from './mobile/device';
import {MobileFrames} from './mobile/frameBudget';
import {bindBalanceDrive} from './balancePitch';
import {bindLauncherRollers} from './robotRig';
import {bindDogleg} from './dogleg';
import {batchCoreMetal,batchDroneRotors,batchMatchJoints,batchMeasuredFloor,batchMobileHardware,batchRuneLamps,batchSidePlates,floorPadBatch,sortMatchSurfaces} from './matchBatches';
import {bindFoldingOmni} from './foldingOmni';
import {sentryFine} from './sentryYaw';
import {omniFeedAngle} from './rmCad';
import {bindStockMotion} from './stockMotion';
import {stockMast} from './stockGripper';
import {ResourceStation} from './ResourceStation';
import {SupplyTags} from './SupplyTags';
import {CommandView} from './commandView';
import {GhostCamera} from './ghostCamera';
import {DroneWake} from './droneWake';
import {HangarDeck,belowDeck,droneEnvelope,droneSeatOffset} from './HangarDeck';
import {FortressWarning} from './FortressWarning';
import {Component,Suspense,memo,useEffect,useLayoutEffect,useMemo,useRef,type MutableRefObject,type ReactNode} from 'react';
import {Canvas,useFrame,useThree,type ThreeEvent} from '@react-three/fiber';
import {OrbitControls,useGLTF,useTexture,Html} from '@react-three/drei';
import * as THREE from 'three';
import type {CameraMode,Drone,Frame,RenderFeed,Robot,TeamId} from './types';
import {frameSeason,is42} from './types';
import type {IntroSegment} from './intro';
import {TEAM_COLORS} from './types';
import {terrainHeight} from './terrain';
import {isJumpView,JumpApproach} from './jumpApproach';
import {Effects,pulse,shieldSurfaceFor} from './effects';
import {CombatText,MechanismHud,PickupHud,RobotHud,RuneBoard,RuneBurst,StructureHud,alignBillboards} from './hud';
import {chassisLighting,cloneForTeam,LED_COLORS,SHELL} from './teamMaterials';
import {Venue} from './venue';
import type {SoulAudio} from './media';
import {FPV_EYE_LIFT,beginSceneFrame,endSceneFrame,dampFactor,displayRate,feedAlpha,liveAlpha,robotWorld,chassisOrientation} from './world';
import {fpvResolutionScale} from './logistics';
import {bindGroundOptics,groundNear,rideLens,type GroundPose} from './groundOptics';
import {bindLensClearance} from './lensClearance';
import {lobScope,pilotAim,tdtSight,groundSight} from './scope';
import {bindTdtSightMask,tdtClearRadius} from './tdt';
import {useSightRenderer,SightRig} from './sight';
import {legRig,poseLegs,applyArmorNumber} from './robotRig';
import {bindBalanceFall} from './balanceFall';
import {plateLamp,mountReader} from './robotSignals';
import {bindHeavyConcept,HEAVY_CONCEPT,HEAVY_DUAL,heavyUnit,poseHeavyFrame} from './heavyConcept';
import {bindDualHeavy} from './dualHeavy';
import {runeActive,runeArmLight} from './runeLights';
import {useRobotScene,isCustomAsset} from './customModels';
import {batchStaticStructure} from './rigidMeshes';
import {bindRobotLod,fieldDetailNodes,preloadRobotLod,STEP_FIELD,STEP_OUTPOST} from './robotLod';
import {DART_ASSET,STATION_ASSET,createDartFleet,createDartStation,removeStaticDartStations} from './dartStations';
import {BASE_RECEIVER,bindDartDetector,restoreBaseCrown} from './baseCrown';
import {BASE_STICKER,DETECTOR_STICKER,installBaseStickers} from './baseStickers';
import {disposeDartFades,updateDartFlights} from './dartScene';
import {MapDetails,StructureDetails} from './fieldDetails';
import {createTechCore} from './techCore';
import {fieldFinish} from './fieldSurfaces';
import {CourtLighting,ArmourHalos,fieldLighting} from './courtLighting';

type Controls=React.ElementRef<typeof OrbitControls>;
// Default framing of the rulebook broadcast: elevated over the long side, field below the scoreboard.
// Every preset eye is 15 % higher than the previous framing: the field reads better from above.
const BROADCAST_EYE:[number,number,number]=[0,20.5,21.3],BROADCAST_TARGET:[number,number,number]=[0,0,-1.2];
// Broadcast uses the 42° lens of the rulebook stream; a pilot gets a 64° field of view
// (80° read as too wide: the field edge pulled the eye off the crosshair).
const BROADCAST_FOV=42,FPV_FOV=64;
// Ceilings are 15 % higher too: the broadcast preset and the first-person eye both look down on
// the field from further up.
const CINEMATIC_EYE=27.6,FOLLOW_EYE=4.4;
// The overhead camera leaves the top of the canvas to the broadcast plates: the field is framed at
// 80 % of the size that would just fit, so its far edge never sits under them.
const TOP_SCAN_SCALE=.8;
// Work camera: while the heavy's arm is mining or feeding a core, the driver watches the machine from
// behind its shoulder instead of from inside it — the gripper's relation to the core is the thing
// being judged, and that is impossible to read from the arm's own eye.
// The chase camera the 跟随 mode and the heavy's mining/feeding view share: this far behind the
// chassis heading, this high above the point of interest.
const FOLLOW_BACK=4;
// How fast the follower's bearing copies the turret. A gun that tracks a target sweeps tens of
// degrees a second even while the hull stands still; the spectator view is meant to read where it
// points, not to be dragged along with every slew, so the bearing is eased at this rate.
const FOLLOW_YAW_RATE=2.2;
// Drones are a fraction of a chassis: the chase eye sits closer and lower so the small body fills
// the frame instead of reading as a dot under a broadcast-wide shot.
const DRONE_FOLLOW_BACK=1.7,DRONE_FOLLOW_EYE=.9;
// Yaw of an engine body quaternion ([i,j,k,w], Z up), used when a drone is slow enough that its
// velocity says nothing about where its nose points.
const droneYaw=(q?:number[])=>{
  if(!q||q.length<4)return 0;
  const [x,y,z,w]=q;
  return Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z));
};
// The drone a hangar's follow camera rides: the one already airborne, else the next best body.
const leadDrone=(r?:Robot|null)=>r?.drones?.find(d=>d.state==='flying')??r?.drones?.find(d=>d.state==='docked')??r?.drones?.find(d=>d.state==='down')??r?.drones?.[0]??null;
const droneHangar=(id:string)=>/-d\d+$/.test(id)?id.slice(0,id.lastIndexOf('-d')):null;
function droneOnField(frame:Frame,id:string){
  for(const robot of frame.robots){
    const drone=robot.drones?.find(d=>d.id===id);
    if(drone)return {robot,drone};
  }
  return null;
}
const workEyeAt=new THREE.Vector3();
// Shared up axis for `setFromUnitVectors`, which only reads its arguments: the rune rigs rebuild
// their beams every frame, so allocating a fresh one there was pure garbage.
const Y_UP=new THREE.Vector3(0,1,0);
// A camera change eases over this long, so switching first person → follow → broadcast reads as one
// move instead of a cut.
const TRANSITION_S=.5;
// Pose of the selected rig, scoped to one scene and one draw.
const groundLenses=new WeakMap<MutableRefObject<RenderFeed>,GroundPose>();
const lensClearances=new WeakMap<MutableRefObject<RenderFeed>,ReturnType<typeof bindLensClearance>>();
// Stable tuples: a fresh array on every React render would make R3F resize the renderer each frame.
const BROADCAST_DPR:[number,number]=touch?[.9,1.35]:[1,1.2],FPV_DPR:[number,number]=touch?[1,1.5]:[.8,1];
// Adaptive resolution trades pixels for frames only when frames are genuinely too slow: below this
// frame time the field keeps its full device-pixel-ratio cap, and a step down never goes past
// `SLOW_FLOOR` of that cap. The thresholds are absolute wall-clock times so they mean the same on a
// 60 Hz and a 240 Hz panel.
const SLOW_FRAME_S=1/45,FAST_FRAME_S=1/70,SLOW_FLOOR=.75,FPV_TARGET=144;
// Zone tints are read every frame; parsing the palette strings there would be pure churn.
const ZONE_TINTS={red:new THREE.Color(TEAM_COLORS.red),blue:new THREE.Color(TEAM_COLORS.blue),neutral:new THREE.Color('#d4b57c')};
const point=(r:{x:number;y:number;z?:number},h=0,width=28,height=15)=>new THREE.Vector3(r.x-width/2,(r.z||0)+h,r.y-height/2);
const lastEyeRaw={y:0};
const yawDelta=(from:number,to:number)=>{const d=(to-from+Math.PI)%(Math.PI*2);return (d<0?d+Math.PI*2:d)-Math.PI;};
const colors={red:new THREE.Color(LED_COLORS.red),blue:new THREE.Color(LED_COLORS.blue)};
const toHeight=(frame:Frame,x:number,y:number)=>terrainHeight(frame.court,x,y);
// The diagnostics record republished every frame (see the `soulMotion` publisher in the director).
const soulMotion={alpha:1,alphaRaw:1,age:0,pace:null as number|null,aimYaw:0,aimPitch:0,corrYaw:0,cmdYaw:0,mode:'',eyeY:0,eyeRawY:0,  steerRuns:0,steerStep:0,frameNo:0,frame:null as import('./types').Frame|null};

// Structures are static scenery with a few named hinges, so they are merged by material as soon as
// they are cloned: the field and the two bases are most of the draw calls in a broadcast frame.
// The field map is left as loaded: its materials are restyled by name and carry baked contact shadows per material.
// Picked-up energy units are scenery too, and forty tiny parts each; they merge but keep their shadows.
const STRUCTURE_ASSET=/^\/assets\/(?:base-|outpost-|tech-core-|rune-)/,PROP_ASSET=/^\/assets\/energy-unit-/;
// The three sockets sit on #4449640; #4491234 raises the front seat.
// The real side plate's origin is the face centre. Fit its actual lowest
// point including the housing, instead of reusing the old 12 mm proxy.
function stepLowerArmour(root:THREE.Object3D){
  const lower=new THREE.Group();lower.name='StepLowerArmour';
  const vertex=new THREE.Vector3();
  for(const i of [0,1,2]){
    const mount=root.getObjectByName('LowerArmor_'+i);
    if(!mount)continue;
    let bottom=Infinity;
    for(const mesh of [...mount.children]){
      if(mesh.name.startsWith('WeakSpot')){mount.remove(mesh);continue;}
      if(!(mesh instanceof THREE.Mesh))continue;
      const p=mesh.geometry.getAttribute('position');
      mesh.updateMatrix();
      for(let j=0;j<p.count;j++)bottom=Math.min(bottom,vertex.fromBufferAttribute(p,j)
        .applyMatrix4(mesh.matrix).applyQuaternion(mount.quaternion).y);
    }
    if(Number.isFinite(bottom)){
      const seat=i===0?.281109:.278;
      mount.position.setY(0).setLength(.29924855495773437).setY(seat-bottom);
    }
    lower.add(mount);
  }
  lower.visible=false;
  return batchStaticStructure(lower);
}
function useAsset(url:string,team?:TeamId,part?:THREE.Object3D,originalBase?:THREE.Object3D){
  const scene=useRobotScene(url);
  const asset=useMemo(()=>{const clone=cloneForTeam(scene,team);
    if(url===STEP_FIELD){
      // Detach from this clone only. The structure renderers pose their own
      // team-tinted copies of these groups using the existing engine transforms.
      removeStaticDartStations(clone);
      for(const name of ['StepBase_red','StepBase_blue','StepOutpost_red','StepOutpost_blue'])clone.getObjectByName(name)?.removeFromParent();
    }
    if(url===STEP_OUTPOST){
      // The STEP meshes are already batched. Only the fixed body faces the
      // other way on blue. Both rotors use the absolute referee azimuth.
      if(team==='blue')clone.getObjectByName('FixedTower')!.rotation.y=Math.PI;
      clone.traverse(o=>{
        if(o instanceof THREE.Mesh&&o.material instanceof THREE.MeshStandardMaterial){
          if(o.material.name==='TeamGlowOutpost'||o.name==='DartGuideLight')o.material.toneMapped=false;
          if(o.material.name==='TeamGlowOutpost')o.material.emissiveIntensity=1;
        }
      });
      return clone;
    }
    if(part&&url==='/assets/base-ch4.glb'){
      const root=clone.getObjectByName('Base');
      if(root){
        const keep=['LowerArmor_0','LowerArmor_1','LowerArmor_2','TopArmor_0','TopArmor_1','TopArmor_2'];
        for(const child of [...root.children])if(!keep.includes(child.name))root.remove(child);
        const lower=part.children.some(n=>n.userData.stepSolid)?stepLowerArmour(root):null;
        const skin=cloneForTeam(part,team);
        if(lower&&originalBase&&team)restoreBaseCrown(root,skin,originalBase,team);
        const rig=batchStaticStructure(clone);
        if(lower)rig.add(lower);
        skin.position.set(0,0,0);skin.quaternion.identity();
        rig.add(skin);
        return rig;
      }
    }
    if(STRUCTURE_ASSET.test(url))return batchStaticStructure(clone);
    if(PROP_ASSET.test(url))return batchStaticStructure(clone,{trimShadows:false});
    installFeedLight(clone);
    return clone;},[scene,team,url,part,originalBase]),gl=useThree(state=>state.gl);
  // A newly loaded caster also invalidates the cached shadow while paused.
  useEffect(()=>{gl.shadowMap.needsUpdate=true;},[gl,asset]);
  return asset;
}

type FieldLight=ReturnType<typeof fieldLighting>;
class HandsetScene extends MobileFrames {
  readonly lens=new THREE.Frustum();
  readonly projection=new THREE.Matrix4();
}
function RobotModel({mobile,lens,id,role,team,url,feed,selected,onSelect,hidden,bounce,lowCockpit}:{lens?:THREE.Frustum;mobile:MobileFrames|null;lowCockpit:boolean;bounce:FieldLight;id:string;role:string;team:TeamId;url:string;feed:MutableRefObject<RenderFeed>;selected:string;onSelect:(id:string)=>void;hidden?:boolean}){
  const asset=useAsset(url,team),group=useRef<THREE.Group>(null),body=asset.getObjectByName('Chassis'),turret=asset.getObjectByName('Turret'),pitch=asset.getObjectByName('GunPitch');
  const poseNow=useMemo(()=>new THREE.Quaternion(),[]),poseOld=useMemo(()=>new THREE.Quaternion(),[]),posePos=useMemo(()=>new THREE.Vector3(),[]);
  useLayoutEffect(()=>{
    const clearNumbers=applyArmorNumber(asset,id.slice(id.lastIndexOf('-')+1));
    const clearPlates=isCustomAsset(url)?undefined:batchSidePlates(asset,lens);
    return ()=>{clearPlates?.();clearNumbers();};
  },[asset,id,url,lens]);
  const optics=useMemo(()=>bindGroundOptics(asset),[asset]);
  const lift=asset.getObjectByName('GunElevator'),shoulder=asset.getObjectByName('ArmShoulder'),forearm=asset.getObjectByName('ArmForearm');
  const arms=useMemo(()=>['','Aux_'].map(prefix=>{const get=(n:string)=>asset.getObjectByName(prefix+n);const slew=get('ArmSlew');return slew?{slew,lift:get('ArmLift')!,stage:get('ArmMastStage')!,reach:get('ArmReach')!,yaw:get('ArmWristYaw')!,pitch:get('ArmWristPitch')!,roll:get('ArmWristRoll')!,jaws:[get('GripperJaw_0'),get('GripperJaw_1')],liftRest:get('ArmLift')!.position.y}:null;}),[asset]);
  const steering=useMemo(()=>[0,1,2,3].map(k=>asset.getObjectByName('SteerModule_'+k)),[asset]);
  const foldMasts=useMemo(()=>{const nodes:THREE.Object3D[]=[];asset.traverse(o=>{if(o.name.startsWith('FoldMast_'))nodes.push(o);});return nodes;},[asset]);
  const legs=useMemo(()=>legRig(asset),[asset]);
  const drivePitch=useMemo(()=>bindBalanceDrive(asset),[asset]);
  const feedLight=useMemo(()=>asset.getObjectByName('FeedFluorescence'),[asset]);
  const rollers=useMemo(()=>bindLauncherRollers(asset),[asset]);
  const foldOmni=useMemo(()=>bindFoldingOmni(asset),[asset]);
  const sampledWheelPose=useMemo(()=>Array.isArray(asset.getObjectByName('Chassis')?.userData.foldTracks),[asset]);
  const dogleg=useMemo(()=>bindDogleg(asset),[asset]);
  const lighting=useMemo(()=>chassisLighting(asset),[asset]);
  const carried=[asset.getObjectByName('CarriedUnit_0'),asset.getObjectByName('CarriedUnit_1')];
  const heldUnit=useRef<THREE.Group>(null),unitAsset=useAsset('/assets/energy-unit-ch4.glb');
  const mast=useMemo(()=>stockMast(url)?bindStockMotion(asset):null,[url,asset]);
  const concept=useMemo(()=>url===HEAVY_CONCEPT?bindHeavyConcept(asset,heavyUnit(),mobile?batchStaticStructure:undefined):null,[url,asset,mobile]);
  const dual=useMemo(()=>url===HEAVY_DUAL?bindDualHeavy(asset):null,[url,asset]);
  const rotorNodes=useMemo(()=>{const nodes:THREE.Object3D[]=[];asset.traverse(o=>{if(o.name.startsWith('Rotor_')&&!(o instanceof THREE.Mesh))nodes.push(o);});return nodes;},[asset]);
  const wheelNodes=useMemo(()=>{const nodes:THREE.Object3D[]=[];asset.traverse(o=>{if(/^Wheel_\d+$/.test(o.name)&&!(o instanceof THREE.Mesh))nodes.push(o);});return nodes.sort((a,b)=>Number(a.name.slice(6))-Number(b.name.slice(6)));},[asset]);
  useEffect(()=>{
    const plates:THREE.Mesh[]=[];
    asset.traverse(o=>{
      if(o instanceof THREE.Mesh&&!isCustomAsset(url)&&plateLamp(o,url)){
        if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
        plates.push(o);
      }
    });
    bounce.windows.set(id,lighting);
    bounce.plates.set(id,plates);
    bounce.axles.set(id,concept?.wheels??wheelNodes);
    const bracket=body&&role!=='aerial'?mountReader(body,url):undefined;
    if(group.current&&role!=='aerial')bounce.rigs.set(id,bracket??group.current);
    return ()=>{bracket?.removeFromParent();bounce.windows.delete(id);bounce.axles.delete(id);bounce.plates.delete(id);bounce.rigs.delete(id);};
  },[asset,id,bounce,wheelNodes,concept,role,body,url,lighting]);
  const ring=useRef<THREE.Mesh>(null),shield=useRef<THREE.Mesh>(null);const lastPosition=useRef(new THREE.Vector3());
  const shieldSurface=useMemo(()=>shieldSurfaceFor(team),[team]);
  const balanceFall=useMemo(()=>bindBalanceFall(url,asset,legs,wheelNodes),[url,asset,legs,wheelNodes]);
  const updateDetail=useMemo(()=>bindRobotLod(asset,!!lens,isCustomAsset(url)?undefined:()=>options.robotDetail),[asset,lens,url]);
  useLayoutEffect(()=>{
    if(!isCustomAsset(url))return batchMatchJoints(asset,url===HEAVY_DUAL,lens);
  },[asset,url,lens]);
  const clearSight=useMemo(()=>({value:0}),[]);
  useLayoutEffect(()=>{
    if(body?.userData.rm27==='TDT')return bindTdtSightMask(asset,clearSight);
  },[asset,body,clearSight]);
  const feedRotor=useMemo(()=>asset.getObjectByName('OmniFeedRotor'),[asset]);
  const gunRest=useMemo(()=>pitch?.position.clone(),[pitch]);
  // RMUC 2027 heavy robots: the modular 42 mm launcher appears once it is fitted at the workbench.
  const launcherModule=asset.getObjectByName('LauncherModule');
  useFrame(({clock,camera,gl},dt)=>{
    // Keep the local optical pose current for controls, but never animate
    // all eight chassis for an image the compositor cannot display.
    if(mobile&&!hidden){
      if(!mobile.drawing)return;
      dt=mobile.drawDelta;
    }
    const f=feed.current.frame;if(!f||!group.current)return;const r=f.robots.find(r=>r.id===id);if(!r)return;
    const physicalAlive=r.role==='aerial'||r.alive;
    const previous=feed.current.previous?.robots.find(o=>o.id===id);
    const respawn=previous&&!previous.alive&&r.alive;
    const old=respawn?r:previous??r;
    const alpha=liveAlpha(feed.current);
    // Same velocity-continuous sampler the first-person eye uses, so the hull under a pilot's lens
    // cannot drift away from the camera by the difference between a straight line and the real path.
    if(respawn)posePos.set(r.x-f.court.width/2,r.z,r.y-f.court.height/2);
    else robotWorld(feed.current,r,alpha,posePos);
    group.current.position.copy(posePos);
    // R3F's viewport.dpr stays fixed when the feed or frame budget changes.
    // Select the mesh for the real drawing buffer, keeping our own rig intact.
    updateDetail(camera,posePos,gl.domElement.height,!!hidden);
    if(r.quaternion)group.current.quaternion.copy(chassisOrientation(r.quaternion,old.quaternion,alpha,poseOld,poseNow));
    else group.current.rotation.y=-r.heading;
    // Turret and gun are posed with the same interpolation the first-person eye uses, so the view
    // and the barrel hold an identical yaw and pitch on every rendered frame.
    const aimNow=(old.aim??r.aim??0)+yawDelta(old.aim??r.aim??0,r.aim??0)*alpha;
    const headingNow=(old.heading??r.heading??0)+yawDelta(old.heading??r.heading??0,r.heading??0)*alpha;
    if(turret)turret.rotation.y=-(aimNow-headingNow);
    const elevation=THREE.MathUtils.lerp(old.pitch??0,r.pitch??0,alpha);
    if(pitch)pitch.rotation.z=elevation;
    drivePitch(elevation);
    const fold=THREE.MathUtils.clamp(THREE.MathUtils.lerp(old.transform_progress??0,r.transform_progress??0,alpha),0,1);
    if(r.model_slot===2734||r.model_slot===2735){
      const lengths=r.model_slot===2735?r.legs?.map((l,k)=>l+((old.legs?.[k]??l)-l)*(1-alpha)):undefined;
      const hip=r.hip_angle??0,was=old.hip_angle??hip;
      foldOmni(fold,lengths,was+yawDelta(was,hip)*alpha,undefined,!r.alive,
        lengths?{court:f.court,position:posePos,rotation:group.current.quaternion,old,now:r}:undefined);
    }else foldOmni(fold,undefined,undefined,sentryFine(old,r,alpha));
    // Visual phase only. A complete number of turns ends at the rest pose.
    const shotAge=THREE.MathUtils.lerp(feed.current.previous?.time??f.time,f.time,alpha)-(r.last_shot_time??-Infinity);
    rollers(r.alive&&r.last_shot_time&&shotAge>=0&&shotAge<.5?shotAge*Math.PI*16:0);
    optics.steer(headingNow-aimNow,elevation);
    // A rigid dual-pivot feed has no linear recoil joint. Index the discs
    // from the interpolated ammo count so replay seeks never accumulate drift.
    if(feedRotor)feedRotor.rotation.y=omniFeedAngle(-THREE.MathUtils.lerp(old.ammo,r.ammo,alpha));
    else if(pitch&&gunRest)pitch.position.x=gunRest.x-pulse('shot:'+id,is42(r.role)?.22:.08)*(is42(r.role)?.06:.015);
    if(launcherModule)launcherModule.visible=r.launcher==='fitted'||r.launcher==='installed';
    if(concept)poseHeavyFrame(concept,f,feed.current.previous,r,old,alpha,headingNow-aimNow,
      old.pitch+(r.pitch-old.pitch)*alpha,!!hidden&&r.alive,displayedSeats.get(feed));
    if(feedLight)feedLight.visible=r.alive&&r.powered!==false&&r.ammo>0;
    lighting.power(physicalAlive,r.hp,r.max_hp,r.invulnerable);
    lighting.heat(r);
    const previousTime=feed.current.previous?.time??f.time;
    lighting.flash(previousTime+(f.time-previousTime)*alpha,pulse(id,.18));
    dual?.live(f,feed.current.previous,r,old,alpha,headingNow-aimNow,
      old.pitch+(r.pitch-old.pitch)*alpha,!!hidden&&r.alive,displayedSeats.get(feed));
    // Mirrored model: engine wheel index k sits at model index k^1 (four wheels) or 1-k (two).
    const hardware=f.robot_models?.[String(r.model_slot??r.slot)];
    // Steering and suspension are drawn with the same phase as everything else. Taken raw they changed
    // only when a snapshot landed, so every wheel of a wheel-legged chassis stepped its angle and its
    // travel 20 times a second — a shake that no other part of the body had.
    const steerAt=(k:number)=>r.steering_angles?(old.steering_angles?old.steering_angles[k]+yawDelta(old.steering_angles[k],r.steering_angles[k])*alpha:r.steering_angles[k]):0;
    const suspAt=(k:number)=>r.suspension?(old.suspension?old.suspension[k]+(r.suspension[k]-old.suspension[k])*alpha:r.suspension[k]):0;
    steering.forEach((node,i)=>{if(node&&r.steering_angles)node.rotation.y=-steerAt(i^1);});
    const twoWheel=wheelNodes.length===2;
    const travel=lastPosition.current.distanceTo(posePos);if(travel<1)for(const [i,node] of wheelNodes.entries()){const k=twoWheel?1-i:i^1;node.rotation.z-=r.wheel_angular_velocity?r.wheel_angular_velocity[k]*dt:travel/(hardware?.wheel_radius_m||((r.model_slot??r.slot)===1?.09:(r.model_slot??r.slot)===2||(r.model_slot??r.slot)===7?.085:(r.model_slot??r.slot)===4?.08:.075));if(legs||sampledWheelPose)continue;if(r.suspension)node.position.y=(hardware?.wheel_radius_m||((r.model_slot??r.slot)===1?.09:(r.model_slot??r.slot)===2||(r.model_slot??r.slot)===7?.085:(r.model_slot??r.slot)===4?.08:.075))+(hardware?.suspension_rest_m||.09)-suspAt(k);if(steering[i]&&r.suspension)node.position.y=-suspAt(k)+(hardware?.suspension_rest_m||.09);}lastPosition.current.copy(posePos);
    // Only the rear steering pods slide. The pneumatic command
    // already contributes to rear suspension length. Keep tyre compression
    // local to the wheel without adding the lift twice.
    if(dual&&r.suspension)for(let i=0;i<2;i++){
      const stroke=suspAt(i^1)-(hardware?.suspension_rest_m??.09);
      const actual=dual.travel(i,stroke);
      wheelNodes[i].position.y=actual-stroke;
    }
    dogleg?.live(hardware?.suspension_rest_m??.09,r.suspension?suspAt:null);
    if(legs&&r.legs){
      // Legs follow the frame interpolation; a whole hip turn dropped by the engine is not replayed.
      const was=old.legs??r.legs,turn=(r.hip_angle??0)-(old.hip_angle??r.hip_angle??0),wrapped=turn-Math.round(turn/(2*Math.PI))*2*Math.PI;
      poseLegs(legs,r.legs.map((l,k)=>was[k]+(l-was[k])*alpha),wheelNodes,(r.hip_angle??0)-wrapped*(1-alpha));
    }
    const ext=(old.arm_extension??0)+((r.arm_extension??0)-(old.arm_extension??0))*alpha;
    if(mast)mast.pose(f,feed.current.previous,r,old,alpha);
    else arms.forEach((arm,index)=>{if(!arm)return;const now=(index===0?r.arm_joints:r.arm2_joints),was=(index===0?old.arm_joints:old.arm2_joints);
      // Arm joints follow the same phase as the body: a raw snapshot made the boom and the gripper jump
      // between poses 20 times a second while the chassis they are mounted on slid smoothly.
      const q=now?now.map((v,k)=>was&&was[k]!=null?was[k]+(v-was[k])*alpha:v):[0,0,.22+.48*ext,0,ext>.5?0:-1.57,0,0];
      // Robot GLBs are mirrored across their X-Z plane relative to the engine frame (as the
      // turret's -yaw shows): rotations about vertical and forward axes change sign.
      arm.slew.rotation.y=-q[0];arm.lift.position.y=arm.liftRest+q[1];arm.stage.position.y=q[1]/2;arm.reach.position.x=q[2];arm.yaw.rotation.y=-q[3];arm.pitch.rotation.z=-q[4];arm.roll.rotation.x=-q[5];
      arm.jaws.forEach((jaw,k)=>{if(jaw)jaw.position.z=-(k?1:-1)*(.018+q[6]*.032);});});
    for(const node of rotorNodes)node.rotation.y+=dt*((r.motor_power_w??(r.z>.5?1000:0))>100?90:0);
    // Older replays omit the body quaternion. Sampled rigs already carry their deck height and tilt.
    if(body&&!sampledWheelPose&&!r.quaternion){body.rotation.z=physicalAlive?Math.sin(clock.elapsedTime*8+r.slot)*.006:-.08;body.position.y=physicalAlive?Math.min(.025,r.vx*r.vx*.001):-.08;}
    if(lift){
      const travel=(state:Robot)=>state.transform_allowed?(state.muzzle_height_m??hardware?.muzzle_z_m??0)-(hardware?.muzzle_z_m??0):state.crouched?-.265:0;
      lift.position.y=THREE.MathUtils.lerp(travel(old),travel(r),alpha);
    }
    for(const node of foldMasts){const rest=node.userData.rest_height_m??.30,height=rest+((node.userData.folded_height_m??.08)-rest)*fold;node.scale.y=height/rest;node.position.y=(node.userData.base_z_m??.10)+height/2;}
    if(shoulder)shoulder.rotation.z=ext*.72;
    if(forearm)forearm.rotation.z=ext*2.47;
    if(heldUnit.current){const selectedTip=r.unit_pickup?.arm===1?r.arm2_tip:r.arm_tip;const held=r.unit_pickup?.held&&r.alive&&selectedTip;heldUnit.current.visible=!!held;
      if(held){group.current.updateWorldMatrix(true,false);const tip=point({x:selectedTip![0],y:selectedTip![1],z:selectedTip![2]},0,f.court.width,f.court.height);
        heldUnit.current.position.copy(group.current.worldToLocal(tip));
        const q=(r.unit_pickup?.arm===1?r.arm2_joints:r.arm_joints)||[0,0,0,0,0,0,0],yaw=q[0]+q[3],pitch=q[4];
        heldUnit.current.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),new THREE.Vector3(Math.cos(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch)));}}
    if(!mast)carried.forEach((node,i)=>{if(node)node.visible=i<r.carried_units;});
    if(ring.current){ring.current.visible=selected===id&&!hidden;ring.current.rotation.z=clock.elapsedTime*.2;}
    if(shield.current){shield.current.visible=r.alive&&r.shield>0&&!hidden;shieldSurface.uniforms.uTime.value=f.time;}
    // Only the optical cover is inside the camera. Keep the articulated rig.
    optics.cockpit(!!hidden);
    balanceFall?.(group.current,feed.current,r,old,alpha);
    clearSight.value=hidden&&lowCockpit?tdtClearRadius:0;
    group.current.visible=true;
    if(hidden&&role!=='aerial')groundLenses.set(feed,optics.sample(r,headingNow-aimNow,elevation));
  },-.5);
  const select=(e:ThreeEvent<PointerEvent>)=>{e.stopPropagation();onSelect(id);};
  return <group ref={group} name={'robot:'+id} onPointerDown={select}>
    <primitive object={asset}/>
    {(role==='engineer'||role==='heavy')&&<>{!concept&&!mast&&!dual&&<group ref={heldUnit} visible={false}>
      <primitive object={unitAsset} rotation={[0,0,-Math.PI/2]}/>
    </group>}<PickupHud id={id} feed={feed} hidden={hidden}/></>}
    <mesh ref={ring} rotation={[-Math.PI/2,0,0]} position={[0,.024,0]} visible={selected===id}><ringGeometry args={[.75,.79,48]}/><meshBasicMaterial color="#edc27a" transparent opacity={.9} side={THREE.DoubleSide}/></mesh>
    <mesh ref={shield} position={[0,.47,0]} visible={false}><sphereGeometry args={[.82,20,12]}/><shaderMaterial {...shieldSurface}/></mesh>
  </group>;
}

// RMUC 2027 aerial robots: each hangar's drones fly as separate bodies (robot.drones). A drone is
// its own follow target: clicking it selects `<hangar>-d<index>`, and selecting the hangar lights
// every body it launched so the viewer can pick one of them from the field.
function DroneModel({robot,droneId,index,team,url,feed,selected,onSelect,groundView}:{robot:string;droneId:string;index:number;team:TeamId;url:string;feed:MutableRefObject<RenderFeed>;selected:string;onSelect:(id:string)=>void;groundView:boolean}){
  const asset=useAsset(url,team),group=useRef<THREE.Group>(null),now=useMemo(()=>new THREE.Quaternion(),[]),was=useMemo(()=>new THREE.Quaternion(),[]);
  const id=droneId,ring=useRef<THREE.Mesh>(null);
  const envelope=useMemo(()=>isCustomAsset(url)?null:droneEnvelope(asset),[asset,url]);
  const wake=useMemo(()=>new DroneWake(team),[team]);
  const spin=useRef({time:0,speed:0});
  useEffect(()=>()=>wake.dispose(),[wake]);
  const rotors=useMemo(()=>{const nodes:THREE.Object3D[]=[];asset.traverse(o=>{if(o.name.startsWith('Rotor_')&&!(o instanceof THREE.Mesh))nodes.push(o);});return nodes;},[asset]);
  useLayoutEffect(()=>{
    if(!isCustomAsset(url))return batchDroneRotors(asset,rotors);
  },[asset,rotors,url]);
  const lighting=useMemo(()=>chassisLighting(asset),[asset]);
  useFrame(({clock,camera},dt)=>{const f=feed.current.frame;if(!f||!group.current)return;const r=f.robots.find(r=>r.id===robot),d=r?.drones?.[index];if(!d){group.current.visible=false;return;}
    const old:Drone=feed.current.previous?.robots.find(o=>o.id===robot)?.drones?.[index]||d,alpha=liveAlpha(feed.current);
    const bay=f.court.hangars?.[team];
    if(bay&&envelope)asset.position.y=THREE.MathUtils.lerp(
      droneSeatOffset(old,bay.z,envelope.seat),droneSeatOffset(d,bay.z,envelope.seat),alpha);
    group.current.visible=true;group.current.position.copy(point(d,0,f.court.width,f.court.height)).lerp(point(old,0,f.court.width,f.court.height),1-alpha);
    if(touch)asset.visible=!(groundView&&bay&&envelope&&d.state==='docked'&&old.state==='docked'&&
      belowDeck(camera.position.y,bay.z,group.current.position.y+asset.position.y+envelope.top));
    const a=d.quaternion,b=old.quaternion||a;now.set(-a[0],-a[2],-a[1],a[3]).normalize();was.set(-b[0],-b[2],-b[1],b[3]).normalize();group.current.quaternion.copy(was.slerp(now,alpha)).normalize();
    const before=feed.current.previous?.time??f.time;
    const time=THREE.MathUtils.lerp(before,f.time,alpha);
    wake.update(d,group.current.position,time,feed.current.generation);
    const step=THREE.MathUtils.clamp(time-spin.current.time,0,.1);
    spin.current.time=time;
    const spooling=d.state==='docked'&&d.flight_phase==='dispatch'&&d.lift_drop_m===0;
    spin.current.speed+=((d.state==='flying'?120:spooling?62:0)-spin.current.speed)*dampFactor(10,step);
    for(const [k,node] of rotors.entries())node.rotation.y+=step*spin.current.speed*(k%2?1:-1);
    lighting.power(d.state!=='disabled');
    // The hangar paints all of its drones, whether the hangar itself or one of them is followed;
    // the body the camera rides gets a brighter pulsing ring.
    const own=selected===id,family=!own&&(selected===robot||droneHangar(selected)===robot);
    if(ring.current){
      ring.current.visible=own||family;
      const material=ring.current.material as THREE.MeshBasicMaterial;
      material.color.set(own?'#edc27a':TEAM_COLORS[team]);material.opacity=own?.95:family?.55:0;
      ring.current.scale.setScalar(own?1+.1*Math.sin(clock.elapsedTime*8):1);
    }
  });
  return <group ref={group} name={id}>
    <primitive object={asset}/>
    <primitive object={wake.group}/>
    <mesh ref={ring} rotation={[-Math.PI/2,0,0]} position={[0,-.02,0]} visible={false}><ringGeometry args={[.16,.19,32]}/><meshBasicMaterial transparent opacity={.9} depthWrite={false}/></mesh>
    {/* A drone is small enough that the ring alone is hard to hit: this invisible sphere widens the
        click target without drawing anything on top of the model. */}
    <mesh onPointerDown={e=>{e.stopPropagation();onSelect(id);}}><sphereGeometry args={[.16,12,8]}/><meshBasicMaterial visible={false}/></mesh>
  </group>;
}

function BaseModel({team,feed,url}:{team:TeamId;feed:MutableRefObject<RenderFeed>;url:string}){
  const field=useRobotScene(STEP_FIELD);
  const part=field.getObjectByName('StepBase_'+team);
  const receiver=feed.current.frame?.bases[team]?.step_base_armor;
  const original=useGLTF(receiver?BASE_RECEIVER:url).scene;
  const asset=useAsset(url,team,part,original),group=useRef<THREE.Group>(null),opening=useRef(0);
  const [sticker,detectorSticker]=useTexture([BASE_STICKER,DETECTOR_STICKER]);
  useLayoutEffect(()=>url==='/assets/base-ch4.glb'?installBaseStickers(asset,sticker,detectorSticker):undefined,
    [asset,sticker,detectorSticker,url]);
  const poseDetector=useMemo(()=>bindDartDetector(asset,team),[asset,team]);
  // The three complete STEP solids carry their own ribs and lamps. The open
  // transform is fitted to the two views in fig. 4-12, in each base's local frame.
  const {covers,hinges,lower}=useMemo(()=>{
    const covers:{node:THREE.Object3D;rest:THREE.Vector3;slide:THREE.Vector3;axis:THREE.Vector3;angle:number}[]=[];
    const hinges:{node:THREE.Object3D;original:THREE.Quaternion;swing:number}[]=[];
    asset.traverse(node=>{
      const m=node.userData;
      if(part&&m.stepSolid)covers.push({node,rest:node.position.clone(),slide:new THREE.Vector3().fromArray(m.slide),
        axis:new THREE.Vector3().fromArray(m.pitchAxis),angle:m.tipRad});
      else if(node.name.startsWith('BaseShell_'))hinges.push({node,original:node.quaternion.clone(),swing:Number(m.swing)||1});
    });
    return {covers,hinges,lower:asset.getObjectByName('StepLowerArmour')};
  },[asset,part]);
  // The lamps are resolved once: walking the whole base model every frame just to find a dozen
  // TeamGlow materials is pure overhead on the render thread.
  const glows=useMemo(()=>{const list:THREE.MeshStandardMaterial[]=[];asset.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof THREE.MeshStandardMaterial&&m.name.startsWith('TeamGlow'))list.push(m);});return list;},[asset]);
  const rotation=useMemo(()=>new THREE.Quaternion(),[]),up=useMemo(()=>new THREE.Vector3(0,1,0),[]);
  useFrame(({clock},dt)=>{
    const {frame,previous}=feed.current;
    if(!frame||!group.current)return;
    const b=frame.bases[team];
    group.current.position.copy(point(b,0,frame.court.width,frame.court.height));
    // The structure's own turn: blue's base faces the field, half a turn from the asset's own axes.
    group.current.rotation.y=-(b.yaw??(team==='blue'?Math.PI:0));
    poseDetector?.(frame,previous,liveAlpha(feed.current));
    opening.current=b.armor_open_progress??THREE.MathUtils.damp(opening.current,b.armor_open?1:0,5,dt);
    const progress=THREE.MathUtils.clamp(opening.current,0,1);
    // Full visual travel matches the selected blue base pose at half stroke.
    const travel=progress*.5;
    for(const c of covers){
      c.node.position.copy(c.rest).addScaledVector(c.slide,travel);
      c.node.quaternion.setFromAxisAngle(c.axis,c.angle*travel);
    }
    if(lower)lower.visible=progress>0;
    // Older assets retain their original rig. STEP groups contain no hinges.
    for(const h of hinges)h.node.quaternion.copy(h.original).multiply(rotation.setFromAxisAngle(up,h.swing*progress*1.15));
    const glow=1.1+Math.sin(clock.elapsedTime*2)*.15+pulse('base-'+team,.25)*2.5;for(const m of glows)m.emissiveIntensity=glow;});
  return <group ref={group}><primitive object={asset}/>{!part&&<StructureDetails asset={asset} url={url}/>}<pointLight color={LED_COLORS[team]} intensity={2.2} distance={3.2} decay={2} position={[0,.9,0]}/></group>;
}

// A 2027 outpost rebuilt by the other team carries that team's lights and shell tint.
function OutpostModel({team,feed}:{team:TeamId;feed:MutableRefObject<RenderFeed>}){
  const asset=useAsset(STEP_OUTPOST,team),group=useRef<THREE.Group>(null),rotor=asset.getObjectByName('ArmorRotor');
  const detail=useMemo(()=>bindRobotLod(asset,touch),[asset]);
  // Same as the base: the glowing and tinted materials are collected once instead of walking the
  // whole outpost model on every frame.
  const tinted=useMemo(()=>{const glow:THREE.MeshStandardMaterial[]=[],primary:THREE.MeshStandardMaterial[]=[];asset.traverse(o=>{if(!(o instanceof THREE.Mesh))return;for(const m of Array.isArray(o.material)?o.material:[o.material]){if(!(m instanceof THREE.MeshStandardMaterial))continue;if(m.name.startsWith('TeamGlow'))glow.push(m);else if(m.name.startsWith('TeamPrimary'))primary.push(m);}});return {glow,primary};},[asset]);
  useFrame(({camera,gl})=>{const f=feed.current.frame,b=f?.outposts?.[team];if(!b||!group.current)return;
    group.current.position.set(b.x-f!.court.width/2,b.z??0,b.y-f!.court.height/2);
    detail?.(camera,group.current.position,gl.domElement.height,false,1.578);
    const was=feed.current.previous?.outposts?.[team]?.rotation??b.rotation??0,turn=(b.rotation||0)-was;
    if(rotor)rotor.rotation.y=-(was+Math.atan2(Math.sin(turn),Math.cos(turn))*liveAlpha(feed.current));const held=b.owner??team;
    for(const m of tinted.glow){m.emissiveIntensity=b.hp>0?(m.userData.glow??=m.emissiveIntensity)*(1+pulse('outpost-'+team,.25)*2.5):0;m.color.set(b.hp>0?LED_COLORS[held]:'#1a1c20');m.emissive.set(LED_COLORS[held]);}
    for(const m of tinted.primary)m.color.set(SHELL[held]);});
  return <group ref={group}><primitive object={asset}/></group>;
}


const RUNE_OFF=new THREE.Color('#1b2126');
const RUNE_HIT=new THREE.Color('#ffc247'),RUNE_IMPACT=new THREE.Color('#ffffff');
function lamp(m:THREE.MeshStandardMaterial,on:boolean,color:THREE.Color,intensity=2){m.color.copy(on?color:RUNE_OFF);m.emissive.copy(color);m.emissiveIntensity=on?intensity:0;}

const STEP_RUNE='/assets/rune-rmuc2027.glb';
function runeAsset(frame:Frame){
  return frame.court.structure_assets?.rune==='/assets/rune-ch4v2.glb'
    ?STEP_RUNE:frame.court.structure_assets?.rune;
}

// One coaxial lamp face per team (5.5.2): red faces the red half, blue the blue half.
function RuneFace({team,feed,url}:{team:TeamId;feed:MutableRefObject<RenderFeed>;url:string}){
  const asset=useAsset(url,team),group=useRef<THREE.Group>(null),rotor=asset.getObjectByName('RuneRotor');
  const detail=useMemo(()=>{
    if(url!==STEP_RUNE)return null;
    const sphere=new THREE.Box3().setFromObject(asset).getBoundingSphere(new THREE.Sphere());
    return {select:bindRobotLod(asset,touch),radius:sphere.radius};
  },[asset,url]);
  const arms=useMemo(()=>{
    const list=[0,1,2,3,4].map(()=>({frame:[] as THREE.MeshStandardMaterial[],target:[] as THREE.MeshStandardMaterial[],ring:[] as THREE.MeshStandardMaterial[],arrows:[[],[],[],[]] as THREE.MeshStandardMaterial[][]}));
    const logo:THREE.MeshStandardMaterial[]=[];
    asset.traverse(o=>{if(!(o instanceof THREE.Mesh))return;let m=o.material as THREE.MeshStandardMaterial;
      let node:THREE.Object3D|null=o,arm=-1,arrow=-1;while(node){const a=/^RuneArm_(\d)$/.exec(node.name),b=/^RuneArrow_\d_(\d)$/.exec(node.name);if(a&&arm<0)arm=+a[1];if(b&&arrow<0)arrow=+b[1];node=node.parent;}
      // GLB material instances are shared across arms. A trailing unlit arm must
      // never overwrite the lit target or an independently animated arrow.
      if(m.name.startsWith('TeamRuneLogo'))logo.push(m);
      if(arm<0)return;const slot=list[arm];
      if(m.name.startsWith('TeamRune'))m=o.material=m.clone();
      if(m.name.startsWith('TeamRuneArrow')&&arrow>=0)slot.arrows[arrow].push(m);else if(m.name.startsWith('TeamRuneTarget'))slot.target.push(m);else if(m.name.startsWith('TeamRuneRing'))slot.ring.push(m);else if(m.name.startsWith('TeamRuneFrame'))slot.frame.push(m);});
    return {list,logo};
  },[asset]);
  useLayoutEffect(()=>{
    if(url===STEP_RUNE&&rotor)return batchRuneLamps(rotor);
  },[rotor,url]);
  const color=useMemo(()=>new THREE.Color(team==='red'?'#ff3424':'#2f86ff'),[team]),local=useMemo(()=>new THREE.Vector3(),[]),inverse=useMemo(()=>new THREE.Matrix4(),[]);
  useFrame(({camera,gl})=>{const f=feed.current.frame,rune=f?.court.rune,state=f?.runes?.[team];if(!f||!rune||!state||!group.current||!rotor)return;
    const yaw=rune.axis_yaw||0,sign=team==='red'?-1:1,offset=rune.face_offset_m??.35;
    group.current.position.set(rune.x+sign*offset*Math.cos(yaw)-f.court.width/2,rune.z,rune.y+sign*offset*Math.sin(yaw)-f.court.height/2);
    detail?.select(camera,group.current.position,gl.domElement.height,false,detail.radius);
    group.current.rotation.set(0,Math.atan2(-sign*Math.sin(yaw),sign*Math.cos(yaw)),0);group.current.updateWorldMatrix(true,false);
    const targets=(state.targets||[]) as {x:number;y:number;z:number;arm:number}[];
    inverse.copy(group.current.matrixWorld).invert();
    const blend=liveAlpha(feed.current),previous=feed.current.previous?.runes?.[team]?.targets||[];
    const angles=targets.map(t=>{const old=previous.find((o:{arm:number})=>o.arm===t.arm)||t,px=old.x+(t.x-old.x)*blend,py=old.y+(t.y-old.y)*blend,pz=old.z+(t.z-old.z)*blend;
      // Inline of `point(x, y, z, 0)`: this runs for five arms on each of the two faces every frame.
      local.set(px-f.court.width/2,pz,py-f.court.height/2).applyMatrix4(inverse);return Math.atan2(local.z,local.y);});
    if(angles.length)rotor.rotation.x=angles[0];
    // Map each modelled arm to the engine arm it covers after the rotation.
    const active=runeActive(state,f.time),activating=state.status==='activating';
    arms.list.forEach((slot,node)=>{
      let engineArm=node;
      if(angles.length){const want=angles[0]+node*Math.PI*2/5;let best=1e9;angles.forEach((a,k)=>{const d=Math.abs(Math.atan2(Math.sin(a-want),Math.cos(a-want)));if(d<best){best=d;engineArm=targets[k].arm??k;}});}
      const light=runeArmLight(state,engineArm,f.time),held=light==='active'||light==='hit'||light==='impact',target=light==='target';
      const tint=light==='hit'?RUNE_HIT:light==='impact'?RUNE_IMPACT:color;
      slot.frame.forEach(m=>lamp(m,held,tint,1.1));slot.ring.forEach(m=>lamp(m,held,tint,1.3));
      slot.target.forEach(m=>lamp(m,held||target,tint,held?1.4:1.4+Math.sin(f.time*14)*.4));
      // Four intermediate group markers along each arm. The fifth group
      // switches the whole face on. Keep the moving cue brighter than progress.
      const completed=activating&&state.mode==='large'?state.rounds:0;
      slot.arrows.forEach((list,k)=>{
        const on=held||(target&&((f.time*6-k)%4+4)%4<1.6);
        list.forEach(m=>lamp(m,on||k<completed,on?tint:RUNE_HIT,on?1.4:0.55));
      });
    });
    arms.logo.forEach(m=>lamp(m,true,color,active?1.4:activating?1:.5));
  });
  return <group ref={group}><primitive object={asset}/></group>;
}

function RuneModel({team,feed}:{team:TeamId;feed:MutableRefObject<RenderFeed>}){
  const frame=feed.current.frame,url=frame&&runeAsset(frame);
  return url?<RuneFace team={team} feed={feed} url={url}/>:<LegacyRuneModel team={team} feed={feed}/>;
}

// Publish the actual pin nodes before RobotModel solves the gripper this frame.
const displayedSeats=new WeakMap<MutableRefObject<RenderFeed>,Partial<Record<TeamId,THREE.Object3D>>>();
type TechCoreProps={team:TeamId;feed:MutableRefObject<RenderFeed>;url:string};
function TechCore(props:TechCoreProps){
  const court=props.feed.current.frame?.court;
  return court?.layout_revision==='chapter4-2027-v2'&&props.url==='/assets/tech-core-ch4v2.glb'
    ? <TechCore2027 {...props}/> : <LegacyTechCore {...props}/>;
}
function TechCore2027({team,feed}:TechCoreProps){
  const rig=useMemo(()=>createTechCore(team),[team]);
  const detail=useMemo(()=>touch?bindRobotLod(rig.root,true):null,[rig]);
  useLayoutEffect(()=>batchCoreMetal(rig.root),[rig]);
  useEffect(()=>()=>{
    const seats=displayedSeats.get(feed);
    if(seats?.[team]===rig.unit)delete seats[team];
    rig.dispose();
  },[rig,feed,team]);
  useFrame(({camera,gl})=>{
    const {frame,previous}=feed.current;
    if(!frame)return;
    rig.update(frame,previous,liveAlpha(feed.current));
    detail?.(camera,rig.head.position,gl.domElement.height,false,1);
    let seats=displayedSeats.get(feed);
    if(!seats)displayedSeats.set(feed,seats={});
    seats[team]=rig.unit;
  },-1);
  return <primitive object={rig.root}/>;
}

// The 2026 fixture uses a lateral slide instead of P and Q.
function LegacyTechCore({team,feed,url}:TechCoreProps){
  const asset=useAsset(url,team),group=useRef<THREE.Group>(null);
  const nodes=useMemo(()=>({carriage:asset.getObjectByName('CoreCarriage'),lift:asset.getObjectByName('CoreLift'),yaw:asset.getObjectByName('CoreYaw'),pitch:asset.getObjectByName('CorePitch'),roll:asset.getObjectByName('CoreRoll'),unit:asset.getObjectByName('CoreUnit')}),[asset]);
  const lamps=useMemo(()=>{const list:THREE.MeshStandardMaterial[]=[];asset.traverse(o=>{if(o instanceof THREE.Mesh&&(o.material as THREE.Material).name.startsWith('TeamCoreLamp'))list.push(o.material as THREE.MeshStandardMaterial);});return list;},[asset]);
  const color=useMemo(()=>new THREE.Color(LED_COLORS[team]),[team]),rotation=useMemo(()=>new THREE.Euler(0,0,0,'YZX'),[]),offset=useMemo(()=>new THREE.Vector3(),[]);
  const unitRest=useMemo(()=>nodes.unit?.position.clone(),[nodes]);
  useFrame(({clock})=>{const f=feed.current.frame,frame=f?.court.assembly_frames?.[team],state=f?.assemblies?.[team];if(!f||!frame||!group.current||!nodes.carriage||!nodes.lift||!nodes.yaw||!nodes.pitch||!nodes.roll)return;
    const [ox,oy]=frame.origin,[ax,ay]=frame.x_axis,floor=Math.min(oy,f.court.height-oy)*Math.tan(1.5*Math.PI/180);
    group.current.position.set(ox-f.court.width/2,floor+(frame.z0_m||.5),oy-f.court.height/2);group.current.rotation.set(0,Math.atan2(-ay,ax),0);
    const previous=feed.current.previous?.assemblies?.[team],blend=liveAlpha(feed.current);
    const old=previous?.attempt===state.attempt?previous:state;
    const lerp=(key:string)=>(old[key]||0)+((state[key]||0)-(old[key]||0))*blend;
    const current=(state?.current_pose||state?.pose||frame.initial_pose) as number[],prior=(old.current_pose||current) as number[];
    const pose=current.map((v,i)=>prior[i]+(v-prior[i])*blend),[x,y,z,theta,phi,alpha]=pose,rad=Math.PI/180;
    // E = pivot + R·(0.10, 0, 0), R = Ry(-theta)·Rz(90-phi)·Rx(alpha), local Y up and Z = assembly +Y.
    rotation.set(alpha*rad,-theta*rad,(90-phi)*rad,'YZX');offset.set(.10,0,0).applyEuler(rotation);
    const pivot=[x-offset.x,z-offset.y,y-offset.z];
    nodes.carriage.position.set(pivot[0],.30,pivot[2]);nodes.lift.position.y=pivot[1]-.40;
    nodes.yaw.rotation.y=-theta*rad;nodes.pitch.rotation.z=(90-phi)*rad;nodes.roll.rotation.x=alpha*rad;
    const stage=state?.stage||'idle',ready=stage==='inserting'||stage==='buffered',moving=stage==='moving';
    if(nodes.unit&&unitRest){nodes.unit.visible=(ready||stage==='complete')&&(state.inserted||0)>0;nodes.unit.position.set(unitRest.x+.06-lerp('inserted'),unitRest.y,unitRest.z+lerp('translated'));nodes.unit.rotation.x=lerp('rotation')*rad;}
    lamps.forEach(m=>lamp(m,ready||(moving&&Math.sin(clock.elapsedTime*10)>0),color,ready?2.2:1.4));
  });
  return <group ref={group}><primitive object={asset}/></group>;
}

function LegacyRuneModel({team,feed}:{team:TeamId;feed:MutableRefObject<RenderFeed>}){
  const heads=useRef<Array<THREE.Group|null>>([]),cards=useRef<Array<THREE.Mesh|null>>([]),beams=useRef<Array<THREE.Mesh|null>>([]);
  const direction=useMemo(()=>new THREE.Vector3(),[]),beamCenter=useMemo(()=>new THREE.Vector3(),[]),beamTarget=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(()=>{const f=feed.current.frame,state=f?.runes?.[team],targets=state?.targets;if(!f||!targets?.length)return;
    const center=beamCenter.set(targets.reduce((s:number,t:any)=>s+t.x,0)/5-f.court.width/2,targets.reduce((s:number,t:any)=>s+t.z,0)/5,targets.reduce((s:number,t:any)=>s+t.y,0)/5-f.court.height/2);
    const yaw=f.court.rune?.axis_yaw||0;
    const blend=liveAlpha(feed.current),previous=feed.current.previous?.runes?.[team]?.targets||[];
    targets.forEach((t:any,i:number)=>{const old=previous.find((o:{arm:number})=>o.arm===t.arm)||t;const x=old.x+(t.x-old.x)*blend,y=old.y+(t.y-old.y)*blend,z=old.z+(t.z-old.z)*blend,target=beamTarget.set(x-f.court.width/2,z,y-f.court.height/2),head=heads.current[i],card=cards.current[i];
      if(head){head.position.copy(target);head.rotation.y=Math.PI/2-yaw;}
      const light=runeArmLight(state,t.arm??i,f.time),tint=light==='hit'?RUNE_HIT:light==='impact'?RUNE_IMPACT:colors[team];
      if(card)lamp(card.material as THREE.MeshStandardMaterial,light!=='off',tint,1.4);
      const beam=beams.current[i];if(beam){direction.copy(target).sub(center);beam.position.copy(center).add(target).multiplyScalar(.5);beam.scale.y=direction.length();beam.quaternion.setFromUnitVectors(Y_UP,direction.normalize());}
      if(beam)lamp(beam.material as THREE.MeshStandardMaterial,['active','hit','impact'].includes(light),tint,1.1);
    });
  });
  return <group>{[0,1,2,3,4].map(i=><group key={i}><group ref={e=>{heads.current[i]=e;}}><mesh><boxGeometry args={[.35,.35,.045]}/><meshStandardMaterial color="#172027" metalness={.65} roughness={.4}/></mesh><mesh ref={e=>{cards.current[i]=e;}} position={[0,0,.027]}><circleGeometry args={[.15,32]}/><meshStandardMaterial color={TEAM_COLORS[team]} emissive={TEAM_COLORS[team]} side={THREE.DoubleSide} metalness={.35} roughness={.55}/></mesh>{[.05,.10,.146].map(radius=><mesh key={radius} position={[0,0,.029]}><ringGeometry args={[radius-.003,radius,32]}/><meshBasicMaterial color="#283039" side={THREE.DoubleSide}/></mesh>)}</group><mesh ref={e=>{beams.current[i]=e;}}><boxGeometry args={[.065,1,.04]}/><meshStandardMaterial color="#364149" metalness={.7} roughness={.45}/></mesh></group>)}</group>;
}


function DartStations({feed,court}:{feed:MutableRefObject<RenderFeed>;court:Frame['court']}){
  const [station,launcher]=useGLTF([STATION_ASSET,DART_ASSET]);
  const bays=useMemo(()=>(['red','blue'] as const).map(team=>{
    const bay=createDartStation(team,station.scene,launcher.scene,court);
    const bounds=new THREE.Box3().setFromObject(bay.root).getBoundingSphere(new THREE.Sphere());
    return {...bay,bounds,select:bindRobotLod(bay.root,touch)};
  }),[station.scene,launcher.scene,court.height,court.floor_slope_deg]);
  useFrame(({camera,gl})=>{
    const {frame,previous,prematch}=feed.current;
    if(!frame)return;
    const alpha=liveAlpha(feed.current);
    for(const bay of bays){
      bay.update(frame,previous,alpha,prematch);
      bay.select(camera,bay.bounds.center,gl.domElement.height,false,bay.bounds.radius);
    }
  });
  return <>{bays.map(bay=><primitive key={bay.root.name} object={bay.root}/>)}</>;
}

function CourtMap({frame,feed,bounce}:{bounce:FieldLight;frame:Frame;feed:MutableRefObject<RenderFeed>}){
  // A replay's asset URL, its terrain flag and the teams' station snapshots
  // are never inputs to map selection. Use one terrain for the whole match.
  const asset=useAsset(STEP_FIELD);
  const finish=useMemo(()=>fieldFinish(asset,frame.court.width,frame.court.height),
    [asset,frame.court.width,frame.court.height]);
  useEffect(()=>()=>{finish?.relief.map.dispose();finish?.grain.dispose();},[finish]);
  useLayoutEffect(()=>{
    if(!finish)return;
    for(const [material,kind] of finish.surfaces){
      bounce.bind(material,finish,kind);
      material.needsUpdate=true;
    }
  },[bounce,finish]);
  useLayoutEffect(()=>{
    const restore=batchMeasuredFloor(asset);
    const clearance=bindLensClearance(asset,frame.court.width,frame.court.height);
    lensClearances.set(feed,clearance);
    return ()=>{lensClearances.delete(feed);clearance.dispose();restore();};
  },[asset,feed,frame.court.width,frame.court.height]);
  // Small field props (plate edges, bolts, sign posts) cast shadows nobody can see, and every caster
  // is a full draw in the shadow pass. The terrain and the big masses keep theirs.
  useEffect(()=>{asset.traverse(o=>{if(!(o instanceof THREE.Mesh)||!o.castShadow)return;if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();const radius=o.geometry.boundingSphere?.radius??0;if(radius>0&&radius<.45)o.castShadow=false;});},[asset]);
  // Only fixed batches. The units, tags, core and
  // articulated bases have their own transforms and never enter this list.
  const fieldDetail=useMemo(()=>{
    asset.updateWorldMatrix(true,true);
    return [...fieldDetailNodes].flatMap(name=>{
      const node=asset.getObjectByName(name);
      if(!(node instanceof THREE.Mesh))return [];
      if(!node.geometry.boundingSphere)node.geometry.computeBoundingSphere();
      const bounds=node.geometry.boundingSphere.clone().applyMatrix4(node.matrixWorld);
      return [{bounds,select:bindRobotLod(node,touch)}];
    });
  },[asset]);
  useFrame(({camera,gl})=>{
    for(const {bounds,select} of fieldDetail)select(camera,bounds.center,gl.domElement.height,false,bounds.radius);
  });
  const pads=useMemo(()=>frame.court.zones.filter(z=>!z.id.includes('_road_')&&!z.id.includes('_highland_')&&!z.id.includes('_tunnel_')&&!z.id.includes('_fly_'))
    .map(z=>({...z,elevation:toHeight(frame,z.x,z.y)})),[frame.court]);
  const floor=useMemo(()=>touch&&frame.court.layout_revision&&pads.length?floorPadBatch(pads,ZONE_TINTS):null,[pads,frame.court.layout_revision]);
  useEffect(()=>()=>floor?.geometry.dispose(),[floor]);
  useFrame(()=>floor?.update(feed.current.frame?.zones));
  return <group><primitive object={asset}/>
    <DartStations court={frame.court} feed={feed}/>
    <SupplyTags court={frame.court} asset={asset}/>
    <ResourceStation team="red" frame={frame} feed={feed}/>
    <ResourceStation team="blue" frame={frame} feed={feed}/>
    <MapDetails court={frame.court}/>{floor?<mesh geometry={floor.geometry}>
      <meshBasicMaterial vertexColors transparent depthWrite={false}/>
    </mesh>:pads.map(z=><Zone key={z.id} {...z} feed={feed} floorOnly={!!frame.court.layout_revision}/>)}</group>;
}
function Zone({id,x,y,radius,elevation,feed,floorOnly}:{id:string;x:number;y:number;radius:number;elevation:number;feed:MutableRefObject<RenderFeed>;floorOnly:boolean}){
  const ring=useRef<THREE.Mesh>(null),pad=useRef<THREE.Mesh>(null),beacon=useRef<THREE.Mesh>(null),tint=useMemo(()=>new THREE.Color(),[]);
  useFrame(({clock})=>{const zone=feed.current.frame?.zones[id];if(!zone)return;const color=tint.copy(zone.owner?ZONE_TINTS[zone.owner]:ZONE_TINTS.neutral);
    if(ring.current)(ring.current.material as THREE.MeshBasicMaterial).color.copy(color);if(pad.current){const m=pad.current.material as THREE.MeshBasicMaterial;m.color.copy(color);m.opacity=.035+Math.abs(zone.progress)*.07;}
    if(beacon.current){const m=beacon.current.material as THREE.MeshStandardMaterial;m.color.copy(color);m.emissive.copy(color);m.emissiveIntensity=zone.contested?1+Math.sin(clock.elapsedTime*12)*.7:.7;}
  });
  return <group position={[x-14,elevation+.016,y-7.5]}><mesh ref={ring} visible={!floorOnly} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[radius-.06,radius,64]}/><meshBasicMaterial color="#d4b57c" transparent opacity={.7} side={THREE.DoubleSide}/></mesh><mesh ref={pad} rotation={[-Math.PI/2,0,0]}><circleGeometry args={[radius-.1,48]}/><meshBasicMaterial color="#d4b57c" transparent opacity={.05} depthWrite={false}/></mesh>{!floorOnly&&<><mesh position={[0,.19,0]}><cylinderGeometry args={[.19,.25,.38,12]}/><meshStandardMaterial color="#71848b" metalness={.7} roughness={.4}/></mesh><mesh ref={beacon} position={[0,.54,0]}><cylinderGeometry args={[.085,.085,.35,12]}/><meshStandardMaterial color="#d4b57c" emissive="#d4b57c"/></mesh></>}</group>;
}

// A lineup-intro camera cut: the overlay names the segment, the camera frames it for `length` seconds.
export type IntroShot={key:string;segment:IntroSegment;length:number};
const ease=(u:number)=>u*u*(3-2*u);
function introCamera(shot:IntroShot,u:number,frame:Frame,camera:THREE.Camera,look:THREE.Vector3){
  const s=shot.segment,e=ease(u);
  if(s.kind==='open'){const a=-1.05+e*1.25,r=7+e*15,h=(1.6+e*14)*1.15;camera.position.set(Math.sin(a)*r,h,Math.cos(a)*r);look.set(0,1.4*(1-e),-.4*e);}
  else if(s.kind==='team'){const side=s.team==='red'?1:-1;camera.position.set(side*(-3.2-2.8*e),(3.6-1.1*e)*1.15,side*(4.8-1.6*e));look.set(side*-11.2,.35,side*.4);}
  else if(s.kind==='faceoff'){camera.position.set(0,(17.5-3*e)*1.15,21.5-3.5*e);look.set(0,0,-.9);}
  else{
    const r=frame.robots.find(r=>r.id===s.id);if(!r)return;
    const hw=frame.robot_models?.[String(r.model_slot??r.slot)],dims=hw?.stowed_m||[.6,.6,.5],size=Math.max(dims[0],dims[1]),tall=dims[2]||.5;
    const p=point(r,0,frame.court.width,frame.court.height),a=r.heading+.8-e*.6,d=(1.35+size*1.9)*(1.12-.22*e),h=Math.max(.6,tall*1.05)+.3*e;
    camera.position.set(p.x+Math.cos(a)*d,p.y+h,p.z+Math.sin(a)*d);
    const half={x:frame.court.width/2+1.5,z:frame.court.height/2+1.5};camera.position.x=THREE.MathUtils.clamp(camera.position.x,-half.x,half.x);camera.position.z=THREE.MathUtils.clamp(camera.position.z,-half.z,half.z);
    look.set(p.x,p.y+tall*.42,p.z);
  }
  // The command station can leave this camera in its overhead orientation during loading.
  camera.up.set(0,1,0);
  camera.lookAt(look);
}
function Director({mode,selected,feed,audio,onCanvas,onRender,shot,pilot,mobile}:{mode:CameraMode;selected:string;feed:MutableRefObject<RenderFeed>;audio?:SoulAudio;onCanvas:(canvas:HTMLCanvasElement)=>void;onRender:()=>void;shot?:IntroShot|null;pilot?:string|null;mobile:HandsetScene|null}){
  const {camera,gl,size}=useThree(),controls=useRef<Controls>(null),target=useMemo(()=>new THREE.Vector3(),[]);const previousMode=useRef('');
  const renderSight=useSightRenderer();
  useEffect(()=>{
    if(!mobile)return;
    const reset=()=>mobile.reset();
    gl.domElement.addEventListener('webglcontextlost',reset);
    return()=>{gl.domElement.removeEventListener('webglcontextlost',reset);reset();};
  },[gl,mobile]);
  const ghost=useMemo(()=>new GhostCamera(),[]);
  useEffect(()=>{
    if(mode==='ghost'&&!pilot&&!shot)return ghost.attach(gl.domElement);
  },[gl,ghost,mode,pilot,shot]);
  const station=useMemo(()=>pilot&&feed.current.frame?.robots.some(r=>r.id===pilot&&r.drones?.length)?new CommandView():null,[pilot,feed]);
  useEffect(()=>()=>station?.dispose(),[station]);
  useFrame(({gl},dt)=>{
    mobile?.plan(gl.getContext(),dt,document.hidden);
    beginSceneFrame(feed.current);groundLenses.delete(feed);
  },-100);
  useEffect(()=>()=>{if(pilot&&groundSight.id===pilot)groundSight.id='';},[pilot]);
  useEffect(()=>endSceneFrame,[]);
  const shadow=useRef({slot:-1,frame:null as Frame|null,generation:'',paused:false,shown:0,meshes:0,casters:0,geometries:-1});
  // Adaptive resolution: the scene is heavy enough that a fixed pixel ratio is wrong on both a
  // 4K desktop and a small laptop. Frame time is sampled and the renderer trades resolution for
  // frame rate inside a narrow band so the pilot sees a steady image either way.
  // `shadow`: the shadow map is refreshed on every n-th rendered frame while the field moves.
  // Sustained frame rate and fast-frame counts are independent. A 60 Hz compositor
  // must not lose pixels just because it is unable to present 120 frames/s.
  const perf=useRef({time:0,frames:0,ratio:1.3,ceiling:1.3,shadow:1,fast:0,cool:0,mode:'',stepFrom:1.3,stepAvg:0,verify:false,hz:60,fastFrames:0,highRefresh:false,link:1,applied:1.3,stamp:'',changes:0,miss:0,feed:'',quiet:0,probeWait:4});
  const look=useMemo(()=>new THREE.Vector3(),[]),cut=useRef({key:'',at:0});
  const ear=useMemo(()=>new THREE.Vector3(),[]),ahead=useMemo(()=>new THREE.Vector3(),[]),up=useMemo(()=>new THREE.Vector3(),[]),origin=useMemo(()=>new THREE.Vector3(),[]);
  const sightRay=useMemo(()=>new THREE.Vector3(),[]);
  // Third-person work camera for the heavy's arm, eased so entering and leaving the work view glides.
  const workEye=useRef({id:'',eye:new THREE.Vector3(),look:null as THREE.Vector3|null});
  // Camera-mode change: the pose the old mode left behind, eased into the new mode's pose.
  const blend=useRef({fromPos:new THREE.Vector3(),fromQuat:new THREE.Quaternion(),t:1});
  const blendTo=useMemo(()=>new THREE.Quaternion(),[]);
  // Scratch for the follow cameras: the chasing pose is rebuilt every rendered frame, so allocating
  // there handed the collector a small vector per frame for no change in the picture.
  const followFocus=useMemo(()=>new THREE.Vector3(),[]),followFrom=useMemo(()=>new THREE.Vector3(),[]),followWanted=useMemo(()=>new THREE.Vector3(),[]);
  // Audience follow: once the pointer takes the camera, `followOrbit` hands the pose to OrbitControls,
  // which keeps the audience's own offset while the target rides the chassis.
  const followOrbit=useRef(false),followId=useRef('');
  // Bearing the follow lens takes: a low-passed copy of the turret yaw (see the `follow` branch).
  const followYaw=useRef({ready:false,id:'',yaw:0});
  const eye=useRef({yaw:0,pitch:0,corrYaw:0});
  // Whether the camera this frame is the cockpit's own lens. Only that feed carries the 5.6.1 picture:
  // the broadcast and follow cameras show the field to spectators, and the heavy's mining and
  // feeding steps are deliberately watched from a third-person chase view, so none of those may be
  // degraded when the team's base takes damage.
  const firstPerson=useRef(false);
  useEffect(()=>onCanvas(gl.domElement),[gl,onCanvas]);
  // Fullscreen resizes the canvas, and three's own `setSize` re-applies the store's pixel ratio.
  // Clearing the bookkeeping makes the next frame hand the resolved feed ratio back to the renderer
  // straight away instead of waiting for the comparison below to notice it. The frame-time window is
  // dropped as well: the transition itself is a long frame, and averaging it in used to buy a step
  // down the resolution ladder for nothing.
  useEffect(()=>{const sync=()=>{perf.current.applied=-1;perf.current.time=0;perf.current.frames=0;};document.addEventListener('fullscreenchange',sync);return()=>document.removeEventListener('fullscreenchange',sync);},[]);
  useEffect(()=>{const restore=()=>{gl.shadowMap.needsUpdate=true;};gl.domElement.addEventListener('webglcontextrestored',restore);return()=>gl.domElement.removeEventListener('webglcontextrestored',restore);},[gl]);
  useFrame(({clock},dt)=>{
    // Reset first: every branch below either leaves the camera on a spectator/third-person pose or
    // marks it as the cockpit lens, so the resolution controller reads the truth for this frame.
    firstPerson.current=false;
    if(pilot)groundSight.id='';
    // Restore the normal depth range even on a cut to the intro or commander view.
    const driving=mode==='fpv'&&!station&&!shot?feed.current.frame:null;
    const driver=driving?.robots.find(r=>r.id===selected);
    const concept=driver?.model_asset===HEAVY_CONCEPT||driver?.model_asset===HEAVY_DUAL;
    const workCamera=driving&&driver?.alive&&concept&&driver.launcher==='installing';
    const cam=camera as THREE.PerspectiveCamera;
    const lens=driver&&!workCamera?groundLenses.get(feed):undefined;
    const maxNear=mode==='ghost' ? .025 : groundNear(driver);
    const clearance=lensClearances.get(feed);
    if(!lens)clearance?.reset();
    const near=lens&&clearance?clearance(lens.base,lens.position,FPV_FOV,cam.aspect,maxNear):maxNear;
    if(cam.near!==near){cam.near=near;cam.updateProjectionMatrix();}
    if(station){
      firstPerson.current=mode==='fpv';
      previousMode.current='command';
      camera.position.set(0,32,0);
      camera.up.set(0,0,-1);
      camera.lookAt(0,0,0);
      return;
    }
    // The intro owns the camera; the chosen broadcast mode resumes from its default framing afterwards.
    if(shot){const f=feed.current.frame;if(cut.current.key!==shot.key)cut.current={key:shot.key,at:clock.elapsedTime};if(f)introCamera(shot,Math.min(1,(clock.elapsedTime-cut.current.at)/Math.max(.2,shot.length)),f,camera,look);previousMode.current='intro';return;}
    let boreReference:THREE.Vector3|undefined;
    const scoped=mode==='fpv'&&driver?.alive&&lobScope.active;
    const fov=mode==='fpv'?FPV_FOV:BROADCAST_FOV;
    const far=mode==='fpv'?160:220;
    if(cam.fov!==fov||cam.far!==far){cam.fov=fov;cam.far=far;cam.updateProjectionMatrix();}
    // Every mode below writes its own camera pose; `settle` then eases out of the pose the previous
    // mode left behind, so first person → follow → broadcast is one continuous move, not a cut.
    const blendQ=blend.current;
    const settle=()=>{
      if(blendQ.t>=1)return;
      blendQ.t=Math.min(1,blendQ.t+dt/TRANSITION_S);
      const a=blendQ.t*blendQ.t*(3-2*blendQ.t);
      camera.position.lerp(blendQ.fromPos,1-a);
      blendTo.copy(camera.quaternion);
      camera.quaternion.copy(blendQ.fromQuat).slerp(blendTo,a);
    };
    // Restarting the ease is what makes moves *inside* one mode (the heavy's shoulder camera) glide
    // too: the branch below swaps the pose, and the blend carries the eye across from where it was.
    const restart=()=>{blendQ.fromPos.copy(camera.position);blendQ.fromQuat.copy(camera.quaternion);blendQ.t=0;};
    if(previousMode.current!==mode){
      // The camera still holds the old mode's pose here, so that is what the move starts from.
      // A new driving session opens directly on the lens. Never reveal the spectator camera.
      if(!previousMode.current&&pilot)blendQ.t=1;
      else restart();
      previousMode.current=mode;
      followOrbit.current=false;
      // Entering the follow mode takes the turret's bearing as it is instead of easing across every
      // aim change that happened while another camera was live.
      followYaw.current.ready=false;
      if(mode==='orbit'){camera.position.set(...BROADCAST_EYE);controls.current?.target.set(...BROADCAST_TARGET);}}
    // Reset spectator controls after leaving a rolled cockpit.
    if(mode!=='top'&&mode!=='fpv')camera.up.set(0,1,0);
    if(mode==='ghost'&&!pilot&&feed.current.frame){
      blendQ.t=1;
      ghost.step(camera,feed.current.frame.court,dt);
    }
    // The top view is written every frame, not once on the switch: the transition eases from the
    // previous pose back over the new one, so a one-shot pose would be pulled away and the camera
    // would park at the old angle. The distance fits the whole court on whichever axis is tighter,
    // so the overhead view looks the same in every window shape.
    if(mode==='top'){
      const court=feed.current.frame?.court;
      const w=court?.width??28,h=court?.height??15;
      const tanV=Math.tan(THREE.MathUtils.degToRad(cam.fov)/2),tanH=tanV*Math.max(.2,cam.aspect);
      // The overhead scan frames the field at `TOP_SCAN_SCALE` of the largest size that fits: the
      // broadcast plates sit along the top of the canvas, so a field that just touched the frame edge
      // had its far half behind them.
      const dist=Math.max((h/2+1.6)/tanV,(w/2+1.6)/tanH,6)/TOP_SCAN_SCALE;
      camera.position.set(0,dist,0);
      camera.up.set(0,0,-1);
      camera.lookAt(0,0,0);
    }
    if(mode==='cinematic'){const a=clock.elapsedTime*.052;camera.position.set(Math.sin(a)*26,CINEMATIC_EYE,Math.cos(a)*24);camera.lookAt(0,0,0);}
    // The selected rig has already posed its joints, suspension and recovery for this draw.
    if(mode==='fpv'){const f=driving,r=driver;if(f&&r){
      // Wrecks still move. Keep riding the posed lens through the entire fall.
      const own=pilot&&pilot===r.id;
      const was=feed.current.previous?.robots.find(o=>o.id===r.id)||r,alpha=liveAlpha(feed.current);
      const hd=(was.heading??r.heading??0)+yawDelta(was.heading??r.heading??0,r.heading??0)*alpha;
      // Only the bench swap detaches the view. Picking and feeding the core
      // stay on the posed VT03, including the handoff back to manual aim.
      if(workCamera){
        const view=workEye.current;
        if(view.id!==r.id){restart();view.id=r.id;view.look=null;view.eye.copy(camera.position);}
        const focus=point(r,.40,f.court.width,f.court.height);
        if(!view.look)view.look=focus.clone();
        else view.look.lerp(focus,dampFactor(6,dt));
        const bearing=hd+.75,back=1.65;
        workEyeAt.set(view.look.x-Math.cos(bearing)*back,view.look.y+1.15,view.look.z-Math.sin(bearing)*back);
        workEyeAt.x=THREE.MathUtils.clamp(workEyeAt.x,-f.court.width/2+.6,f.court.width/2+.6);
        workEyeAt.z=THREE.MathUtils.clamp(workEyeAt.z,-f.court.height/2+.6,f.court.height/2+.6);
        view.eye.lerp(workEyeAt,dampFactor(3,dt));
        camera.position.copy(view.eye);
        camera.up.set(0,1,0);camera.lookAt(view.look);
        settle();
        return;
      }
      workEye.current.id='';
      firstPerson.current=true;
      if(lens){
        // No second smoothing, world-up lookAt or extra pitch shake on a rigid mount.
        blendQ.t=1;
        rideLens(camera,lens,own&&scoped?lobScope:undefined,r.alive&&r.role==='heavy');
        lastEyeRaw.y=camera.position.y;
        camera.getWorldDirection(sightRay);
        eye.current.yaw=Math.atan2(sightRay.z,sightRay.x);
        eye.current.pitch=Math.atan2(sightRay.y,Math.hypot(sightRay.x,sightRay.z));
        if(own){
          const dx=f.court.width/2,dz=f.court.height/2;
          groundSight.id=r.id;
          groundSight.yaw=eye.current.yaw;
          groundSight.pitch=eye.current.pitch;
          groundSight.eye[0]=camera.position.x+dx;
          groundSight.eye[1]=camera.position.z+dz;
          groundSight.eye[2]=camera.position.y;
          groundSight.muzzle[0]=lens.muzzle.x+dx;
          groundSight.muzzle[1]=lens.muzzle.z+dz;
          groundSight.muzzle[2]=lens.muzzle.y;
          if(r.model_slot===2774)boreReference=lens.reference;
        }
      }else if(r.role==='aerial'){
        // Legacy aerial observer. The command station and drone feeds use their own director.
        const yaw=was.aim+yawDelta(was.aim,r.aim)*alpha;
        const pitch=THREE.MathUtils.lerp(was.pitch,r.pitch,alpha);
        camera.up.set(0,1,0);
        robotWorld(feed.current,r,alpha,camera.position);
        camera.position.y+=(r.muzzle_height_m??.5)*FPV_EYE_LIFT;
        camera.lookAt(sightRay.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch)).add(camera.position));
      }
    }}
    if(mode==='follow'){
      const f=feed.current.frame;
      if(f){
        // Audience grab: from the first drag or wheel the pose belongs to OrbitControls, which keeps
        // the audience's own angle and distance around the chassis instead of the scripted chase.
        if(followId.current!==selected){followId.current=selected;followOrbit.current=false;}
        const orbiting=followOrbit.current&&!pilot;
        // A drone is followed as a body of its own. Selecting the hangar does not park the camera on
        // the hangar either: it rides the lead drone, while every drone of that hangar is ringed.
        const onField=droneOnField(f,selected);
        const hangar=onField?null:f.robots.find(r=>r.id===selected&&r.role==='aerial');
        const drone=onField?.drone??leadDrone(hangar);
        if(drone){
          const owner=onField?.robot??hangar!;
          const previous=feed.current.previous?.robots.find(r=>r.id===owner.id)?.drones?.find(d=>d.id===drone.id)||drone;
          const alpha=liveAlpha(feed.current);
          const focus=followFocus.set(drone.x-f.court.width/2,drone.z||0,drone.y-f.court.height/2).lerp(followFrom.set(previous.x-f.court.width/2,previous.z||0,previous.y-f.court.height/2),1-alpha);
          target.lerp(focus,dampFactor(8,dt));
          if(orbiting){controls.current?.target.copy(target);}
          else{
            const speed=Math.hypot(drone.vx,drone.vy),angle=speed>.15?Math.atan2(drone.vy,drone.vx):droneYaw(drone.quaternion);
            const desired=followWanted.copy(target);desired.x-=Math.cos(angle)*DRONE_FOLLOW_BACK;desired.y+=DRONE_FOLLOW_EYE;desired.z-=Math.sin(angle)*DRONE_FOLLOW_BACK;
            desired.x=THREE.MathUtils.clamp(desired.x,-f.court.width/2+.6,f.court.width/2-.6);
            desired.z=THREE.MathUtils.clamp(desired.z,-f.court.height/2+.6,f.court.height/2-.6);
            camera.position.lerp(desired,dampFactor(4,dt));camera.lookAt(target);
          }
        }else{
          const r=f.robots.find(r=>r.id===selected);
          if(r){
            target.lerp(followFocus.set(r.x-f.court.width/2,(r.z||0)+.40,r.y-f.court.height/2),dampFactor(6,dt));
            if(orbiting){controls.current?.target.copy(target);}
            else{
              // The follow lens rides the gimbal, not the hull. A robot spinning its chassis (小陀螺)
              // turns its `heading` for seconds at a time and a camera keyed to it orbits the machine
              // for as long as the spin lasts; `aim` is the absolute turret yaw, so the view only
              // turns when the gun is re-aimed. The turret itself still sweeps at up to a few tens of
              // degrees a second while it tracks a target through a spin, so the bearing the camera
              // takes is a low-passed copy of it: the spectator sees where the gun is pointing
              // without the picture chasing every slew.
              const angle=r.aim??r.heading;
              if(!followYaw.current.ready||followYaw.current.id!==r.id){
                followYaw.current={ready:true,id:r.id,yaw:angle};
              }else{
                followYaw.current.yaw+=yawDelta(followYaw.current.yaw,angle)*dampFactor(FOLLOW_YAW_RATE,dt);
              }
              const yaw=followYaw.current.yaw,desired=followWanted.copy(target);
              desired.x-=Math.cos(yaw)*FOLLOW_BACK;desired.y+=FOLLOW_EYE;desired.z-=Math.sin(yaw)*FOLLOW_BACK;
              desired.x=THREE.MathUtils.clamp(desired.x,-f.court.width/2+.6,f.court.width/2-.6);
              desired.z=THREE.MathUtils.clamp(desired.z,-f.court.height/2+.6,f.court.height/2-.6);
              camera.position.lerp(desired,dampFactor(3,dt));camera.lookAt(target);
            }
          }
        }
      }
    }
    settle();
    const marker=tdtSight.marker;
    if(marker){
      if(boreReference){
        camera.updateMatrixWorld();
        const pos=boreReference.project(camera);
        const visible=Math.abs(pos.x)<1&&Math.abs(pos.y)<1&&Math.abs(pos.z)<1;
        marker.style.visibility=visible?'visible':'hidden';
        if(visible){
          marker.style.left=((1+pos.x)*50).toFixed(3)+'%';
          marker.style.top=((1-pos.y)*50).toFixed(3)+'%';
        }
      }else marker.style.visibility='hidden';
    }
  });
  // Adaptive resolution and the 5.6.1 logistics link run in their own frame callback. The first-person
  // arm and mining views return early from the camera director, but they show the same FPV feed, so
  // the resolution trade and the base-damage degradation have to apply to every one of them.
  useFrame(({gl,size},dt)=>{
    // Sample ~1 s of frames and move the pixel ratio one notch toward the frame-time target.
    const p=perf.current;
    // Table 5-19: a damaged own base lowers the *first-person feed* to λ² of its pixels, so each side
    // of the canvas backing store scales by λ. Only the cockpit lens carries that feed: the broadcast,
    // follow cameras, the intro shots and the heavy's third-person mining/feeding chase view
    // all keep full clarity, and the cockpit HUD is DOM above the canvas so it is never scaled either.
    // `p.ratio` keeps the link-independent adaptive quality and λ multiplies what is actually drawn:
    // capping the ceiling alone made the damage invisible on a client that had already stepped down
    // for frame time.
    const fpvFrame=feed.current.frame,fpvTeam=fpvFrame?.robots.find(r=>r.id===selected)?.team;
    const link=mode==='fpv'&&firstPerson.current&&fpvTeam?fpvResolutionScale(fpvFrame,fpvTeam):1;
    p.ceiling=mode==='fpv'?FPV_DPR[1]:BROADCAST_DPR[1];
    if(options.quality==='performance')p.ceiling=Math.min(p.ceiling,.8);
    else if(options.quality==='balanced'&&!touch)p.ceiling=Math.min(p.ceiling,mode==='fpv'?1:1.0625);
    if(touch){
      // Bound the drawing buffer on tablets and leave HUD text at native resolution.
      if(!mobile?.drawing)return;
      dt=mobile.drawDelta;
      const pixels=mobile.overloaded?290000:950000;
      p.ceiling=Math.min(p.ceiling,window.devicePixelRatio,Math.sqrt(pixels/Math.max(1,size.width*size.height)));
      if(mobile.overloaded)p.ceiling=Math.min(p.ceiling,.75);
    }
    if(p.ratio>p.ceiling)p.ratio=p.ceiling;
    const applied=p.ratio*link;
    // The buffer is set on the renderer directly, never through R3F's `setDpr`: the store's dpr is
    // compared against the `<Canvas dpr>` prop on *every* React render, and this tree re-renders about
    // eight times a second while a snapshot stream is running — each of those renders put the sharp
    // prop value back over the degraded one, so the picture only looked blurred for a moment at a
    // time. Leaving `viewport.dpr` at the prop's own value means `configure()` never disagrees with
    // it, and nothing but a canvas resize (which three handles through `setPixelRatio`) changes the
    // ratio underneath us. `setPixelRatio` also re-applies the drawing-buffer size, so the CSS size
    // stays the viewport's and the browser scales the smaller buffer up with linear filtering.
    // The target is quantized to 1/32 of a device pixel: a fraction of a per-cent from the link or
    // the frame-time controller must not rebuild the drawing buffer, because every rebuild is a fresh
    // GPU allocation that lands as a dropped frame.
    const setRatio=(value:number)=>{
      const target=Math.round(value*32)/32;
      if(Math.abs(gl.getPixelRatio()-target)>.005){gl.setPixelRatio(target);p.changes++;}
    };
    setRatio(applied);
    p.applied=applied;p.link=link;
    // Published for diagnostics, and only when it changes: writing canvas attributes every frame
    // dirties the element (and its accessibility node) a hundred times a second for no reason.
    // `fpvFeed` names the lens ('fpv' is the cockpit), while `fpvScale` carries the 5.6.1 factor, so
    // a full-health cockpit reads `fpv` with `1.000` rather than looking like a third-person view.
    const feedKind=mode==='fpv'&&firstPerson.current?'fpv':'other';
    const stamp=`${feedKind}/${link.toFixed(3)}/${applied.toFixed(3)}`;
    if(stamp!==p.stamp){
      p.stamp=stamp;
      gl.domElement.dataset.fpvFeed=feedKind;
      gl.domElement.dataset.fpvScale=link.toFixed(3);
      gl.domElement.dataset.renderDpr=applied.toFixed(3);
    }
    // A camera-mode change (or a hidden window resuming) leaves a window of samples that belong to a
    // different workload; starting fresh keeps the first decision of a mode from being made on the
    // previous mode's frame times. A hitch (fullscreen resize, shader compile, a replay snapshot being
    // decoded) poisons the window it lands in, so that window is thrown away instead of averaged: the
    // only thing a transition used to accomplish here was one step down the resolution ladder.
    if(p.mode!==mode){p.mode=mode;p.time=0;p.frames=0;p.fastFrames=0;p.fast=0;p.cool=0;p.verify=false;p.highRefresh=false;p.shadow=mode==='fpv'?2:1;p.miss=0;}
    // Count sustained overload, but discard a suspended tab or a loading stall.
    if(dt>.25){p.time=0;p.frames=0;p.fastFrames=0;}
    else{
      p.time+=dt;p.frames++;
      if(dt>1/400&&dt<1/100)p.fastFrames++;
    }
    if(p.time>=1){
      const avg=p.time/p.frames;
      p.hz=1/avg;
      // Learn whether the compositor can present high refresh, then target a steady
      // 144 in the cockpit. Keep the original thresholds on slower displays.
      if(!touch&&p.fastFrames>p.frames/5)p.highRefresh=true;
      p.time=0;p.frames=0;p.fastFrames=0;
      const high=mode==='fpv'&&p.highRefresh;
      const slow=high?1/140:SLOW_FRAME_S,fast=high?.88/FPV_TARGET:FAST_FRAME_S;
      if(p.cool>0)p.cool-=1;
      // Pixels are only one of the ways to miss the budget. A frame that is bound by draw submission
      // (or by the browser's own compositing) runs just as slow at half the resolution, so the window
      // after a step down is checked: when it is not measurably faster the sharper ratio comes back
      // and further steps wait out a cool-down instead of blurring the field for nothing.
      if(p.verify){
        p.verify=false;
        // On a 144 Hz display a change from 133 to 143 FPS is already
        // successful. Requiring 10% would undo it and lock out the controller.
        if(avg>p.stepAvg*.9&&!(high&&avg<=slow)){
          p.ratio=Math.min(p.stepFrom,p.ceiling);setRatio(p.ratio*link);p.applied=p.ratio*link;p.cool=20;p.fast=0;
          // The sharper ratio was not faster in practice: wait longer before probing again.
          p.probeWait=Math.min(32,p.probeWait*2);
        }
      }
      const floor=touch?Math.min(1,p.ceiling):p.ceiling*SLOW_FLOOR;
      let next=p.ratio;
      // A single slow window (a snapshot decode, a shader compile, a hitched transition) is never worth
      // rebuilding the drawing buffer for, in any view: two consecutive windows have to miss.
      p.miss=avg>slow?p.miss+1:0;
      if(p.cool>0)p.fast=0;
      else if(avg>slow&&p.miss>=2){p.fast=0;p.cool=1;next=Math.max(floor,p.ratio-(avg>slow*1.6?.2:.1));}
      else if(avg<fast){if(++p.fast>=2){p.fast=0;next=Math.min(p.ceiling,p.ratio+.08);}}
      else p.fast=0;
      // A ratio between the two thresholds is neither slow nor fast enough to move, so a step down
      // taken during an earlier hitch would keep the picture soft forever. Every few quiet windows one
      // step is tried on its own; a failed attempt doubles the wait, so a machine that really cannot
      // afford the pixels settles instead of stepping up and down in a loop.
      p.quiet=avg>slow?0:p.quiet+1;
      if(next<=p.ratio&&p.ratio<p.ceiling-.01&&p.quiet>=(high?Math.max(20,p.probeWait):p.probeWait)){next=Math.min(p.ceiling,p.ratio+.08);p.quiet=0;}
      if(Math.abs(next-p.ratio)>.01){
        if(next<p.ratio){p.stepFrom=p.ratio;p.stepAvg=avg;p.verify=true;}
        if(next>p.ratio)p.probeWait=4;
        p.ratio=next;setRatio(next*link);p.applied=next*link;
      }
      // The shadow pass is the first cost to give up when frames are already slow, but only down to
      // every fourth frame: a map refreshed a few times a second leaves each robot's shadow trailing a
      // step behind it, which reads as lag rather than as a cheaper picture. The thresholds are
      // absolute milliseconds so they mean the same thing on a 60 Hz and a 240 Hz panel.
      p.shadow=touch?(avg>.026?5:avg>.018?4:3):mode==='fpv'?(high&&p.hz>=90?3:2):
        avg>.026?Math.min(4,p.shadow+1):avg<.018?Math.max(1,p.shadow-1):p.shadow;
      // Keep the moving shadow near 36 Hz on fast displays, with full-rate poses.
      if(options.quality!=='high'&&!touch)
        p.shadow=Math.max(p.shadow,Math.min(4,Math.round(p.hz/(options.quality==='performance'?25:36))));
    }
  });
  // Per-frame publish of the interpolation phase, so a stutter can be read off the live page
  // (`soulMotion.alpha` / `age`) instead of guessed at from a screen recording. The record is
  // reused: this runs every frame, so it must not hand the collector an object per frame. `frame` is
  // the live snapshot itself (a reference, not a copy) so a cockpit experiment can read the same
  // robots and fixtures the HUD does.
  useFrame(()=>{
    const m=soulMotion;
    // `alpha` is the playhead the picture is drawn at; `alphaRaw` is the phase the packets alone would
    // give. Their difference on a live page is exactly how much arrival jitter the playhead absorbed.
    m.alpha=liveAlpha(feed.current);m.alphaRaw=feedAlpha(feed.current);
    m.age=Math.round(performance.now()-feed.current.received);m.pace=feed.current.pace??null;
    m.aimYaw=eye.current.yaw;m.aimPitch=eye.current.pitch;m.corrYaw=eye.current.corrYaw;m.cmdYaw=pilotAim.yaw;m.mode=mode;
    // The drawn eye height next to the height the engine reported: a cockpit that still feels like it
    // is bobbing can be read off these two numbers (`eyeY` vs `eyeRawY`) instead of a screen recording.
    m.eyeY=camera.position.y;m.eyeRawY=lastEyeRaw.y;
    m.steerRuns=pilotAim.runs;m.steerStep=pilotAim.step;m.frameNo=(m.frameNo??0)+1;
    m.frame=feed.current.frame;
    (window as unknown as {soulMotion?:unknown}).soulMotion=m;
    endSceneFrame();
  },2);
  useFrame(()=>{if(!audio?.enabled)return;const focus=mode==='orbit'?controls.current?.target||origin:mode==='follow'?target:origin;ear.copy(camera.position).sub(focus);ear.setLength(Math.min(ear.length(),9)).add(focus);camera.getWorldDirection(ahead);up.set(0,1,0).applyQuaternion(camera.quaternion);audio.listen(ear,ahead,up,feed.current.frame?.court);});
  const rotorSample=useRef<Frame|null>(null);
  useFrame(()=>{
    if(!audio)return;
    const frame=feed.current.frame;
    if(mobile&&frame&&frame===rotorSample.current)return;
    rotorSample.current=audio.enabled&&audio.context?.state==='running'?frame:null;
    audio.drones(frame);
  },-2);
  // A fixed directional light does not need new shadows for camera motion, only for moving casters.
  // At 144 Hz refresh moving shadows at 48 Hz, with full-rate pose interpolation.
  // Still refresh on generation, pause and seek, even when the camera is static.
  useFrame(({gl,scene,camera})=>{
    if(mobile&&!mobile.drawing)return;
    const f=feed.current,s=shadow.current;
    const cadence=mobile?.overloaded?8:perf.current.shadow;
    const slot=(s.slot+1)%cadence;
    if(f.generation!==s.generation||f.paused!==s.paused||(f.paused?f.frame!==s.frame:slot===0)){
      gl.shadowMap.needsUpdate=true;s.frame=f.frame;s.generation=f.generation;s.paused=f.paused;
    }
    s.slot=slot;
    // The plates are billboards, and this is the only point in the frame where the camera pose is
    // final: the director above has just written it, and nothing else touches it until the draw. The
    // size of a plate is fitted against that same pose, so a follow camera never scales a bar with a
    // frame-old distance.
    alignBillboards(camera,size);
    // The frame is drawn either straight to the canvas or, with the lobbed-fire sight on the eye,
    // through the lens pass that magnifies the aperture and keeps the rest of the field plain.
    const hangar=station&&f.frame?.robots.find(r=>r.id===pilot);
    if(station&&hangar&&f.frame)station.draw(gl,scene,f.frame,hangar,size.width,size.height,f.hangarGimbal);
    else {
      if(mobile){
        camera.updateMatrixWorld();
        mobile.lens.setFromProjectionMatrix(mobile.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      }
      renderSight(scene as THREE.Scene,camera as THREE.PerspectiveCamera,size.width,size.height,FPV_FOV,mode==='fpv');
    }
    mobile?.submitted(gl.getContext());
    if(mobile&&!webBuild){
      if(f.paused||!f.frame?.tick)mobile.stats.reset();
      else {
        const report=mobile.stats.draw(performance.now());
        if(report)console.info('SOUL_DRAW',JSON.stringify(report));
      }
    }
    // Draw-call accounting for the diagnostics panel: it is the cheapest way to tell an aliasing
    // bound frame from a geometry bound one without a profiler. The scene census (how many meshes,
    // materials and textures the court is built from) is what says whether a frame is bound by draw
    // calls rather than by shading, so it rides along with the same sample.
    if((s.shown=(s.shown??0)+1)%30===0){
      const r=gl.info.render;
      if(s.geometries!==gl.info.memory.geometries||s.shown%240===0){
        s.geometries=gl.info.memory.geometries;s.meshes=0;s.casters=0;
        scene.traverse(o=>{if((o as THREE.Mesh).isMesh){s.meshes++;if(o.castShadow)s.casters++;}});
      }
      const {meshes,casters}=s,high=mode==='fpv'&&perf.current.highRefresh;
      (window as unknown as {soulRender?:unknown}).soulRender={calls:r.calls,triangles:r.triangles,frame:r.frame,dpr:perf.current.ratio,
        feedScale:perf.current.link,effectiveDpr:perf.current.applied,ratioChanges:perf.current.changes,
        refreshHz:Math.round(perf.current.hz),targetHz:high?FPV_TARGET:displayRate(perf.current.hz),
        // The frame time the resolution controller reacts to, not the panel rate it used to chase.
        budgetMs:Math.round((high?1/FPV_TARGET:SLOW_FRAME_S)*100000)/100,slowFloor:SLOW_FLOOR,probeWait:perf.current.probeWait,
        meshes,shadowCasters:casters,materials:gl.info.memory.geometries,textures:gl.info.memory.textures,shadowEvery:cadence,
        eye:[camera.position.x,camera.position.y,camera.position.z].map(v=>Math.round(v*100)/100),up:[camera.up.x,camera.up.y,camera.up.z]};
      // Same census, but the live objects behind it: an ablation in the console (hide the robots,
      // turn the shadow pass off) is the quickest way to tell what a slow frame is actually paying for.
      (window as unknown as {soulDebug?:unknown}).soulDebug={gl,scene,camera};
    }
    // Copy the just-rendered frame synchronously, before WebGL releases its buffer.
    onRender();
  },1);
  return <OrbitControls ref={controls} enabled={(mode==='orbit'||(mode==='follow'&&!pilot))&&!shot} enablePan={mode!=='follow'} onStart={()=>{if(mode==='follow'&&!pilot){followOrbit.current=true;blend.current.t=1;controls.current?.target.copy(target);}}} enableDamping dampingFactor={.075} maxPolarAngle={Math.PI*.47} minDistance={1.5} maxDistance={72} target={BROADCAST_TARGET}/>;
}

class SceneBoundary extends Component<{children:ReactNode;onRetry:()=>void;audio?:SoulAudio},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(){this.props.audio?.drones(null);}
  render(){return this.state.failed?<div className="scene-recovery"><p>战场模型暂时无法加载</p><button onClick={()=>{this.props.onRetry();this.setState({failed:false});}}>重新加载战场</button></div>:this.props.children;}
}
// Everything the scene tree is built from, as one comparable string: the 20 Hz frame updates only
// move robots inside `feed`, so rebuilding the React tree for each of them is wasted work.
function sceneSignature(frame:Frame){
  // The native referee supplies station poses on the first simulation step.
  let key=`${frame.bases.red.step_base_armor?BASE_RECEIVER:''}|${frame.teams.red.resource_units?.length??0},${frame.teams.blue.resource_units?.length??0}|${runeAsset(frame)??''}|${frame.season??''}|${frame.rules}|${frame.court.layout_revision??''}|${frame.court.width}x${frame.court.height}|${frame.court.structure_assets?.base??''}|${frame.court.structure_assets?.core??''}|${frame.court.assembly_frames?'a':''}${frame.runes?'r':''}${frame.outposts?'o':''}`;
  for(const r of frame.robots)key+=`|${r.id},${r.team},${r.role},${r.model_slot},${r.model_asset??''},${r.drones?.length??0}`;
  return key;
}

function MobileBatches({lens,signature}:{lens:THREE.Frustum;signature:string}){
  const scene=useThree(s=>s.scene);
  useLayoutEffect(()=>batchMobileHardware(scene,lens,fieldDetailNodes),[scene,lens,signature]);
  return null;
}
// Shader programs are built on the first frame that draws a material. With a full court and a
// dozen robots that first frame is a long stall, and it used to land exactly when the match
// started. `compileAsync` walks the tree and compiles every program through the parallel shader
// compiler, so the work happens off the critical path during the pre-match countdown instead of
// dropping a one-second frame on the first rendered tick.
function Prewarm({feed,onReady,mobile}:{feed:MutableRefObject<RenderFeed>;onReady?:()=>void;mobile:MobileFrames|null}){
  const {gl,scene,camera}=useThree(),done=useRef('');
  useFrame(()=>{
    const generation=feed.current.generation;
    if(mobile)mobile.prepared=generation;
    if(!generation||generation===done.current)return;
    done.current=generation;
    // WebView can implement compileAsync synchronously. Only compile visible
    // materials on first draw instead of blocking on every off-screen rig.
    if(touch)return;
    void gl.compileAsync(scene,camera).then(()=>{
      if(done.current===generation)sortMatchSurfaces(gl,scene);
    }).catch(()=>undefined);
  });
  // Suspense mounts this component together with all the GLBs. Wait until the director
  // has actually drawn them (priority 1) before allowing the player clock to start.
  const shown=useRef('');
  useFrame(()=>{
    const {generation,frame}=feed.current;
    if(!onReady||!frame||!generation||shown.current===generation||gl.getContext().isContextLost())return;
    if(mobile&&mobile.completed!==generation)return;
    if(mobile)sortMatchSurfaces(gl,scene);
    shown.current=generation;
    onReady();
  },3);
  return null;
}

interface CourtSceneProps {
  frame:Frame;
  feed:MutableRefObject<RenderFeed>;
  mode:CameraMode;
  selected:string;
  audio?:SoulAudio;
  onSelect:(id:string)=>void;
  onCanvas:(canvas:HTMLCanvasElement)=>void;
  onRender:()=>void;
  onReady?:()=>void;
  shot?:IntroShot|null;
  pilot?:string|null;
  jumpMarks?:MutableRefObject<boolean>;
}

function DartFlights({feed}:{feed:MutableRefObject<RenderFeed>}){
  const launcher=useGLTF(DART_ASSET).scene;
  const fleet=useMemo(()=>createDartFleet(launcher),[launcher]);
  useEffect(()=>()=>disposeDartFades(fleet),[fleet]);
  useFrame(()=>{
    const {frame,previous}=feed.current;
    if(!frame)return;
    updateDartFlights(fleet,frame,previous,liveAlpha(feed.current),feed.current.hangarGimbal?.dartCamera);
  });
  return <primitive object={fleet}/>;
}

function CourtSceneView({frame,feed,mode,selected,audio,onSelect,onCanvas,onRender,onReady,shot,pilot,jumpMarks}:CourtSceneProps){
  const mobile=useMemo(()=>touch?new HandsetScene():null,[]);
  useEffect(()=>{if(mobile)void preloadRobotLod();},[mobile]);
  // A pilot sees the field through a first-person HUD, so the broadcast plates — enemy health bars,
  // structure bars, mechanism prompts — are switched off with the same flag.
  const hud=!pilot;
  const commander=pilot?frame.robots.find(r=>r.id===pilot&&r.drones?.length):null;
  // Keep models mounted. CommandView masks bodies per lens without rebuilding assets.
  const bodies=frame.robots;
  const bounce=useMemo(()=>fieldLighting(frame.robots.length,mobile??undefined),[frame.robots.length,mobile]);
  function retry(){useGLTF.clear([STATION_ASSET,DART_ASSET]);for(const url of new Set([STEP_FIELD,STEP_OUTPOST,BASE_RECEIVER,runeAsset(frame)??STEP_RUNE,...Object.values(frame.court.structure_assets||{}),...frame.robots.map(r=>r.model_asset||`/assets/robot-${r.role}.glb`),...frame.robots.filter(r=>r.drones?.length&&r.model_asset).map(r=>r.model_asset!.replace('/robot-','/drone-'))]))useGLTF.clear(url);}
  // Resolution is the largest single cost in this scene: the court fills the screen with merged
  // geometry, so capping the device pixel ratio near 1.25 cuts fragment work by roughly 40%
  // versus the previous 1.6 ceiling without a visible change at normal viewing distance.
  // Keep R3F's shadow type identical across the ceremony / pilot switch.
  // The boolean default reapplies PCFSoft on configure, invalidating the
  // PCF programs warmed at mount when off-screen chassis enter the view.
  const dpr=touch?1:mode==='fpv'?FPV_DPR:BROADCAST_DPR;
  // The court always fills its canvas. Only the DOM instruments above it
  // need alpha. Allow an opaque surface on the mobile compositor.
  return   <SceneBoundary onRetry={retry} audio={audio}><Canvas shadows={options.effects!=='low'&&'percentage'} dpr={dpr} camera={{position:BROADCAST_EYE,fov:42,near:.1,far:220}} gl={{alpha:!touch,antialias:!touch&&options.quality==='high',powerPreference:'high-performance',stencil:false}} onCreated={({gl,scene})=>{gl.shadowMap.autoUpdate=false;gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.03;scene.background=new THREE.Color('#05070b');scene.fog=new THREE.Fog('#05070b',55,150);
    // Where the draw calls come from, on demand: the render tree is deeply nested, so a flat mesh
    // count says nothing about which subtree to attack. Bucketing by the nearest named ancestor (or the
    // top-level child) is what turns "1175 calls" into "the venue is 400 of them", and the name-stem
    // histogram breaks the leftover "(unnamed)" bucket down by the mesh names the assets actually use.
    (window as unknown as {courtScene?:THREE.Scene}).courtScene=scene;
    (window as unknown as {soulCensus?:()=>unknown}).soulCensus=()=>{      const buckets=new Map<string,{meshes:number;casters:number;tris:number}>();
      const stems=new Map<string,number>();
      const add=(map:Map<string,{meshes:number;casters:number;tris:number}>,key:string,mesh:THREE.Mesh,tris:number)=>{
        const b=map.get(key)??{meshes:0,casters:0,tris:0};
        b.meshes++;if(mesh.castShadow)b.casters++;b.tris+=tris;map.set(key,b);
      };
      scene.traverse(o=>{
        const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
        const tris=mesh.geometry.index?mesh.geometry.index.count/3:(mesh.geometry.attributes.position?.count??0)/3;
        let named:THREE.Object3D|null=null;
        for(let p:THREE.Object3D|null=mesh;p;p=p.parent)if(p.name){named=p;break;}
        add(buckets,named?.name??'(unnamed)',mesh,tris);
        stems.set(mesh.name.replace(/\d+$/,'#')||'(empty)',(stems.get(mesh.name.replace(/\d+$/,'#')||'(empty)')??0)+1);
      });
      return {
        ancestors:[...buckets].map(([name,b])=>({name,meshes:b.meshes,casters:b.casters,tris:Math.round(b.tris)})).sort((a,b)=>b.meshes-a.meshes).slice(0,20),
        names:[...stems].sort((a,b)=>b[1]-a[1]).slice(0,20),
      };
    };}}>
    <CourtLighting season={frameSeason(frame)}/>
    <ArmourHalos lighting={bounce} feed={feed}/>
    <Venue season={frameSeason(frame)} court={frame.court}/>
    {!shot&&jumpMarks&&isJumpView(frame,mode,selected,pilot)&&
      <JumpApproach court={frame.court} feed={feed} pilot={selected} enabled={jumpMarks}/>}
    <Suspense fallback={pilot||touch?null:<Html center><div className="scene-loading">加载 Blender / glTF 资产…</div></Html>}><Prewarm mobile={mobile} feed={feed} onReady={onReady}/><CourtMap frame={frame} feed={feed} bounce={bounce}/><BaseModel team="red" feed={feed} url={frame.court.structure_assets?.base||'/assets/base.glb'}/><BaseModel team="blue" feed={feed} url={frame.court.structure_assets?.base||'/assets/base.glb'}/>{frame.outposts&&<><OutpostModel team="red" feed={feed}/><OutpostModel team="blue" feed={feed}/></>}{frame.runes&&<><RuneModel team="red" feed={feed}/><RuneModel team="blue" feed={feed}/></>}{frame.court.structure_assets?.core&&frame.court.assembly_frames&&<><TechCore team="red" feed={feed} url={frame.court.structure_assets.core}/><TechCore team="blue" feed={feed} url={frame.court.structure_assets.core}/></>}{bodies.map(r=>r.drones?.length&&frame.court.hangars?.[r.team]&&!isCustomAsset(r.model_asset||'')
      ?<HangarDeck key={r.id} robot={r} feed={feed} onSelect={onSelect} groundView={mode==='fpv'&&!commander&&!shot}/>
      :<RobotModel lens={commander?undefined:mobile?.lens} mobile={mobile} lowCockpit={r.model_slot===2774} bounce={bounce} key={r.id} id={r.id} role={r.role} team={r.team} url={r.model_asset||`/assets/robot-${r.role}.glb`} feed={feed} selected={commander?'':selected} onSelect={onSelect} hidden={mode==='fpv'&&r.id===selected&&!commander}/>)}{bodies.filter(r=>r.drones?.length&&r.model_asset).flatMap(r=>r.drones!.map((d,k)=><DroneModel groundView={mode==='fpv'&&!commander&&!shot} key={d.id} robot={r.id} droneId={d.id} index={k} team={r.team} url={r.model_asset!.replace('/robot-','/drone-')} feed={feed} selected={commander&&mode==='fpv'?'':selected} onSelect={onSelect}/>))}
      {mobile&&!commander&&options.effects==='low'&&!bodies.some(r=>isCustomAsset(r.model_asset||''))&&
        <MobileBatches lens={mobile.lens} signature={sceneSignature(frame)}/>}
    </Suspense>
    {/* The world-space plates are DOM overlays (drei `Html`): a pilot has none of them, so they
        are unmounted rather than hidden, which saves both the per-frame DOM updates and the
        broadcast readouts a pilot must not see. */}
    {hud&&<group visible={!shot}>{frame.robots.map(r=><RobotHud key={r.id} id={r.id} team={r.team} feed={feed} focus={selected===r.id} onSelect={onSelect}/>)}
    {(['red','blue'] as const).map(team=><group key={team}><StructureHud team={team} kind="base" feed={feed}/>{frame.outposts&&<StructureHud team={team} kind="outpost" feed={feed}/>}</group>)}</group>}
    {hud&&<CombatText feed={feed}/>}{hud&&frame.runes&&<><RuneBoard feed={feed}/><RuneBurst feed={feed}/></>}
    {hud&&(['red','blue'] as const).map(team=><MechanismHud key={team} team={team} kind="outpost" feed={feed}/>)}
    {/* The capture plate belongs to the world rather than the broadcast furniture: a pilot in a
        third-person view still sees the base-armour countdown on the enemy plateau, and the first
        person lens (or an intro shot) hides it. */}
    {(!mobile||mode!=='fpv')&&(['red','blue'] as const).map(team=><FortressWarning key={team} defender={team} feed={feed} hidden={mode==='fpv'||!!shot||!!commander}/>)}
    {frame.darts&&<DartFlights feed={feed}/>}<SightRig/><group name="command-effects"><Effects feed={feed}/></group><Director mobile={mobile} mode={mode} selected={selected} feed={feed} audio={audio} onCanvas={onCanvas} onRender={onRender} shot={shot} pilot={pilot}/>
  </Canvas></SceneBoundary>;
}
// The scene only needs a new React pass when its structure changes (match, lineup, camera mode);
// per-tick robot motion is read from `feed` inside the render loop.
export const CourtScene=memo(CourtSceneView,(a,b)=>
  a.feed===b.feed&&a.mode===b.mode&&a.selected===b.selected&&a.pilot===b.pilot&&a.shot===b.shot
  &&a.onReady===b.onReady&&a.jumpMarks===b.jumpMarks
  &&a.audio===b.audio&&a.onSelect===b.onSelect&&a.onCanvas===b.onCanvas&&a.onRender===b.onRender
  &&sceneSignature(a.frame)===sceneSignature(b.frame));
if(!webBuild)for(const role of ['hero','engineer','infantry','aerial'])useGLTF.preload('/assets/robot-'+role+'.glb');
