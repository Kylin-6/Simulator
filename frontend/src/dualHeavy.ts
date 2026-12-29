import * as T from 'three';
import type {Frame,Robot,TeamId} from './types';
import {dualLights} from './dualLights';
import {heavyRound} from './heavyFeed';
import {blendArm,feedPointAt,feedCapacity,feedStep,yawLinks,yawPin,jawAngle} from './dualKinematics';
import {armServo,heavyUnit,stationOrientation,RACK_CLEARANCE,HEAVY_BREECH,HEAVY_DEMO_FLIGHT,heavyDemoShot,heavyFeedTravel} from './heavyConcept';
import {axis,bay,bayCentre,bayFold,bayLift,deploy,dock,ease,flat,forwardPitch,gripFrame,gripOrientation,hub,mix,mount,name,openPose,relaxed,seat,sides,solve,V,tucked,reachPitch} from './dualKinematics';

const {lerp,clamp,degToRad}=T.MathUtils;
const UP=V(0,1,0), X=V(1,0,0);
const bayPoint=(side:number,lift=0)=>V(seat,bayCentre+lift,side*bay);
const bayFrame=(side:number)=>new T.Quaternion().setFromAxisAngle(UP,side*Math.PI/2);
const folded=degToRad(80);
const closed=.030; // Ø60 waist on the same 150 mm unit as the pin and dispenser.
const stowed=sides.map(s=>deploy(0,s)),braced=sides.map(tucked);
const open=sides.map(openPose);
const rest=sides.map(relaxed);
const fit=(r:Robot)=>r.launcher==='installed'||r.launcher==='fitted';
const install=(r:Robot)=>fit(r)?1:r.launcher==='installing'?r.launcher_progress??0:0;
const xyz=([x,y,z]:number[])=>V(x,z,y);
type Seats=Partial<Record<TeamId,T.Object3D>>;

