import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Group,PerspectiveCamera,Box3,Color,Matrix4,Mesh,Quaternion} from 'three';
import {MeshBVH} from 'three-mesh-bvh';
import {stair} from './stair.mjs';
import {dualFeedPath,deckFeed,feedPointAt,feedCapacity,spec} from './motion.mjs';
import {V,name,sides,upper,fore,coreFrame,exchange,timing,datum,demoPose} from './motion.mjs';
import {axis,blendArm,deploy,half,hub,shoulderOffset,solve,tool} from './motion.mjs';

const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../../frontend/src/',import.meta.url)),contents:[
  "export {bindGroundOptics,rideLens} from './groundOptics'",
  "export {bindDualHeavy} from './dualHeavy'",
  "export {dualWorkshop} from './player/dualWorkshop'",
  "export {heavyDemoShot,poseHeavyShot} from './heavyConcept'",
  "export {clipsFor,samplePose} from './player/showMotion'",
  "export {finishRobot} from './robotFinish'",
  "export {batchRigidMeshes} from './rigidMeshes'",
  "export {chassisLighting,cloneForTeam} from './teamMaterials'",
  "export {pairedStep,coreInput,pairDeadlines} from './pilotHud'",
  "export {coreGeometry} from './techCoreGeometry'"
].join('\n')},external:['three','three/*'],bundle:true,write:false,platform:'node',format:'esm'});
const moduleFile=new URL('./.dual-check-'+process.pid+'.mjs',import.meta.url);
writeFileSync(moduleFile,bundle.outputFiles[0].contents);
const api=await import(moduleFile.href).finally(()=>unlinkSync(moduleFile));
const {bindDualHeavy,finishRobot,batchRigidMeshes,cloneForTeam,chassisLighting,coreInput,pairedStep,pairDeadlines,coreGeometry}=api;
const asset='/assets/robot-heavy-dual.glb';
const bytes=readFileSync(new URL('../../frontend/public'+asset,import.meta.url));
const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const model=finishRobot(scene,asset,batchRigidMeshes);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);

test('both elbows stay continuous through the former pole and equivalent shoulder angles',()=>{
  for(const s of sides){
    const at=hub().add(shoulderOffset).add(V(0,0,s*half));
    const elbow=q=>{
      const p=V(upper,0,0);
      for(let i=2;i>=0;i--)p.applyAxisAngle(axis[i],q[i]);
      return p;
    };
    let last;
    for(let i=-100;i<=100;i++){
      const tip=V(i/1000,-1,s*.84).normalize().multiplyScalar(.29).add(at);
      tip.x+=tool;
      const q=solve(s,tip,new Quaternion());
      const p=elbow(q);
      if(last)assert.ok(p.distanceTo(last)<.001);
      last=p;
      const equivalent=q.slice();
      equivalent[0]+=Math.PI;equivalent[1]=Math.PI-q[1];equivalent[2]+=Math.PI;
      const rest=deploy(0,s);
      near(elbow(blendArm(rest,q,.5)).distanceTo(elbow(blendArm(rest,equivalent,.5))),0);
    }
  }
});

test('compact cylinders clear the mast head and keep both pistons inside the bore throughout travel',()=>{
  const raw=scene.clone(),housing=raw.getObjectByName('RearAirGuide');
  const initial=new Box3().setFromObject(housing,true);
  near(initial.max.y,.589);
  assert.ok(new Box3().setFromObject(raw.getObjectByName('LiftGantry'),true).max.y<=.590);
  for(const [i,s] of sides.entries()){
    const slide=raw.getObjectByName('CornerSlide_'+i),rods=slide.getObjectByName('RearPistons_'+i);
    const rest=new Box3().setFromObject(rods,true);
    near(rest.getCenter(V()).z,s*.104);
    for(let j=-50;j<=200;j++){
      slide.position.y=-j/1000;
      raw.updateMatrixWorld(true);
      const fixed=new Box3().setFromObject(housing,true),moving=new Box3().setFromObject(rods,true);
      near(initial.min.distanceTo(fixed.min),0);near(initial.max.distanceTo(fixed.max),0);
      near(moving.max.y,rest.max.y-j/1000);
      // 6 mm piston, 317..581 mm bore, at least 4 mm to either cap.
      assert.ok(moving.max.y<=.577001&&moving.max.y-.006>=.320999);
    }
    slide.position.y=0;
  }
});

test('wrist pinions counter-rotate about fixed J5 centres on both live arms',()=>{
  const root=cloneForTeam(model,'blue'),rig=bindDualHeavy(root);
  for(const s of sides){
    const n=name(s),pin=root.getObjectByName(n+'WristPinion'),pitch=root.getObjectByName(n+'J6');
    assert.equal(pin.parent,root.getObjectByName(n+'J5'));
    let angle=0;
    for(let i=0;i<=60;i++){
      rig.demonstrateAxis(5,i/60);
      near(pin.position.distanceTo(pitch.position),.040);
      near(pin.quaternion.angleTo(pitch.quaternion.clone().invert()),0);
      angle=Math.max(angle,Math.abs(pitch.rotation.z));
    }
    assert.ok(angle>.1);
  }
});

