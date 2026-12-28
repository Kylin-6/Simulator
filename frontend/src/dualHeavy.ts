import * as T from 'three';
import type {Frame,Robot,TeamId} from './types';
import {dualLights} from './dualLights';
import {blendArm,feedPointAt,feedCapacity,feedStep,yawLinks,yawPin} from './dualKinematics';
import {armServo,heavyUnit,stationOrientation,HEAVY_BREECH,HEAVY_DEMO_FLIGHT,heavyDemoShot,heavyFeedTravel} from './heavyConcept';
import {axis,bay,deploy,dock,ease,flat,forwardPitch,gripFrame,gripOrientation,hub,mix,mount,name,openPose,relaxed,seat,sides,solve,V,tucked,reachPitch} from './dualKinematics';

const {lerp,clamp,degToRad}=T.MathUtils;
const UP=V(0,1,0), X=V(1,0,0);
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
  let previousCount=-1,previousShift=0,previousFold=0,previousPitch=0;
  function feed(count=rounds.length,engaged=false,age=Infinity){
    count=clamp(count,0,rounds.length);
    const fold=spine.rotation.z,pitch=module.rotation.z;
    const shift=engaged?1-heavyFeedTravel(age)-extension:0;
    if(count===previousCount&&shift===previousShift&&fold===previousFold&&pitch===previousPitch)return;
    previousCount=count;previousShift=shift;previousFold=fold;previousPitch=pitch;
    rounds.forEach((ball,i)=>{
      ball.visible=i<count&&i+shift<=feedCapacity-.65;
      if(ball.visible)feedPointAt(i,shift,fold,ball.position,pitch);
    });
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
    // Keep the two chassis slots separate from the two moving grip frames.
    // Replace the early demo cylinder once. The axis from bore to cap follows
    // the pin's +X axis, which is +Y in the two jaw frames.
    if(!unit.getObjectByName('HeavyEnergyUnit')){
      const mineral=heavyUnit();
      mineral.position.set(0,-.075,0);
      mineral.quaternion.copy(gripFrame(s)).invert();
      unit.clear().add(mineral);
    }
    const parked=root.getObjectByName(n+'BayUnit')??unit.clone();
    parked.name=n+'BayUnit';parked.position.set(seat,.431,s*bay);parked.quaternion.identity();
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
    }
    return {s,k:s<0?0:1,set,tcp,unit,parked,grip};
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
  // Use the match wrist solver and the two independent storage positions.
  function transfer(progress:number,unload:boolean){
    const t=unload?progress:1-progress;
    const raise=ease(t,.2,.37),reach=ease(t,.39,.75);
    const held=t>=.2&&t<.8;
    module.visible=false;posture(0);feed();
    light(t,true,0);
    for(const arm of arms){
      const {s}=arm;
      const goal={s,point:V(seat+.32*reach,.431+.12*raise+.07*reach,s*(bay+.09*reach)),
        orientation:new T.Quaternion().setFromAxisAngle(UP,s*Math.PI/2).slerp(arm.grip,reach)};
      const wrist=gripOrientation(goal,0);
      const q=solve(s,goal.point,wrist,0,true);
      const weight=ease(t,0,.14)-ease(t,.86,1);
      arm.set(mix(openPose(s),q,weight),lerp(.043,closed,ease(t,.14,.2)-ease(t,.8,.86)));
      arm.parked.visible=!held;
      arm.parked.quaternion.copy(goal.orientation);
      arm.parked.position.set(t<.2?seat:seat+.32,t<.2?.431:.621,s*(t<.2?bay:bay+.09));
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
  const motion=arms.map(()=>({time:-Infinity,working:false,q:[] as number[],from:[] as number[],start:-Infinity}));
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
    if(!previous||installing||!working&&cargo?.extension===0)
      for(const m of motion)m.time=-Infinity;
    const extension=cargo?.extension??Number(working);
    const deployed=ease(lerp(old.dual_cargo?.extension??extension,extension,t),0,1);
    // The jaw must be fully deployed by closure even on a short approach.
    const amount=picking?.instance?Math.max(deployed,ease(picking.progress,0,.25)):deployed;
    light(f.time,r.alive,install(r));
    module.visible=fitted&&!hidden;
    module.position.set(dock,0,0);module.rotation.z=0;
    let stock=r.carried_units;
    for(const [i,a] of arms.entries()){
      a.unit.quaternion.identity();
      a.parked.position.set(seat,.431,a.s*bay);a.parked.quaternion.identity();
      a.unit.visible=cargo?cargo.hands[a.k]!=null:pick?.stage==='carrying'&&(pick.arm??0)===a.k;
      a.parked.visible=cargo?cargo.bays[a.k]!=null:i<stock-Number(!!pick?.from_bay);
    }
    if(installing){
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
    if((!working&&amount===0)||rise>0){
      let turn=0,elevation=0;
      if(gun&&last&&rise>0){
        const delta=gun.yaw-last.yaw;
        turn=-(last.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*phaseGun);
        elevation=lerp(last.pitch,gun.pitch,phaseGun);
      }
      posture(folded*(1-rise),turn);
      elevate(elevation);
      feed(elapsed<0?old.ammo:r.ammo,fitted,gun?elapsed:Infinity);
      arms.forEach((a,i)=>a.set(rise?mix(stowed[i],braced[i],rise):stowed[i],a.unit.visible?closed:.009));
      return;
    }
    const inverse=root.getWorldQuaternion(new T.Quaternion()).invert();
    const local=(v:T.Vector3)=>root.worldToLocal(v.sub(V(f.court.width/2,0,f.court.height/2)));
    const time=lerp(previous?.time??f.time,f.time,t);
    const targets=arms.map((a,i)=>{
      const {s,k}=a,left=k===0;
      const tip=left?r.arm_tip:r.arm2_tip,was=left?old.arm_tip:old.arm2_tip;
      const joints=left?r.arm_joints:r.arm2_joints;
      const progress=active&&(left||core.difficulty===4)?(left?core:core.second):null;
      const item=picking&&(picking.arm??0)===k?picking:null;
      const inward=new T.Quaternion().setFromAxisAngle(UP,s*Math.PI/2);
      const point=()=>tip?local(xyz(was??tip).lerp(xyz(tip),t)):null;
      if(progress&&core.stage==='unloading'){
        const lastCore=previous?.assemblies?.[r.team];
        const u=lastCore?.stage==='unloading'?lerp(lastCore.operation_progress,core.operation_progress,t):core.operation_progress;
        const pos=V(seat,.431+.12*ease(u,.6,1),s*bay);
        inward.slerp(new T.Quaternion(),1-ease(u,.6,1));
        if(!cargo&&u>=.6&&stock>0){a.unit.visible=true;stock--;}
        return {s,point:pos,orientation:inward,gap:lerp(.043,closed,ease(u,1/3,.6)),weight:ease(u,0,1/3)};
      }
      if(progress){
        const socket=seats?.[left?r.team:r.team==='red'?'blue':'red'];
        const near=core.cores?.[k]?.alignment?.position_error_m<=core.requirements?.tip_tolerance_m;
        const selected=core.assembly_core==null||core.assembly_core===2||core.assembly_core===k;
        const contact=socket&&core.stage==='inserting'&&selected&&(near||progress.inserted>0);
        // During a side change the previous pin supports its own unit. An
        // empty hand that cannot touch it backs off with the pads open.
        if(!selected)return;
        const release=progress.confirmed?ease(time-(progress.step_times?.[4]??time),0,.65):0;
        const orientation=socket?inverse.clone().multiply(socket.getWorldQuaternion(new T.Quaternion())).multiply(a.grip):inward;
        const pos=contact?root.worldToLocal(socket.localToWorld(V(.075,0,0))):point();
        if(!cargo){
          a.unit.visible=!progress.inserted&&!progress.confirmed&&stock>0;
          if(a.unit.visible)stock--;
        }
        if(pos){
          if(!contact&&cargo)pos.z=s*Math.max(bay,s*pos.z);
          // Hand off from the bay to the moving pin without snapping the
          // gripper to the simulation mast when the unload step ends.
          if(cargo&&core.stage==='moving'&&Number.isFinite(core.operation_progress)){
            const lastCore=previous?.assemblies?.[r.team];
            const u=lerp(lastCore?.stage==='moving'?lastCore.operation_progress:0,core.operation_progress,t);
            const hold=1-ease(u,0,1);
            pos.lerp(V(seat,.431+.12,s*bay),hold);
            orientation.slerp(inward,hold);
          }
          pos.addScaledVector(X.clone().applyQuaternion(orientation),-.069*release);
          return {s,point:pos,orientation,gap:lerp(closed,.043,release),weight:1,contact:!!contact&&!release};
        }
      }
      if(item){
        const pos=point();
        if(!pos)return;
        const orientation=new T.Quaternion().setFromEuler(new T.Euler(-(joints?.[5]??0),-(joints?.[0]??0)-(joints?.[3]??0),-(joints?.[4]??0),'YZX'));
        const source=f.teams[r.team].resource_units?.find(u=>u.instance===item.instance);
        const prior=old.unit_pickup;
        const progress=prior&&prior.instance===item.instance
          ?lerp(prior.progress,item.progress,t):item.progress;
        const deposit=ease(progress,.75,1);
        const slot=cargo&&cargo.bays[k]!=null?-s:s;
        let mineral:T.Quaternion|undefined;
        if(source){
          const dir=xyz(source.axis).applyQuaternion(inverse).normalize();
          const station=stationOrientation(dir,xyz(source.feed).applyQuaternion(inverse));
          const feed=V(0,0,1).applyQuaternion(station);
          const centre=local(xyz(source.bore)).addScaledVector(dir,.075);
          // Approach the waist from the feed side, then clear the pin before lifting.
          orientation.setFromRotationMatrix(new T.Matrix4().makeBasis(feed,dir,feed.clone().cross(dir)));
          const entry=ease(progress,0,.25);
          // Same 42% axial / 22% lateral / 36% upward sequence as H01.
          const stroke=(progress-.5)*4;
          const lift=ease(stroke,.64,1);
          centre.addScaledVector(dir,.12*ease(stroke,0,.42))
            .addScaledVector(feed,-2*.04755*ease(stroke,.42,.64))
            .addScaledVector(UP.clone().applyQuaternion(inverse),.18*lift);
          if(item.stage==='approaching'){
            const outside=centre.clone().addScaledVector(feed,-2*.04755*(1-entry));
            pos.lerp(outside,ease(progress,0,.125));
          }
          else pos.copy(centre);
          // Preserve the station's keyed flats at handoff.
          mineral=station.multiply(a.grip).slerp(orientation,lift);
        }
        if(item.stage==='stowing'&&progress>=.75){
          pos.lerp(V(seat,.431,slot*bay),deposit);
          orientation.slerp(inward,deposit);
          mineral=orientation;
        }
        a.unit.visible=item.held;
        return {s,point:pos,orientation,mineral,contact:!!source&&(item.held||item.stage==="gripping"),gap:item.held?closed:lerp(closed,.043,joints?.[6]??1),weight:1};
      }
    });
    const goals=targets.filter(goal=>goal!=null);
    const touching=goals.filter(g=>g.contact);
    const lean=forwardPitch(touching.length?touching:goals,active);
    // Retract the shared shoulder support together with the two elbows.
    // Dropping the lean immediately at confirmation displaced both wrists.
    const continuous=previous&&time>=motion[0].time&&time-motion[0].time<=.15;
    if(!continuous||goals.length)releaseTime=-Infinity;
    else if(motion.some(m=>m.working)){
      releaseTime=motion[0].time;
      releasePitch=spine.rotation.z;
    }
    const requested=lerp(folded,touching.length===1?reachPitch(touching[0],lean):lean,amount);
    const fold=lerp(releasePitch,requested,ease(time-releaseTime,0,.32));
    posture(fold);
    feed(r.ammo,fitted);
    arms.forEach((a,i)=>{
      const goal=targets[i];
      const m=motion[i];
      const set=(q:number[],gap:number)=>{
        if(!previous||time<m.time||time-m.time>.15||goal?.contact)m.start=-Infinity;
        else if(m.working!==!!goal){m.start=m.time;m.from=m.q;}
        m.working=!!goal;m.time=time;
        m.q=blendArm(m.from,q,ease(time-m.start,0,.32));
        a.set(m.q,gap,!!goal?.contact||picking?.stage==='gripping'&&picking.arm===a.k);
      };
      if(!goal?.contact||!continuous)lastGrip[i]=undefined;
      if(!goal){
        set(mix(stowed[i],open[i],amount),a.unit.visible?closed:lerp(.009,.028,amount));
      }else{
        const wrist=gripOrientation(goal,fold,active,lastGrip[i],active&&core.difficulty!==4);
        if(goal.contact)lastGrip[i]=wrist;
        const q=solve(a.s,goal.point,wrist,fold,true);
        if(a.unit.visible)a.unit.quaternion.copy(wrist).invert().multiply(goal.mineral??goal.orientation);
        set(blendArm(stowed[i],q,amount*goal.weight),goal.gap);
      }
      if(!cargo&&active){a.parked.visible=!a.unit.visible&&stock>0;if(a.parked.visible)stock--;}
    });
  }
  return {live,preview,transfer,demonstrateAxis,waist,arms,module,travel,corners};
}
