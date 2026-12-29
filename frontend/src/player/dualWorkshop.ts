import * as T from 'three';
import type {bindDualHeavy} from '../dualHeavy';
import {bay,bayCentre,bayLift,bayFold,seat,ease,solve,blendArm,openPose,gripOrientation,V} from '../dualKinematics';
import {coreGeometry} from '../techCoreGeometry';
import {lightControl} from '../techCore';
import type {TeamId} from '../types';

const {degToRad,radToDeg,lerp,clamp}=T.MathUtils;
type Dual=ReturnType<typeof bindDualHeavy>;
const X=V(1,0,0);
// Local to the display stand. Each peg holds one upright 150 mm unit.
const pickupX=.412,pickupY=.535,pickupZ=.2;
function post(parent:T.Group,x:number,height:number,z:number,base:T.Material,trim:T.Material){
  function part(w:number,h:number,d:number,y:number,m:T.Material){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),m);
    mesh.position.set(x,y,z);mesh.castShadow=true;parent.add(mesh);
  }
  part(.058,height,.072,height/2,base);
  part(.15,.02,.15,.01,base);
  part(.09,.012,.09,height-.006,trim);
}

// Same two E positions and inclined pin frames as scripts/dual_heavy/motion.mjs.
// The local Q, P and lift nodes drive the wrist, including the Q-axis offset.
function station(s:number,team:TeamId,base:T.Material,trim:T.Material){
  const g=coreGeometry(),lamps=lightControl(g);
  g.foot.visible=g.upper.visible=g.lower.visible=false;
  const rot=g.head.quaternion.setFromEuler(new T.Euler(degToRad(-s*15),Math.PI-s*degToRad(25),degToRad(20),'YZX'));
  const centre=g.head.position.set(.313+.04,.5,.015-.19+(s>0?.35:0)).sub(V(.169,-.208,0).applyQuaternion(rot));
  const flange=V(-.136,0,0).applyQuaternion(rot).add(centre);
  post(g.root,flange.x+.1,flange.y,flange.z,base,trim);
  const bracket=new T.Mesh(new T.BoxGeometry(.155,.045,.08),base);
  bracket.position.copy(flange);bracket.position.x+=.05;g.root.add(bracket);
  const target=s<0?-25:-5;
  const inserted=.6+.1/.05,raised=inserted+.1/.075,flipped=raised+90/90;
  const locked=flipped+Math.abs(target)/60+.4,confirm=6.15;
  const done=[inserted,raised,flipped,locked,confirm];
  const matrix=new T.Matrix4(),point=V(),orientation=new T.Quaternion();
  function pose(t:number,grip:T.Quaternion){
    const stroke=(a:number,b:number)=>clamp((t-a)/(b-a),0,1);
    g.unit.visible=t>=0;
    g.unit.position.x=.169+.06*(1-ease(t,0,.6))-.1*stroke(.6,inserted);
    g.slide.position.y=-.208+.1*stroke(inserted,raised);
    g.p.rotation.z=Math.PI/2*stroke(raised,flipped);
    g.q.rotation.x=degToRad(target*stroke(flipped,flipped+Math.abs(target)/60));
    const rotation=radToDeg(g.q.rotation.x);
    lamps.update(team,{stage:t<0?'moving':t>=confirm?'complete':'inserting',repeat_cooldown_s:t>=confirm?5:0},{
      inserted:.169-g.unit.position.x,lifted:g.slide.position.y+.208,flipped:radToDeg(g.p.rotation.z),rotation,
      target_rotation:target,confirmed:t>=confirm,step_times:done.map(at=>t>=at?at:null),
    },Math.max(0,t),rotation);
    matrix.identity();
    for(const node of [g.head,g.q,g.p,g.slide,g.unit]){node.updateMatrix();matrix.multiply(node.matrix);}
    point.set(.075,0,0).applyMatrix4(matrix);
    orientation.setFromRotationMatrix(matrix).multiply(grip);
    const release=confirm+(s>0?.4:0);
    point.addScaledVector(X.clone().applyQuaternion(orientation),-.069*ease(t,release+.24,release+.82));
    return {point,orientation,gap:.03+.013*ease(t,release,release+.24)};
  }
  return {g,pose,dispose(){lamps.dispose();g.dispose();}};
}