test('each rear guide moves a complete steering pod without dragging its neighbours or the bridge',()=>{
  const root=cloneForTeam(model,'blue'),rig=bindDualHeavy(root);
  const frame=root.getObjectByName('FrameC');
  const bridge=new Box3().setFromObject(frame,true);
  for(const i of [2,3]){
    assert.ok(root.getObjectByName('FrontMount_'+i).getObjectByName('SteerModule_'+i));
    for(const name of ['Runner_','CornerSlide_','CornerGuide_'])assert.ok(!root.getObjectByName(name+i));
  }
  for(let i=0;i<2;i++){
    const {pod,runner}=rig.corners[i];
    assert.ok(pod.getObjectByName('SteerModule_'+i)&&pod.getObjectByName('TruckC_'+i));
    rig.travel(i,.2);
    near(runner.position.y,-.1);
    for(let j=0;j<4;j++){
      near(root.getObjectByName('Wheel_'+j).getWorldPosition(V()).y,spec.wheel_radius_m-(i===j?.2:0));
      if(j<2)near(root.getObjectByName('CornerGuide_'+j).getWorldPosition(V()).y,0);
    }
    assert.ok(bridge.equals(new Box3().setFromObject(frame,true)));
    rig.travel(i,0);
  }
});
test('rear slides return to the tread in the inspection fixture',()=>{
  const root=cloneForTeam(model,'blue'),slide=root.getObjectByName('RearSlide');
  for(let i=0;i<4;i++)assert.equal(!!slide.getObjectByName('SteerModule_'+i),i<2);
  const rig=bindDualHeavy(root);
  assert.ok(!root.getObjectByName('FrameA')&&!root.getObjectByName('FrameB'));
  const radius=spec.wheel_radius_m;
  for(let j=0;j<=500;j++){
    const t=j/500,{y,angle,edge,extension}=stair(t,spec.wheelbase_m,radius);
    root.position.y=y;root.rotation.z=angle;for(const i of [0,1])rig.travel(i,extension);
    assert.ok(extension>=-1e-8&&extension<=.090001);
    for(let i=0;i<4;i++){
      const p=root.getObjectByName('Wheel_'+i).getWorldPosition(V());
      assert.ok(Math.hypot(Math.max(0,edge-p.x),Math.max(0,p.y-.09))>=radius-1e-6);
      if(t<=.68&&i<2)near(p.y,radius);
      if(t>=.33&&i>=2||t>=.86)near(p.y,radius+.09);
    }
  }
  for(const {pod} of rig.corners)near(pod.position.y,0);
});

test('2712 side feed stays coaxial, yaw chain is 1:1 and pitch linkage closes',()=>{
  const root=cloneForTeam(model,'red'),rig=bindDualHeavy(root);
  const at=(name,p=V())=>root.getObjectByName(name).localToWorld(p);
  const r={team:'red',alive:true,carried_units:0,launcher:'installed',ammo:feedCapacity};
  const tick=(time,rise,yaw,pitch,ammo=feedCapacity)=>{
    const state={...r,ammo,last_shot_time:1,dual_launcher:{rise,yaw,pitch,ready:true,trigger:true}};
    rig.live({time,court:{width:28,height:15}},null,state,state,1,0,0,false);
  };
  let min=Infinity;
  rig.preview(0);
  const batch=root.getObjectByName('HCFeedRounds'),matrix=new Matrix4();
  assert.ok(batch.isInstancedMesh&&batch.material.normalMap&&batch.material.transparent);
  assert.equal(batch.count,feedCapacity);
  near(batch.geometry.parameters.radius,.021);
  for(let j=0;j<feedCapacity;j++){
    const p=feedPointAt(j,0,root.getObjectByName('SpinePitch').rotation.z,V());
    near(at('DualBall_'+j).distanceTo(at('Waist',p)),0);
    batch.getMatrixAt(j,matrix);
    near(at('DualBall_'+j).distanceTo(batch.localToWorld(V().setFromMatrixPosition(matrix))),0);
    assert.equal(root.getObjectByName('DualBall_'+j).children.length,0);
  }
  for(let i=0;i<=160;i++){
    const u=i/160;
    tick(2,u,.08*(2*u-1),spec.pitch_limits_rad[0]*(1-u)+spec.pitch_limits_rad[1]*u);
    near(at('Waist',deckFeed.getPointAt(1)).distanceTo(at('SpinePitch',dualFeedPath.getPointAt(0))),0);
    near(root.getObjectByName('DualYawInput').rotation.y,rig.waist.rotation.y);
    const chain=root.getObjectByName('DualYawChain').children[0];
    assert.ok(chain.isInstancedMesh&&chain.count===44);
    near(at('Waist',deckFeed.getPointAt(0)).distanceTo(V(.117,.253,0)),0);
    near(at('DualPitchLink',V(.055,0,0)).distanceTo(at('DualPitchSeat',V(0,-.049,0))),0);
    near(at('ChestSeat').distanceTo(at('ChestModule')),0);
    near(at('DualPitchBridge').distanceTo(at('DualPitchInput')),0);
    near(at('DualPitchBridge',V(.055)).distanceTo(at('DualPitchSeat')),0);
    const fold=root.getObjectByName('SpinePitch').rotation.z;
    for(let j=0;j<feedCapacity;j++){
      const expected=j<2?at('ChestModule',V(.092-j*.048,0,0)):
        at('Waist',feedPointAt(j,-.5-.092/.048,fold,V(),rig.module.rotation.z));
      near(at('DualBall_'+j).distanceTo(expected),0);
      if(j===0)continue;
      for(let k=0;k<=50;k++){
        const shift=k/50;
        if(j+shift<=feedCapacity-.65)min=Math.min(min,feedPointAt(j,shift,fold,V()).distanceTo(feedPointAt(j-1,shift,fold,V())));
      }
    }
  }
  assert.ok(min>.042,String(min));
  tick(1.05,1,0,.2,2);
  const first=at('DualBall_0');
  assert.equal(root.getObjectByName('DualBall_2').visible,false);
  tick(2,1,0,.2,0);
  assert.equal(root.getObjectByName('DualBall_0').visible,false);
  tick(1.05,1,0,.2,2);
  near(at('DualBall_0').distanceTo(first),0);
  tick(1.2,1,0,.2,2);
  assert.ok(at('DualBall_0').distanceTo(first)>.02);
  // A frame spanning the last shot must not remove the round early.
  const old={...r,ammo:1,dual_launcher:{rise:1,yaw:.2,pitch:.36,ready:true,trigger:true}};
  const empty={...old,ammo:0,last_shot_time:1};
  const frame=time=>({time,court:{width:28,height:15}});
  for(const alpha of [.25,.75,.25]){
    rig.live(frame(1.02),frame(.98),empty,old,alpha,0,0,false);
    assert.equal(root.getObjectByName('DualBall_0').visible,alpha<.5);
    if(alpha<.5)near(at('DualBall_0').distanceTo(at('ChestModule',V(.092,0,0))),0);
    assert.equal(root.getObjectByName('DualBall_1').visible,false);
  }
});