// +Z is the robot's right side. Arm 0 is the left arm in 2712's chassis
// coordinates. It always works on the home core, even if the pilot selects 1.
export function bindDualHeavy(root:T.Object3D,studio=false){
  const light=dualLights(root,studio);
  const get=(key:string)=>{
    const o=root.getObjectByName(key);
    if(!o)throw Error('华农26双臂魔改缺少节点 '+key);
    return o;
  };
  const corners=[0,1].map(i=>({pod:get('CornerSlide_'+i),runner:get('Runner_'+i)}));
  function travel(i:number,stroke:number){
    const {pod,runner}=corners[i];
    pod.position.y=-clamp(stroke,-.05,.2);
    runner.position.y=pod.position.y*.5;
    return -pod.position.y;
  }
  const waist=get('Waist'),spine=get('SpinePitch'),yoke=get('ShoulderLevel'),module=get('ChestModule');
  const yawInput=get('DualYawInput'),chain=get('DualYawChain'),roller=get('YawRoller');
  const links:T.InstancedMesh[]=[];
  roller.traverse(o=>{
    if(o instanceof T.Mesh){
      const batch=new T.InstancedMesh(o.geometry,o.material,yawLinks);
      batch.frustumCulled=false;
      links.push(batch);
    }
  });
  roller.visible=false;
  chain.clear().add(...links,roller);
  const start=V(),end=V(),matrix=new T.Matrix4();
  let phase=Infinity;
  function driveYaw(angle:number){
    yawInput.rotation.y=angle;
    if(!chain.visible||phase===angle)return;
    phase=angle;
    for(let i=0;i<yawLinks;i++){
      yawPin(i,angle,start);yawPin(i+1,angle,end);
      matrix.makeRotationY(-Math.atan2(end.z-start.z,end.x-start.x)).setPosition(start);
      for(const batch of links)batch.setMatrixAt(i,matrix);
    }
    for(const batch of links)batch.instanceMatrix.needsUpdate=true;
  }
  driveYaw(0);
  const pitchInput=get('DualPitchInput'),pitchLink=get('DualPitchLink'),carrier=get('DualPitchSeat');
  const rounds=Array.from({length:feedCapacity},(_,i)=>get('DualBall_'+i));
  // The GLB stops half a pitch short of the socket. Extend the same row
  // through the two extra pockets in the fitted launcher, counting ammo once.
  const extension=HEAVY_BREECH/feedStep+.5;
  for(let i=0;i<Math.floor(extension);i++){
    const key='DualBall_'+rounds.length;
    const extra=root.getObjectByName(key)??rounds[0].clone();
    extra.name=key;
    if(!extra.parent)waist.add(extra);
    rounds.push(extra);
  }
  // Retain the per-pocket transforms for animation and replay seeking.
  // Draw all visible balls in one batch in the same waist frame.
  const {geometry,material}=heavyRound();
  const feedBalls=new T.InstancedMesh(geometry,material,rounds.length);
  feedBalls.name='HCFeedRounds';
  feedBalls.frustumCulled=false;
  feedBalls.count=0;
  for(const ball of rounds)ball.clear();
  waist.add(feedBalls);
  const ballMatrix=new T.Matrix4();
  let previousCount=-1,previousShift=0,previousFold=0,previousPitch=0;
  function feed(count=rounds.length,engaged=false,age=Infinity){
    count=clamp(count,0,rounds.length);
    const fold=spine.rotation.z,pitch=module.rotation.z;
    const shift=engaged?1-heavyFeedTravel(age)-extension:0;
    if(count===previousCount&&shift===previousShift&&fold===previousFold&&pitch===previousPitch)return;
    previousCount=count;previousShift=shift;previousFold=fold;previousPitch=pitch;
    feedBalls.count=0;
    rounds.forEach((ball,i)=>{
      ball.visible=i<count&&i+shift<=feedCapacity-.65;
      if(!ball.visible)return;
      feedPointAt(i,shift,fold,ball.position,pitch);
      feedBalls.setMatrixAt(feedBalls.count++,ballMatrix.setPosition(ball.position));
    });
    feedBalls.instanceMatrix.needsUpdate=true;
  }
  function elevate(angle:number){
    module.rotation.z=carrier.rotation.z=pitchInput.rotation.z=angle;
    pitchLink.rotation.z=-angle;
  }
  module.visible=false;
  if(studio)for(let i=0;i<4;i++)get('Wheel_'+i).traverse(o=>{
    if(o instanceof T.Mesh&&o.material instanceof T.MeshStandardMaterial&&o.material.name==='Rubber')o.castShadow=true;
  });
  let sampleTime=0,continuousSample=false;
  const arms=sides.map(s=>{
    const n=name(s),joints=axis.map((_,i)=>get(n+'J'+(i+1))),pads=[get(n+'Pad0'),get(n+'Pad1')];
    const tcp=get(n+'TCP'),unit=get(n+'Unit'),pinion=get(n+'WristPinion');
    const links=[get(n+'JawLink0'),get(n+'JawLink1')];
    // Keep the two chassis slots separate from the two moving grip frames.
    // The bore's +X axis points along +Y in the two jaw frames.
    if(!unit.getObjectByName('HeavyEnergyUnit')){
      const mineral=heavyUnit();
      mineral.position.set(0,-.075,0);
      mineral.quaternion.copy(gripFrame(s)).invert();
      unit.clear().add(mineral);
    }
    const parked=root.getObjectByName(n+'BayUnit')??unit.clone();
    const seated=bayFrame(s);
    parked.name=n+'BayUnit';parked.position.copy(bayPoint(s));parked.quaternion.copy(seated);
    if(!parked.parent)root.add(parked);
    if(unit.parent!==tcp)tcp.add(unit);
    unit.position.setScalar(0);unit.quaternion.identity();
    parked.visible=unit.visible=false;
    const grip=gripFrame(s);
    const follow=armServo(true);
    function set(q:number[],gap:number,constrained=false){
      // A closed grip is constrained by the pin. Filtering it again after
      // IK separates the pads from the mineral during a fast flip.
      q=follow(q,sampleTime,continuousSample,constrained);
      joints.forEach((j,k)=>j.quaternion.setFromAxisAngle(axis[k],q[k]));
      pinion.rotation.z=-q[5];
      pads[0].position.z=gap;pads[1].position.z=-gap;
      const angle=jawAngle(gap);
      links[0].rotation.y=-angle;links[1].rotation.y=angle;
    }
    return {s,k:s<0?0:1,set,tcp,unit,parked,grip,seated};
  });
  function posture(fold:number,yaw=0){
    driveYaw(yaw);
    elevate(0);
    waist.rotation.y=yaw;spine.rotation.z=fold;yoke.rotation.z=-fold;
  }
  function attach(t:number,fold=0){
    const state=mount(t,fold);
    module.visible=true;module.position.copy(state.origin).sub(hub());module.quaternion.identity();
    arms.forEach((a,i)=>a.set(state.arms[i].q,state.arms[i].gap));
  }
  function workshopPose(fold:number,time:number){
    module.visible=false;posture(fold);feed();light(time,true,0);
  }
  // Use the match wrist solver and the two independent storage positions.
  function transfer(progress:number,unload:boolean){
    const t=unload?progress:1-progress;
    const raise=ease(t,.2,.37),reach=ease(t,.39,.75);
    const held=t>=.2&&t<.8;
    const fold=bayFold*(1-ease(reach,.18,.65));
    workshopPose(fold,t);
    for(const arm of arms){
      const {s}=arm;
      const goal={s,point:V(seat+.30*reach,bayCentre+bayLift*raise+.07*reach,s*(bay+.09*reach)),
        orientation:arm.seated.clone().slerp(arm.grip,reach)};
      const wrist=gripOrientation(goal,fold);
      // Clear the cap along the tool axis before swinging the wrist out.
      const back=1-ease(t,.065,.14)+ease(t,.86,.935);
      const tip=goal.point.clone().addScaledVector(X.clone().applyQuaternion(wrist),-.095*back);
      tip.x-=.195*ease(t,.915,.96);
      const q=solve(s,tip,wrist,fold,true);
      const weight=ease(t,0,.065)-ease(t,.96,1);
      arm.set(blendArm(openPose(s),q,weight),lerp(.043,closed,ease(t,.14,.2)-ease(t,.8,.86)));
      arm.parked.visible=!held;
      arm.parked.quaternion.copy(goal.orientation);
      arm.parked.position.copy(goal.point);
      arm.unit.visible=held;
      arm.unit.quaternion.copy(wrist).invert().multiply(goal.orientation);
    }
  }
  function demonstrateAxis(index:number,cycle:number){
    module.visible=false;
    posture(0);feed();light(0,true,0);
    for(const arm of arms){
      arm.unit.visible=arm.parked.visible=false;
      const q=openPose(arm.s);
      if(index<axis.length){
        const end=index===6?flat(arm.s):relaxed(arm.s);
        q[index]=lerp(q[index],end[index],cycle);
      }
      arm.set(q,index===axis.length?lerp(.043,.009,cycle):.019);
    }
  }
  function preview(seconds:number,isolated?:{yaw:number;pitch:number;age?:number}){
    for(const arm of arms)arm.unit.visible=arm.parked.visible=false;
    // Keep the same rig at both ends of the loop. No physics clock in the garage.
    const t=seconds%16;
    light(t,true,t<13.25?clamp((t-5.8)/6,0,1):0);
    module.visible=false;
    const unfold=clamp(Math.min(t-.35,15.65-t),0,2.4);
    posture(folded*(1-ease(unfold,.66,1.96)));
    if(t>=5.8&&t<11.8){attach(t-5.8);feed();return Infinity;}
    arms.forEach(({s,set},i)=>{
      let q=deploy(unfold,s);
      if(t>=2.75&&t<5.8){
        const reach=mix(open[i],flat(s),ease(t,2.75,3.8)-ease(t,4,5));
        q=mix(reach,rest[i],ease(t,5,5.8));
      }else if(t>=11.8&&t<13.25)q=mix(rest[i],open[i],ease(t,11.8,13.25));
      set(q,.009+.01*ease(unfold,.15,.6));
    });
    if(t>=11.8&&t<13.25){
      module.position.set(dock,0,0);module.visible=true;
      const local=t-11.8,age=isolated?isolated.age??Infinity:heavyDemoShot(local).age;
      // Keep the automatic waist sweep, holding aim while the round is in flight.
      const u=(local-(age===Infinity?0:Math.min(age,HEAVY_DEMO_FLIGHT)))/(1.45-HEAVY_DEMO_FLIGHT);
      posture(0,isolated?.yaw??.08*Math.sin(2*Math.PI*u));
      elevate(isolated?.pitch??.18*Math.sin(Math.PI*u));
      feed(rounds.length,true,age);
      return age;
    }
    feed();
    return Infinity;
  }
  // Blend a released hand back to its own waiting pose. Discard the
  // transition on a seek, a camera model reset or a gap in playback.
  type Grip={point:T.Vector3,wrist:T.Quaternion,swivel:number};
  const motion=arms.map(()=>({time:-Infinity,working:false,q:[] as number[],from:[] as number[],start:-Infinity,
    grip:undefined as Grip|undefined,withdraw:undefined as Grip|undefined}));
  let releaseTime=-Infinity,releasePitch=0;
  const lastGrip:(T.Quaternion|undefined)[]=[];
  function live(f:Frame,previous:Frame|null,r:Robot,old:Robot,phase:number,_yaw:number,_pitch:number,hidden:boolean,seats?:Seats){
    sampleTime=lerp(previous?.time??f.time,f.time,clamp(phase,0,1));
    continuousSample=!!previous;
    try{draw(f,previous,r,old,phase,_yaw,_pitch,hidden,seats);}
    finally{continuousSample=false;}
  }
  function draw(f:Frame,previous:Frame|null,r:Robot,old:Robot,phase:number,_yaw:number,_pitch:number,hidden:boolean,seats?:Seats){
    const t=clamp(phase,0,1),core=f.assemblies?.[r.team],pick=r.unit_pickup;
    const active=!!(r.alive&&core&&r.last_raw_zones?.includes(r.team+'_assembly')&&
      ['unloading','moving','inserting','buffered'].includes(core.stage));
    const lift=lerp(old.rear_slide_m??0,r.rear_slide_m??0,t);
    for(let i=0;i<2;i++)travel(i,lift);
    const fitted=fit(r),cargo=r.dual_cargo,installing=r.launcher==='installing';
    const picking=pick&&pick.stage!=='carrying'?pick:null;
    const working=r.alive&&(active||!!picking);
    const time=sampleTime;
    const continuous=!!previous&&time>=motion[0].time&&time-motion[0].time<=.15;
    // Older recordings can drop extension directly to zero on confirmation.
    // Keep the last grip long enough to clear the pin even in that case.
    const releasing=continuous&&r.alive&&!working&&motion.some(m=>m.grip||m.withdraw&&time-releaseTime<1);
    const extension=cargo?.extension??Number(working);
    const deployed=ease(lerp(old.dual_cargo?.extension??extension,extension,t),0,1);
    // The jaw must be fully deployed by closure even on a short approach.
    const prior=old.unit_pickup;
    const samePickup=picking&&prior&&prior.instance===picking.instance;
    const pickupProgress=picking?lerp(samePickup?prior.progress:0,picking.progress,previous?t:1):0;
    const elapsedPickup=picking?lerp(samePickup?prior.elapsed:0,picking.elapsed,previous?t:1):0;
    const amount=picking?.instance?Math.max(deployed,ease(pickupProgress,0,.25),
      Number.isFinite(elapsedPickup)?ease(elapsedPickup,0,.8):0):deployed;
    light(f.time,r.alive,install(r));
    module.visible=fitted&&!hidden;
    module.position.set(dock,0,0);module.rotation.z=0;
    let stock=r.carried_units;
    for(const [i,a] of arms.entries()){
      a.unit.quaternion.identity();
      a.parked.position.set(seat,bayCentre,a.s*bay);a.parked.quaternion.copy(a.seated);
      a.unit.visible=cargo?cargo.hands[a.k]!=null:pick?.stage==='carrying'&&(pick.arm??0)===a.k;
      a.parked.visible=cargo?cargo.bays[a.k]!=null:i<stock-Number(!!pick?.from_bay);
    }
    if(installing){
      for(const m of motion)m.time=-Infinity;
      posture(folded);
      attach(6*lerp(install(old),install(r),t),folded);
      feed(r.ammo);
      return;
    }
    // Camera yaw and pitch never drive the chest. Interpolate only the
    // authoritative mechanism state so live, spectator and replay agree.
    const gun=fitted?r.dual_launcher:null;
    const last=old.dual_launcher??gun;
    // Seekable from the frame alone, including after rewinding a replay.
    const elapsed=sampleTime-(r.last_shot_time??-Infinity);
    const phaseGun=gun?.ready&&r.last_shot_time!==old.last_shot_time?1:t;
    const rise=gun&&last?ease(lerp(last.rise,gun.rise,phaseGun),0,1):0;
    if((!working&&!releasing&&amount===0)||rise>0){
      for(const m of motion)m.time=-Infinity;
      let turn=0,elevation=0;
      if(gun&&last&&rise>0){
        const delta=gun.yaw-last.yaw;
        turn=-(last.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*phaseGun);
        elevation=lerp(last.pitch,gun.pitch,phaseGun);
      }
      posture(folded*(1-rise),turn);
      elevate(elevation);
      feed(elapsed<0?old.ammo:r.ammo,fitted,gun?elapsed:Infinity);
      // Both level-four heads tip down after the hands have already
      // parked. Sweep empty wrists outboard while still beside the heads,
      // including when the chest rises. Keep the launcher axes unchanged.
      let clearance=0;
      if(core?.stage==='complete'&&core.difficulty===4&&seats){
        for(const pin of Object.values(seats)){
          if(!pin)continue;
          const centre=root.worldToLocal(pin.localToWorld(V(.075)));
          clearance=Math.max(clearance,1-ease(Math.hypot(centre.x,centre.z),.96,1.16));
        }
      }
      arms.forEach((a,i)=>{
        const q=rise?mix(stowed[i],braced[i],rise):stowed[i].slice();
        if(!a.unit.visible)q[0]-=a.s*clearance*degToRad(lerp(18,60,rise));
        a.set(q,a.unit.visible?closed:.009);
      });
      return;
    }
    const inverse=root.getWorldQuaternion(new T.Quaternion()).invert();
    const local=(v:T.Vector3)=>root.worldToLocal(v.sub(V(f.court.width/2,0,f.court.height/2)));
    const lastCore=previous?.assemblies?.[r.team];
    const transit=active&&core.stage==='moving'&&Number.isFinite(core.operation_progress)?
      lerp(lastCore?.stage==='moving'?lastCore.operation_progress:0,core.operation_progress,t):undefined;
    const targets=arms.map(a=>{
      const {s,k}=a,left=k===0;
      const tip=left?r.arm_tip:r.arm2_tip,was=left?old.arm_tip:old.arm2_tip;
      const joints=left?r.arm_joints:r.arm2_joints;
      const progress=active&&(left||core.difficulty===4)?(left?core:core.second):null;
      const item=picking&&(picking.arm??0)===k?picking:null;
      const inward=a.seated;
      const point=()=>tip?local(xyz(was??tip).lerp(xyz(tip),t)):null;
      if(progress&&core.stage==='unloading'){
        const u=lastCore?.stage==='unloading'?lerp(lastCore.operation_progress,core.operation_progress,t):core.operation_progress;
        const pos=bayPoint(s,bayLift*ease(u,.6,1));
        if(!cargo&&u>=.6&&stock>0){a.unit.visible=true;stock--;}
        return {s,point:pos,orientation:inward,gap:lerp(.043,closed,ease(u,1/3,.6)),weight:ease(u,0,1/3),contact:u>=1/3};
      }
      if(progress){
        const socket=seats?.[left?r.team:r.team==='red'?'blue':'red'];
        const error=core.cores?.[k]?.alignment?.position_error_m,tolerance=core.requirements?.tip_tolerance_m;
        const near=error<=tolerance;
        const selected=core.assembly_core==null||core.assembly_core===2||core.assembly_core===k;
        const contact=socket&&core.stage==='inserting'&&selected&&(near||progress.inserted>0);
        // During a side change the previous pin supports its own unit. An
        // empty hand that cannot touch it backs off with the pads open.
        if(!selected)return;
        const release=progress.confirmed?ease(time-(progress.step_times?.[4]??time),0,.65):0;
        const orientation=socket?inverse.clone().multiply(socket.getWorldQuaternion(new T.Quaternion())).multiply(a.grip):inward;
        const guided=socket&&error!=null&&tolerance!=null;
        const pos=socket&&(contact||guided)?root.worldToLocal(socket.localToWorld(V(.075,0,0))):point();
        if(!cargo){
          a.unit.visible=!progress.inserted&&!progress.confirmed&&stock>0;
          if(a.unit.visible)stock--;
        }
        if(pos){
          if(guided&&!progress.inserted){
            const priorError=previous?.assemblies?.[r.team]?.cores?.[k]?.alignment?.position_error_m;
            const gap=lerp(priorError??error,error,t);
            pos.addScaledVector(UP.clone().applyQuaternion(orientation),.12*ease(gap,tolerance,tolerance+.23));
          }else if(!contact&&cargo)pos.z=s*Math.max(bay,s*pos.z);
          // Hand off from the bay to the moving pin without snapping the
          // gripper to the simulation mast when the unload step ends.
          if(cargo&&transit!=null){
            const hold=1-ease(transit,0,1);
            pos.lerp(bayPoint(s,bayLift),hold);
            orientation.slerp(inward,hold);
          }
          pos.addScaledVector(X.clone().applyQuaternion(orientation),-.069*release);
          return {s,point:pos,orientation,gap:lerp(closed,.043,release),weight:1,contact:!!contact&&!release};
        }
      }
      if(item){
        const progress=pickupProgress;
        const pos=point();
        if(!pos)return;
        const orientation=new T.Quaternion().setFromEuler(new T.Euler(-(joints?.[5]??0),-(joints?.[0]??0)-(joints?.[3]??0),-(joints?.[4]??0),'YZX'));
        const source=f.teams[r.team].resource_units?.find(u=>u.instance===item.instance);
        const slot=cargo&&cargo.bays[k]!=null?-s:s;
        let mineral:T.Quaternion|undefined;
        if(source){
          const dir=xyz(source.axis).applyQuaternion(inverse).normalize();
          const station=stationOrientation(dir,xyz(source.feed).applyQuaternion(inverse));
          const feed=V(0,0,1).applyQuaternion(station);
          const centre=local(xyz(source.bore)).addScaledVector(dir,.075);
          // Approach the waist from the feed side, then clear the pin before lifting.
          orientation.setFromRotationMatrix(new T.Matrix4().makeBasis(feed,dir,feed.clone().cross(dir)));
          // The engine's telescopic arm sweeps through the rack before
          // alignment. Stage the actual pads on the feed side instead.
          const entry=ease(progress,.015,.25);
          // Same 42% axial / 22% lateral / 36% upward sequence as H01.
          const stroke=(progress-.5)*4;
          const lift=ease(stroke,.64,1);
          centre.addScaledVector(dir,.12*ease(stroke,0,.42))
            .addScaledVector(feed,-RACK_CLEARANCE*ease(stroke,.42,.64))
            .addScaledVector(UP.clone().applyQuaternion(inverse),.18*lift);
          pos.copy(centre).addScaledVector(feed,-RACK_CLEARANCE*(1-entry));
          // Preserve the station's keyed flats at handoff.
          mineral=station.multiply(a.grip).slerp(orientation,lift);
        }
        if(item.stage==='stowing'&&progress>=.75){
          // Finish the wrist turn above the post. Only the axial stroke
          // may continue once the post is inside the blind bore.
          const align=ease(progress,.75,.915),lower=ease(progress,.915,1);
          pos.lerp(bayPoint(slot,bayLift*(1-lower)),align);
          const target=slot===s?inward:bayFrame(slot).multiply(gripFrame(slot).invert()).multiply(a.grip);
          mineral=slot===s?orientation:orientation.clone().slerp(target,align);
          orientation.slerp(inward,align);
        }
        a.unit.visible=item.held;
        const gap=item.held?closed:item.stage==='approaching' ? .043 : lerp(closed,.043,joints?.[6]??1);
        return {s,point:pos,orientation,mineral,contact:!!source&&(item.held||item.stage==='gripping'),gap,weight:1};
      }
    });
    const goals=targets.filter(goal=>goal!=null);
    const touching=goals.filter(g=>g.contact);
    const lean=forwardPitch(touching.length?touching:goals,active);
    // Retract the shared shoulder support together with the two elbows.
    // Dropping the lean immediately at confirmation displaced both wrists.
    if(!continuous){
      releaseTime=-Infinity;
      for(const m of motion)m.withdraw=undefined;
    }
    else if(goals.length){
      // A second pickup can start while the spine is still leaving the bay.
      // Finish blending from the actual pitch instead of snapping upright.
      if(picking&&!motion.some(m=>m.working)&&time-releaseTime<.32){
        releasePitch=spine.rotation.z;
        releaseTime=motion[0].time;
      }else if(!picking)releaseTime=-Infinity;
      for(const m of motion)m.withdraw=undefined;
    }
    else if(motion.some(m=>m.working)){
      releaseTime=motion[0].time;
      releasePitch=spine.rotation.z;
      for(const m of motion)m.withdraw=m.grip;
    }
    const elapsedRelease=time-releaseTime;
    const clearing=motion.some(m=>m.withdraw)&&elapsedRelease<1;
    // Tip back as the wrist crosses the outer edge of the rack in either
    // direction. With an upright spine J3 touches J5 on the lower row.
    const atBay=picking ? .5*(1-ease(pickupProgress,0,.25)+ease(pickupProgress,.605,.66)+ease(pickupProgress,.76,.88)):
      active&&core.stage==='unloading'?1:
      transit!=null?1-ease(transit,.35,.78):0;
    const reach=touching.length===1?reachPitch(touching[0],lean):lean;
    const requested=lerp(folded,lerp(reach,bayFold,atBay),amount);
    // Let the shoulder arc carry the wrists back before the elbows spread.
    // This clearance must come from the linkage even if the chassis parks.
    const fold=lerp(releasePitch,requested,clearing?ease(elapsedRelease,.3,.84):ease(elapsedRelease,0,.32));
    posture(fold);
    feed(r.ammo,fitted);
    arms.forEach((a,i)=>{
      const goal=targets[i];
      const m=motion[i];
      const set=(q:number[],gap:number)=>{
        if(!previous||time<m.time||time-m.time>.15||goal?.contact)m.start=-Infinity;
        else if(m.working!==!!goal){m.start=m.time;m.from=m.q;}
        m.working=!!goal;m.time=time;
        m.q=blendArm(m.from,q,ease(time-m.start,0,picking?.stage==='approaching' ? .48 : .32));
        a.set(m.q,gap,!!goal?.contact||picking?.stage==='gripping'&&picking.arm===a.k);
      };
      if(!goal?.contact||!continuous)lastGrip[i]=undefined;
      m.grip=undefined;
      if(clearing&&m.withdraw){
        // Open first, then back out along the actual tool axis. The chassis
        // can already be leaving, so never chase a retreating world socket.
        const {point,wrist,swivel}=m.withdraw;
        const clear=point.clone().addScaledVector(X.clone().applyQuaternion(wrist),-.125*ease(elapsedRelease,.075,.36));
        const q=solve(a.s,clear,wrist,releasePitch,true,swivel);
        m.time=time;m.working=false;m.start=-Infinity;
        const returnArm=ease(elapsedRelease,.5,1);
        m.q=blendArm(q,mix(stowed[i],open[i],amount),returnArm);
        const gap=lerp(closed,.043,ease(elapsedRelease,0,.075));
        a.set(m.q,lerp(gap,lerp(.009,.028,amount),returnArm),elapsedRelease<.36);
      }else if(!goal){
        set(mix(stowed[i],open[i],amount),a.unit.visible?closed:lerp(.009,.028,amount));
      }else{
        // Track the bore as it turns toward the bay. Keeping the feed-side
        // azimuth here folds the wrist into J3 just above the bay post.
        // The level-three flip carries the cap past the forearm. Approach
        // from the side and keep the pad centre fixed around the bore.
        const approach=active&&core.stage!=='unloading'?ease(transit??1,0,1):0;
        const flip=active&&core.difficulty===3?approach:0;
        const grip=flip?{...goal,orientation:goal.orientation.clone().multiply(
          new T.Quaternion().setFromAxisAngle(UP,flip*Math.PI/2))}:goal;
        const wrist=gripOrientation(grip,fold,active,active?lastGrip[i]:undefined,active&&core.difficulty<3);
        // With the pin overhead, a low elbow sweeps the forearm across
        // the MARK plate. Swivel around the shoulder-wrist line, preserving
        // both link lengths and the full grip frame during withdrawal.
        const low=active&&core.difficulty===1?-.65*approach:-1.15*flip;
        const swivel=active&&core.stage!=='unloading'?
          lerp(low,1.5,ease(goal.point.y-hub(fold).y,.06,.17)):0;
        if(active&&core.stage==='inserting'&&goal.contact)m.grip={point:goal.point,wrist,swivel};
        if(active&&goal.contact)lastGrip[i]=wrist;
        const q=solve(a.s,goal.point,wrist,fold,true,swivel);
        if(a.unit.visible)a.unit.quaternion.copy(wrist).invert().multiply(goal.mineral??goal.orientation);
        set(blendArm(stowed[i],q,amount*goal.weight),goal.gap);
      }
      if(!cargo&&active){a.parked.visible=!a.unit.visible&&stock>0;if(a.parked.visible)stock--;}
    });
  }
  return {live,preview,transfer,workshopPose,demonstrateAxis,waist,arms,module,travel,corners};
}