export function dualWorkshop(rig:Dual,team:TeamId){
  const base=new T.MeshStandardMaterial({color:0x324654,metalness:.7,roughness:.45});
  const trim=new T.MeshStandardMaterial({color:0x9876ff,emissive:0x672bcc,emissiveIntensity:1.4});
  const root=new T.Group(),rack=new T.Group(),pair=new T.Group();
  root.add(rack,pair);root.visible=false;
  const stations=rig.arms.map(({s})=>{
    post(rack,pickupX,pickupY-.075,s*pickupZ,base,trim);
    const pin=new T.Mesh(new T.CylinderGeometry(.012,.012,.064,24),base);
    pin.position.set(pickupX,pickupY-.075+.032,s*pickupZ);rack.add(pin);
    const socket=station(s,s<0?team:team==='red'?'blue':'red',base,trim);
    pair.add(socket.g.root);
    return socket;
  });
  function pickup(p:number){
    const travel=ease(p,.38,.67),fold=bayFold*ease(p,.43,.67);
    rig.workshopPose(fold,p*5);
    for(const arm of rig.arms){
      const {s}=arm;
      const y=lerp(pickupY,bayCentre,travel)+bayLift*(ease(p,.23,.38)-ease(p,.67,.8));
      const point=V(lerp(pickupX,seat,travel),y,s*lerp(pickupZ,bay,travel));
      const hold=p>=.23&&p<.8;
      const grip=gripOrientation({s,point,orientation:arm.seated},fold);
      const withdraw=1-ease(p,.085,.16)+ease(p,.86,.94);
      const tip=point.clone().addScaledVector(X.clone().applyQuaternion(grip),-.095*withdraw);
      const q=solve(s,tip,grip,fold,true);
      arm.set(blendArm(openPose(s),q,ease(p,0,.085)-ease(p,.94,1)),lerp(.043,.03,ease(p,.16,.23)-ease(p,.8,.86)));
      arm.parked.position.copy(point);arm.parked.quaternion.copy(arm.seated);
      arm.unit.quaternion.copy(grip).invert().multiply(arm.seated);
      arm.unit.visible=hold;arm.parked.visible=!hold;
    }
  }
  function exchange(seconds:number){
    // First unload vertically. Only turn the units once both pegs are clear.
    const t=seconds-3.2,approach=ease(seconds,1.9,3.2),fold=bayFold*(1-approach);
    if(seconds<1.9)rig.transfer(seconds/5,true);
    else rig.workshopPose(fold,seconds);
    for(const [i,arm] of rig.arms.entries()){
      const {s}=arm,goal=stations[i].pose(t,arm.grip);
      if(seconds<1.9)continue;
      if(t<0){
        goal.point.lerp(V(seat,bayCentre+bayLift,s*bay),1-approach);
        goal.orientation.slerp(arm.seated,1-approach);
      }
      const wrist=t<0?gripOrientation({s,...goal},fold):goal.orientation;
      arm.set(solve(s,goal.point,wrist,fold,true),goal.gap);
      arm.parked.visible=false;
      arm.unit.visible=t<0;
      arm.unit.quaternion.copy(wrist).invert().multiply(goal.orientation);
    }
  }
  function update(action:string|undefined,p:number){
    rack.visible=action==='双臂取矿';
    pair.visible=action==='四级兑矿';
    root.visible=rack.visible||pair.visible;
    if(rack.visible)pickup(p);
    if(pair.visible)exchange(p*10.8);
    return root.visible;
  }
  function dispose(){
    for(const station of stations)station.dispose();
    root.traverse(o=>{if(o instanceof T.Mesh&&(o.material===base||o.material===trim))o.geometry.dispose();});
    base.dispose();trim.dispose();
  }
  return {root,stations,update,dispose};
}