test('sliding feed keeps the row continuous and indexes the rollers with the shot',()=>{
  const bot=cloneForTeam(model,'red'),rig=bindDualHeavy(bot),matrix=new Matrix4();
  const pins=bot.getObjectByName('DualFeedRollers');
  const draw=(rise,pitch,age)=>{
    const r={team:'red',alive:true,carried_units:0,ammo:10,launcher:'installed',
      last_shot_time:1,dual_launcher:{rise,yaw:0,pitch,ready:rise===1,trigger:true}};
    rig.live({time:1+age,court:{width:28,height:15}},null,r,r,1,0,0,true);
    const row=Array.from({length:10},(_,i)=>bot.getObjectByName('DualBall_'+i).getWorldPosition(V()));
    for(let i=1;i<row.length;i++){
      const gap=row[i].distanceTo(row[i-1]);
      assert.ok(gap>.0425&&gap<.04801,String(gap));
    }
    if(pins.count){
      pins.getMatrixAt(0,matrix);
      near(matrix.elements[12],rig.module.position.x);
    }
    return row;
  };
  for(let i=0;i<=60;i++)draw(i/60,0,1);
  const angle=spec.pitch_limits_rad[0];
  const start=draw(1,angle,0);
  pins.getMatrixAt(2,matrix);
  const x=matrix.elements[12];
  draw(1,angle,.08);
  pins.getMatrixAt(2,matrix);
  assert.notEqual(matrix.elements[12],x);
  for(let i=0;i<=40;i++)draw(1,angle,i/200);
  const end=draw(1,angle,.2);
  near(start[0].distanceTo(end[1]),0);
  near(draw(1,angle,0)[0].distanceTo(start[0]),0);
});

test('2712 gallery indexes one pocket per shot and launches from the pitched muzzle on seek',()=>{
  const root=cloneForTeam(model,'blue'),rig=bindDualHeavy(root,true),shot=new Mesh();
  const clips=api.clipsFor({asset}),selected=clips.findIndex(c=>c.label==='发射');
  const clock={};
  assert.equal(clips[selected].duration,4);
  const balls=Array.from({length:feedCapacity+2},(_,i)=>root.getObjectByName('DualBall_'+i));
  const sample=elapsed=>{
    api.samplePose(clock,clips[selected],elapsed/clips[selected].duration);
    const age=rig.preview(12.5,{yaw:0,...api.heavyDemoShot(clock.current)});
    api.poseHeavyShot(shot,rig.module,root,age);
    const row=balls.filter(b=>b.visible).map(b=>b.getWorldPosition(V()));
    for(let i=1;i<row.length;i++)assert.ok(row[i].distanceTo(row[i-1])>.042);
    return row;
  };
  for(const t of [3.1,.5,1.8]){
    const before=sample(t-.01);
    assert.equal(shot.visible,false);
    const fired=sample(t);
    assert.ok(shot.visible);
    near(shot.position.distanceTo(rig.module.localToWorld(V(.304,0,0))),0);
    fired.forEach((p,i)=>near(p.distanceTo(before[i+1]),0));
    for(let i=1;i<=20;i++)sample(t+i/100);
    const flight=shot.position.clone();
    assert.ok(flight.distanceTo(rig.module.localToWorld(V(.304,0,0)))>.3);
    sample(t+.51);
    assert.equal(shot.visible,false);
    sample(t+.2).forEach((p,i)=>near(p.distanceTo(before[i]),0));
    near(shot.position.distanceTo(flight),0);
  }
  near(rig.preview(12.4),.1);
  const muzzle=rig.module.localToWorld(V(.304,0,0));
  near(rig.preview(12.7),.4);
  near(muzzle.distanceTo(rig.module.localToWorld(V(.304,0,0))),0);
  assert.equal(rig.preview(12.5,{yaw:0,pitch:.1}),Infinity);
});

test('live chassis retains its joints, two handle frames, four team lamps and power state after batching',()=>{
  assert.equal(animations.length,0);
  assert.equal(model.getObjectByName('Level4Station'),undefined);
  for(const team of ['red','blue']){
    const robot=cloneForTeam(model,team),rig=bindDualHeavy(robot),lights=chassisLighting(robot);
    const pos=n=>robot.getObjectByName(n).getWorldPosition(V());
    const tick=(r,t,yaw=0,pitch=0)=>rig.live({time:t,court:{width:28,height:15}},null,r,r,1,yaw,pitch,false);
    const r={team,alive:true,carried_units:0};
    tick(r,0);
    assert.ok(!rig.module.visible&&rig.arms.every(a=>!a.unit.visible));
    assert.ok(pos('Chest').y<.45);
    for(const a of rig.arms){
      const n=name(a.s);
      near(pos(n+'J1').distanceTo(pos(n+'J4')),upper);
      near(pos(n+'J4').distanceTo(pos(n+'J5')),fore);
    }
    for(const t of [1.6,2.55,3.85,4.15]){
      tick({...r,launcher:'installing',launcher_progress:t/6},t);
      assert.ok(rig.module.visible);
      for(const s of sides)near(pos(name(s)+'TCP').distanceTo(pos(name(s)+'Handle')),0);
    }
    tick({...r,launcher:'installed'},6,.3,.14);
    near(pos('ChestModule').distanceTo(pos('ChestSeat')),0);
    near(rig.module.rotation.z,-Math.PI/2);
    assert.ok(robot.getObjectByName('DualFeedRollers').count>4);
    assert.ok(robot.getObjectByName('DualFeedSlide').count>4);
    near(rig.module.localToWorld(V(.304)).y,.373+.250*Math.cos(80*Math.PI/180)+.177*Math.sin(80*Math.PI/180)-.304*Math.sin(Math.PI/18));
    near(rig.waist.rotation.y,0);
    const armed={...r,launcher:'installed',dual_launcher:{rise:1,yaw:-.3,pitch:.14,trigger:true,ready:true}};
    tick(armed,6.1,-1.5,-.23);
    near(rig.module.rotation.z,.14);
    assert.equal(robot.getObjectByName('DualFeedSlide').count,0);
    near(rig.waist.rotation.y,.3);
    near(robot.getObjectByName('SpinePitch').rotation.z,0);
    const muzzle=rig.module.localToWorld(V(.304,0,0));
    const reach=.087+.304*Math.cos(.14);
    near(muzzle.distanceTo(V(.117+reach*Math.cos(.3),.373+.250+.304*Math.sin(.14),-reach*Math.sin(.3))),0);
    for(const s of sides){
      const tip=pos(name(s)+'TCP');
      assert.ok(tip.distanceTo(pos(name(s)+'J1'))<upper+fore);
    }
    const halo=robot.getObjectByName('DualGlow').material.uniforms;
    const lamps=robot.getObjectsByProperty('name','SideArmorLamps');
    assert.equal(lamps.length,4);
    for(const alive of [true,false,true]){
      // Match CourtScene: the glow samples the powered lamp material.
      lights.power(alive);
      tick({...r,alive},7);
      assert.equal(halo.energy.value>0,alive);
      for(const lamp of lamps){
        assert.ok(lamp.material.emissive.equals(new Color(team==='red'?'#ff2015':'#005aff')));
        assert.equal(lamp.material.emissiveIntensity>0,alive);
      }
    }
  }
});
test('four distinct slots travel folded, including playback, yaw and fitted or idle states',()=>{
  for(const team of ['red','blue']){
    const bot=cloneForTeam(model,team),rig=bindDualHeavy(bot);
    const pos=n=>bot.getObjectByName(n).getWorldPosition(V());
    const wheels=[0,1,2,3].map(i=>pos('Wheel_'+i));
    const frame={time:30,court:{width:28,height:15},teams:{[team]:{resource_units:[]}}};
    const r={team,alive:true,vx:1,vy:0,arm_mode:'stow',carried_units:2,
      dual_cargo:{bays:[1,2],hands:[3,4],extension:0}};
    const stow=()=>near(bot.getObjectByName('SpinePitch').rotation.z,80*Math.PI/180);
    const inspect=()=>{
      const centres=[];
      for(const a of rig.arms){
        assert.ok(a.unit.visible&&a.parked.visible);
        const centre=obj=>obj.getObjectByName('HeavyEnergyUnit').localToWorld(V(.075,0,0));
        near(centre(a.unit).distanceTo(a.tcp.getWorldPosition(V())),0);
        near(centre(a.parked).distanceTo(V(.198,.431,a.s*.108)),0);
        centres.push(centre(a.unit),centre(a.parked));
        const side=name(a.s);
        const yaw=bot.getObjectByName(side+'J1').quaternion;
        const drive=bot.getObjectByName(side+'ShoulderPinion');
        near(drive.quaternion.angleTo(yaw.clone().multiply(yaw).invert()),0);
        near(pos(side+'J1').distanceTo(pos(side+'J4')),upper);
        near(pos(side+'J4').distanceTo(pos(side+'J5')),fore);
      }
      wheels.forEach((v,i)=>near(pos('Wheel_'+i).distanceTo(v),0));
      return centres;
    };
    for(const launcher of ['locked','unlocked','fitted','installed']){
      const travelling={...r,launcher};
      rig.live(frame,null,travelling,travelling,1,.3,.04,false);
      stow();
      const centres=inspect();
      for(let i=0;i<4;i++)for(const other of centres.slice(i+1))assert.ok(centres[i].distanceTo(other)>.095);
    }
    const reach={...r,arm_mode:'assembly',last_raw_zones:[team+'_assembly'],arm_tip:[14.53,7.02,.86],
      arm2_tip:[14.45,7.92,.64],dual_cargo:{...r.dual_cargo,extension:1}};
    const work={...frame,assemblies:{[team]:{difficulty:4,stage:'moving',second:{}}}};
    for(const alpha of [0,.25,.5,.75,1,.5,0,1]){
      rig.live(work,frame,reach,r,alpha,0,0,false);
      inspect();
      const angle=bot.getObjectByName('SpinePitch').rotation.z;
      assert.ok(angle>=-Math.PI/6-1e-7);
      if(alpha===1)assert.ok(angle<0);
    }
    rig.live(frame,work,r,reach,1,0,0,false);
    stow();inspect();
  }
});

test('gallery transfers two units, follows both level-four pins and seeks back without duplicates',()=>{
  const bot=cloneForTeam(model,'red'),rig=bindDualHeavy(bot,true),shop=api.dualWorkshop(rig,'red');
  const pose=(label,t)=>{
    assert.ok(shop.update(label,t));
    bot.updateMatrixWorld(true);shop.root.updateMatrixWorld(true);
    return rig.arms.map((a,i)=>{
      const socket=shop.stations[i].g;
      const onPin=shop.root.visible&&socket.root.parent.visible&&socket.unit.visible;
      assert.equal(Number(a.unit.visible)+Number(a.parked.visible)+Number(onPin),1);
      const point=onPin?socket.unit.localToWorld(V(.075,0,0)):(a.unit.visible?a.unit:a.parked).getWorldPosition(V());
      return point;
    });
  };
  try{
    for(const label of ['双臂取矿','四级兑矿']){
      let last;
      for(let n=0;n<=600;n++){
        const points=pose(label,n/600);
        for(let i=0;i<2;i++){
          const jump=last?points[i].distanceTo(last[i]):0;
          assert.ok(jump<.012,label+' jump at '+n+' arm '+i+' = '+jump);
        }
        last=points;
      }
    }
    for(const t of [0,2.6,3.2,4.2,4.933,5.7,6.1,7.6,2.6]){
      const points=pose('四级兑矿',(t+3.2)/10.8);
      for(const [i,a] of rig.arms.entries()){
        const {core}=exchange(t,a.s),g=shop.stations[i].g;
        near(g.slide.position.y,core.slide);near(g.unit.position.x,core.depth);
        near(g.q.rotation.x,core.q);near(g.p.rotation.z,core.p);
        if(t<=6.1)near(a.tcp.getWorldPosition(V()).distanceTo(points[i]),0);
      }
    }
    assert.equal(shop.update('',0),false);
    assert.ok(!shop.root.visible);
  }finally{shop.dispose();}
});
test('live left and right grippers follow their respective inclined sockets after a team switch',()=>{
  for(const pose of [demoPose,[-.042,.2,.5,45,60,0]])for(const team of ['red','blue']){
    const bot=cloneForTeam(model,team),rig=bindDualHeavy(bot);
    const other=team==='red'?'blue':'red';
    const robot={team,alive:true,carried_units:0,last_raw_zones:[team+'_assembly']};
    const fixtures=[-1,1].map(s=>{
      const g=coreGeometry(),{center,rot}=coreFrame(s,pose);
      if(pose!==demoPose)center.z+= (s>0?.4-.35:0)-datum.z;
      g.head.position.copy(center);g.head.quaternion.copy(rot);
      return g;
    });
    const seats={[team]:fixtures[0].unit,[other]:fixtures[1].unit};
    for(const time of [1,2.6,3.3,4.1,4.93,5.5,5.76]){
      const progress=fixtures.map((g,i)=>{
        // Reuse the clip's linear strokes. The live rig below solves the
        // wrist and torso for each fixture, independently of the clip IK.
        const {core}=exchange(time,i===0?-1:1);
        g.slide.position.y=core.slide;g.q.rotation.x=core.q;g.p.rotation.z=core.p;
        g.unit.position.x=core.depth;
        return {inserted:.169-core.depth};
      });
      const state={...progress[0],difficulty:4,stage:'inserting',second:progress[1]};
      rig.live({time,assemblies:{[team]:state}},null,robot,robot,1,0,0,false,seats);
      for(const arm of rig.arms){
        const expected=seats[arm.s<0?team:other].localToWorld(V(.075,0,0));
        near(arm.tcp.getWorldPosition(V()).distanceTo(expected),0);
        assert.equal(arm.unit.visible,false);
      }
    }
    fixtures.forEach(g=>g.dispose());
  }
});
test('both hands back out of the flipped heads before the shoulders fold',()=>{
  // Player terrain, seed 42, red at 193.80 s. Freeze the chassis here so
  // driving away cannot hide a sweep through the inclined housings.
  const heads=[
    [[.519726,.632200,-.378706],[-.224925,-.897126,.103658,.365826],-24],
    [[.519723,.636313,.372096],[-.222917,-.897679,-.098744,-.367056],0],
  ].map(([pos,q,angle])=>{
    const h=coreGeometry();
    h.head.position.fromArray(pos);h.head.quaternion.fromArray(q).normalize();
    h.q.rotation.x=angle*Math.PI/180;h.p.rotation.z=Math.PI/2;
    h.slide.position.y=-.108;h.unit.position.x=.069;
    h.root.updateMatrixWorld(true);
    return h;
  });
  const seats={red:heads[0].unit,blue:heads[1].unit};
  const solids=heads.flatMap(h=>['CoreHousing','CorePFork','CoreMark','CoreAssemblyPin'].map(key=>{
    const n=h.root.getObjectByName(key);
    return {tree:new MeshBVH(n.geometry),inv:n.matrixWorld.clone().invert()};
  }));
  const relative=new Matrix4();
  for(const hz of [30,60,120]){
    const bot=cloneForTeam(model,'red'),rig=bindDualHeavy(bot);
    const parts=[];
    for(const s of sides)bot.getObjectByName(name(s)+'J4').traverseVisible(o=>{
      if(o.isMesh)parts.push(o);
    });
    const robot={team:'red',alive:true,carried_units:0,last_raw_zones:['red_assembly'],
      dual_cargo:{extension:1,hands:[null,null],bays:[null,null]}};
    const frame={time:0,court:{width:28,height:15},assemblies:{red:{
      stage:'inserting',difficulty:4,inserted:.1,second:{inserted:.1},assembly_core:2}}};
    rig.live(frame,null,robot,robot,1,0,0,false,seats);
    const grips=rig.arms.map(a=>a.tcp.getWorldPosition(V()));
    let prev=frame,old=robot;
    for(let i=1;i<=hz;i++){
      const time=i/hz;
      const f={...frame,time,assemblies:{red:{...frame.assemblies.red,stage:'complete'}}};
      // A legacy recording has no extended-arm state after confirmation.
      const r={...robot,dual_cargo:hz===30?undefined:{...robot.dual_cargo,extension:1-time/1.3}};
      rig.live(f,prev,r,old,1,0,0,false,seats);
      rig.arms.forEach((a,k)=>{
        const p=a.tcp.getWorldPosition(V());
        assert.ok(p.distanceTo(grips[k])*hz<2.6,'wrist jump at '+time);
        if(time<=.07)near(p.distanceTo(grips[k]),0);
        grips[k]=p;
      });
      for(const part of parts){
        part.updateWorldMatrix(true,false);
        for(const {tree,inv} of solids)
          assert.ok(!tree.intersectsGeometry(part.geometry,relative.multiplyMatrices(inv,part.matrixWorld)),
            part.parent.name+' crossed the core at '+time);
      }
      prev=f;old=r;
    }
  }
  // Same parked car at 196.50 s. Both heads now tip down to discharge
  // the units, while the player can already raise the chest again.
  const tipped=[[.663436,-.639854,-.267111,.281233],[.664965,-.638380,.270615,-.277597]];
  const housings=heads.map((h,i)=>{
    h.head.quaternion.fromArray(tipped[i]).normalize();
    h.q.rotation.x=h.p.rotation.z=0;
    h.slide.position.y=-.208;
    h.root.updateMatrixWorld(true);
    const n=h.root.getObjectByName('CoreHousing');
    return {tree:new MeshBVH(n.geometry),inv:n.matrixWorld.clone().invert()};
  });
  const bot=cloneForTeam(model,'red'),rig=bindDualHeavy(bot);
  const r={team:'red',alive:true,launcher:'fitted',carried_units:0,
    dual_cargo:{extension:0,hands:[null,null],bays:[null,null]},
    dual_launcher:{rise:1,pitch:.128333,yaw:.074677,ready:false,trigger:true}};
  rig.live({time:196.5,assemblies:{red:{stage:'complete',difficulty:4}}},null,r,r,1,0,0,false,seats);
  bot.updateMatrixWorld(true);
  for(const s of sides)bot.getObjectByName(name(s)+'J4').traverseVisible(part=>{
    if(part.isMesh)for(const {tree,inv} of housings)
      assert.ok(!tree.intersectsGeometry(part.geometry,relative.multiplyMatrices(inv,part.matrixWorld)),
        part.parent.name+' crossed a discharging head');
  });
  for(const h of heads)h.dispose();
});

test('paired Q commands use two angles and the finished side waits for explicit step 6',()=>{
  const robot={team:'red',alive:true,arm_count:2,last_raw_zones:['red_assembly']};
  const travel=()=>({inserted:.1,lifted:.1,flipped:90,step_times:[188.2,194.8,null,null,null]});
  const state={...travel(),stage:'inserting',attempt:3,difficulty:4,ready_at:186,retry_at:0,second:travel(),
    cores:timing.targets.map((target_rotation,core)=>({core,operation:'rotating',target_rotation,rotation:0,confirmed:false}))};
  const send=step=>coreInput(state,robot,200,0,{core:0,attempt:3,paired:true,step});
  assert.equal(pairedStep(state,robot),5);
  assert.deepEqual(send(5),{assembly_core:2,assembly_rotate:-25,assembly_rotate2:-5});
  state.second.step_times[3]=198;
  state.cores[1].operation='complete';
  assert.equal(pairedStep(state,robot),null);
  assert.deepEqual(send(5),{assembly_core:0,assembly_rotate:-25});
  assert.deepEqual(pairDeadlines(state,0,200),[{step:5,left:3}]);
  state.step_times[3]=200;
  state.cores[0].operation='complete';
  assert.equal(pairedStep(state,robot),6);
  assert.deepEqual(send(5),{});
  assert.equal(coreInput(state,robot,200,0,null).assembly_confirm,undefined);
  assert.deepEqual(send(6),{assembly_core:2,assembly_confirm:true});
  state.retry_at=201;
  assert.equal(send(6).assembly_confirm,undefined);
});
test('demo uses permitted E coordinates, inclined face normals, paired deadlines and a clear base plane',()=>{
  const [x,y,z,theta,phi,alpha]=demoPose;
  assert.ok(x>=-.1&&x<=0&&y>=.1&&y<=.3&&z>=.5&&z<=.7);
  assert.ok(Math.abs(theta)<=90&&phi>=0&&phi<90&&Math.abs(alpha)<=45);
  const a=coreFrame(1).entry,b=coreFrame(-1).entry;
  near(a.x,b.x);near(a.y,b.y);near(a.z-b.z,.35);
  assert.equal(timing.limit,45);assert.equal(timing.window,5);
  assert.ok(timing.hold>=.3&&timing.hold<=.5);
  for(const step of [2,3,5,6]){
    const [l,r]=timing.done.map(times=>times[step-2]);
    assert.ok(Math.abs(l-r)<=timing.window&&Math.max(l,r)<timing.limit);
  }
  for(const s of sides){
    const {rot,center}=coreFrame(s);
    const normal=V(1,0,0).applyQuaternion(rot);
    near(normal.y,Math.cos(phi*Math.PI/180));
    const rig=coreGeometry();
    rig.unit.visible=false;
    rig.head.position.copy(center);rig.head.quaternion.copy(rot);
    let clearance=Infinity;
    const vertex=V();
    for(const t of [0,...timing.done.flat()]){
      const {core}=exchange(t,s);
      rig.slide.position.y=core.slide;rig.q.rotation.x=core.q;rig.p.rotation.z=core.p;
      rig.head.updateMatrixWorld(true);
      rig.head.traverseVisible(o=>{
        if(!o.isMesh)return;
        const points=o.geometry.getAttribute('position');
        for(let i=0;i<points.count;i++){
          vertex.fromBufferAttribute(points,i).applyMatrix4(o.matrixWorld);
          clearance=Math.min(clearance,vertex.x-datum.x,s*vertex.z);
        }
      });
    }
    assert.ok(clearance>=0,'clearance '+clearance);
    rig.dispose();
  }
});
test('both open grippers clear the end caps before the wrists swing away',()=>{
  const bot=cloneForTeam(model,'red'),rig=bindDualHeavy(bot,true);
  for(const t of [0,.04,.065,.1,.14,.86,.89,.92,.935,.95,.96,.975,1]){
    rig.transfer(t,true);
    bot.updateMatrixWorld(true);
    for(const {s,parked} of rig.arms){
      const ore=parked.getObjectByName('CoreEnergyUnit');
      assert.ok(parked.visible);
      const tree=ore.geometry.boundsTree??=new MeshBVH(ore.geometry,{indirect:true});
      const inv=ore.matrixWorld.clone().invert();
      for(const node of ['Pad0','Pad1','JawLink0','JawLink1']){
        bot.getObjectByName(name(s)+node).traverse(part=>{
          if(part.isMesh)assert.ok(!tree.intersectsGeometry(part.geometry,new Matrix4().multiplyMatrices(inv,part.matrixWorld)),
            name(s)+node+' touches parked unit at '+t);
        });
      }
    }
  }
});
test('dual jaws preserve the dispenser bore through axial withdrawal and bay handoff',()=>{
  const seats=JSON.parse(readFileSync(new URL('../../config/resource_units_2027.json',import.meta.url))).red;
  for(const arm of [0,1])for(const seat of seats){
    const bot=cloneForTeam(model,'red'),rig=bindDualHeavy(bot),a=rig.arms.find(a=>a.k===arm);
    const dir=V(-seat.axis[0],seat.axis[2],-seat.axis[1]).normalize();
    const center=V(.36,.59,a.s*.15),bore=center.clone().addScaledVector(dir,-.075);
    const xyz=v=>[v.x+14,v.z+7.5,v.y];
    const source={instance:String(seat.instance),axis:[dir.x,dir.z,dir.y],feed:[1,0,0],bore:xyz(bore)};
    const frame={time:30,court:{width:28,height:15},teams:{red:{resource_units:[source]}}};
    const tip=xyz(center.clone().add(V(.04,0,0)));
    const r={team:'red',alive:true,arm_tip:tip,arm2_tip:tip,carried_units:0,
      dual_cargo:{bays:[null,null],hands:[null,null],extension:1}};
    r.unit_pickup={arm,instance:source.instance,stage:'approaching',held:false,progress:0,elapsed:1};
    rig.live(frame,null,r,r,1,0,0,false);
    const entry=a.tcp.getWorldPosition(V());
    assert.ok(entry.x<center.x-.12);
    near(entry.y,center.y);near(entry.z,center.z);
    r.unit_pickup={arm,instance:source.instance,stage:'gripping',held:false,progress:.5};
    rig.live(frame,null,r,r,1,0,0,false);
    near(a.tcp.getWorldPosition(V()).distanceTo(center),0);
    near(V(1,0,0).applyQuaternion(a.tcp.getWorldQuaternion(new Quaternion())).distanceTo(V(1,0,0)),0);
    let last;
    for(let i=0;i<=100;i++){
      const progress=.5+i/200;
      r.unit_pickup={arm,instance:source.instance,stage:i<50?'lifting':'stowing',held:true,progress};
      const previous={...frame};
      frame.time+=.016;
      rig.live(frame,previous,r,r,1,0,0,false);
      const mesh=a.unit.getObjectByName('HeavyEnergyUnit');
      const opening=mesh.localToWorld(V()),cap=mesh.localToWorld(V(.15,0,0));
      if(i===0){
        const ore=mesh.getObjectByName('CoreEnergyUnit');
        const tree=ore.geometry.boundsTree??=new MeshBVH(ore.geometry);
        bot.updateMatrixWorld(true);
        const inv=ore.matrixWorld.clone().invert();
        // Separate the rigid wrist housing from the moving finger pads.
        bot.getObjectByName(name(a.s)+'J7').traverse(part=>{
          if(part.isMesh&&!a.tcp.getObjectById(part.id))
            assert.ok(!tree.intersectsGeometry(part.geometry,new Matrix4().multiplyMatrices(inv,part.matrixWorld)),
              'wrist touches dispenser unit '+seat.instance);
        });
      }
      if(i<=21){
        near(cap.sub(opening).normalize().distanceTo(dir),0);
        near(opening.clone().sub(bore).cross(dir).length(),0);
        if(i===0||i===21)near(opening.distanceTo(bore),i===0?0:.12);
      }
      if(i===32)assert.ok(opening.x<bore.x-.12);
      if(i>=83){
        near(opening.x,.198);near(opening.z,a.s*.108);
        near(cap.sub(opening).normalize().distanceTo(V(0,1,0)),0);
        assert.ok(opening.y>=.356-1e-6&&opening.y<=.476+1e-6);
        if(i===83)near(opening.y,.476);
      }
      if(last)assert.ok(last.distanceTo(opening)<.03,'step '+i+' '+last.distanceTo(opening));
      last=opening;
    }
    const parked=a.parked.getObjectByName('HeavyEnergyUnit');
    near(last.distanceTo(parked.localToWorld(V())),0);
    const held=a.unit.getObjectByName('HeavyEnergyUnit');
    near(held.getWorldQuaternion(new Quaternion()).angleTo(parked.getWorldQuaternion(new Quaternion())),0);
  }
});


test('both team benches support the same launcher through FPV pickup, seek and cancellation',()=>{
  const config=file=>JSON.parse(readFileSync(new URL('../../config/'+file,import.meta.url)));
  for(const court of [config('rules.json').maps.rmuc2027,config('rmul2027.json')])for(const team of ['red','blue']){
    const robot=cloneForTeam(model,team),body=new Group();
    body.add(robot);
    const rig=bindDualHeavy(robot),optic=api.bindGroundOptics(robot),camera=new PerspectiveCamera(64,1.7,.1,100);
    const at=n=>robot.getObjectByName(n).getWorldPosition(V());
    const bench=[...court.obstacles,...court.terrain].find(o=>o.id===team+'_workbench');
    const zone=court.zones.find(o=>o.id===bench.id);
    const top=bench.elevation??bench.bottom+bench.height;
    const frame=(time,launcher='installing')=>{
      const r={team,role:'heavy',alive:true,launcher,launcher_progress:time/6,ammo:0,carried_units:0};
      rig.live({time,court},null,r,r,1,1,.3,true);
      api.rideLens(camera,optic.sample(r,1,.3));
      near(camera.position.distanceTo(at('OpticalCenter')),0);
      assert.ok(rig.module.visible&&robot.visible);
      return at('ChestModule');
    };
    const parked=frame(0,'locked');
    near(parked.y,top+.165);
    rig.module.updateWorldMatrix(true,true);
    const bounds=new Box3().setFromObject(rig.module,true);
    for(const a of [bounds.min,bounds.max])for(const b of [bounds.min,bounds.max]){
      const x=a.x+court.width/2-bench.x,y=b.z+court.height/2-bench.y;
      assert.ok(x>=0&&x<=bench.w&&y>=0&&y<=bench.h);
      if(bench.polygon)assert.ok(Math.min(x,bench.w-x)+Math.min(y,bench.h-y)>=.05);
    }
    for(const side of sides){
      const foot=rig.module.localToWorld(V(.143,-.165,.142*side));
      const x=foot.x+court.width/2,y=foot.z+court.height/2;
      assert.ok(x>=bench.x&&x<=bench.x+bench.w&&y>=bench.y&&y<=bench.y+bench.h);
    }
    body.position.set(zone.x-court.width/2,top-.4,zone.y-court.height/2);
    body.rotation.y=.35;
    for(const t of [0,.5,1,1.6,1.65])near(frame(t).distanceTo(parked),0);
    for(let i=160;i<=415;i+=5){
      frame(i/100);
      camera.updateMatrixWorld();
      for(const s of sides){
        const handle=at(name(s)+'Handle');
        near(at(name(s)+'TCP').distanceTo(handle),0);
        const screen=handle.project(camera);
        assert.ok(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&Math.abs(screen.z)<1);
      }
    }
    near(frame(6,'fitted').distanceTo(at('ChestSeat')),0);
    near(frame(1).distanceTo(parked),0);
    frame(3);
    near(frame(0,'locked').distanceTo(parked),0);
  }
});

test('chest locks before release, SM11 checks before spin-up, and cancellation resets both',()=>{
  const root=cloneForTeam(model,'blue'),rig=bindDualHeavy(root);
  const lighting=chassisLighting(root),matrix=new Matrix4();
  const lock=root.getObjectByName('ChestLocks'),wheel=root.getObjectByName('HCSpin0');
  const rest=wheel.quaternion.clone();
  const frame=(progress,launcher='installing')=>{
    const time=progress*spec.launcher_install_s;
    const r={team:'blue',alive:true,carried_units:0,launcher,launcher_progress:progress,ammo:2,heat:3,max_heat:10};
    lighting.heat(r);
    rig.live({time,court:{width:28,height:15},robot_models:{2712:spec}},null,r,r,1,0,0,false);
    lock.getMatrixAt(0,matrix);
    return matrix.elements[12];
  };
  const open=frame(3.85/11),half=frame(4/11),closed=frame(4.15/11);
  assert.ok(open>half&&half>closed);
  near(open-closed,.015);
  near(lighting.display.value,0);
  near(frame(6/11),closed);
  near(lighting.display.value,0);
  frame(7.2/11);
  near(lighting.display.value,1);
  near(rest.angleTo(wheel.quaternion),0);
  let start=0,end=0;
  for(let i=831;i<=1000;i++){
    const before=wheel.quaternion.clone();
    frame(i/1000,i===1000?'fitted':'installing');
    if(i===860)start=before.angleTo(wheel.quaternion);
    if(i===1000)end=before.angleTo(wheel.quaternion);
  }
  assert.ok(start>0&&start<end);
  near(end,spec.launcher_install_s/1000*482*Math.PI/30);
  near(lighting.display.value,.3);
  near(frame(0,'locked'),open);
  near(lighting.display.value,0);
  near(rest.angleTo(wheel.quaternion),0);
});
