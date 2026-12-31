import * as THREE from 'three';
import type {CommandView,HangarGimbal} from '../commandView';
import type {Frame,Robot} from '../types';
export type CommandShot={kind:'drone'|'strike'|'dart';index:number;yaw:number;released?:boolean};

const {clamp,lerp,smoothstep}=THREE.MathUtils;
function pose(to:THREE.PerspectiveCamera,from:THREE.PerspectiveCamera){
  to.position.copy(from.position);
  to.quaternion.copy(from.quaternion);
  to.fov=from.fov;to.near=from.near;
}

// Read the rendered poses after DroneModel and DartFlights interpolate the
// current physics tick. This keeps the body and its camera on the same clock.
export class GuideCommandCamera {
  active=false;
  private kind?:CommandShot['kind']|'launch';
  private index?:number;
  private elapsed=0;
  private duration=0;
  private lift=0;
  private start=new THREE.PerspectiveCamera();
  private last=new THREE.PerspectiveCamera();
  private lens=new THREE.PerspectiveCamera(78,1,.01,160);
  private focus=new THREE.Vector3();
  private nose=new THREE.Vector3();
  private axis=new THREE.Vector3();
  private offset=new THREE.Vector3();
  private body?:THREE.Object3D;
  private rack?:THREE.Object3D;
  private dart?:THREE.Object3D;
  private fired?:number;
  private strikes=0;
  private bearing=0;

  update(cam:THREE.PerspectiveCamera,scene:THREE.Scene,frame:Frame,hangar:Robot,station:CommandView,
    gimbal:HangarGimbal|undefined,shot:CommandShot|undefined,dt:number){
    if(!shot&&!this.active)return;
    const kind=shot?.kind==='drone'&&hangar.drones?.some(d=>d.index===shot.index&&d.flight_phase==='launch')
      ?'launch':shot?.kind;
    const changed=this.kind!==kind||this.index!==shot?.index;
    if(changed){
      const previous=this.active?this.last:station.outgoingLens(gimbal);
      pose(this.start,previous);
      this.kind=kind;
      this.index=shot?.index;
      this.elapsed=0;
      this.fired=undefined;
      this.dart=undefined;
    }
    let lens:THREE.PerspectiveCamera|undefined;
    if(shot)lens=shot.kind==='dart'?this.followDart(scene,frame,shot):this.followDrone(scene,frame,hangar,shot,changed,dt);
    lens??=station.hangarLens(frame,hangar,gimbal);
    if(changed){
      const distance=this.start.position.distanceTo(lens.position);
      this.duration=shot?.kind==='strike'?.44:clamp(.36+distance*.064,.42,1.35);
      this.lift=shot?.kind==='strike'?0:Math.min(4.4,distance*.28);
    }
    const t=smoothstep(this.elapsed,0,this.duration);
    const arc=16*t*t*(1-t)*(1-t);
    cam.position.lerpVectors(this.start.position,lens.position,t);
    cam.position.y+=this.lift*arc;
    cam.quaternion.slerpQuaternions(this.start.quaternion,lens.quaternion,t);
    cam.rotateX(-Math.min(.68,this.lift*.25)*arc);
    cam.up.set(0,1,0).applyQuaternion(cam.quaternion);
    cam.fov=lerp(this.start.fov,lens.fov,t);
    cam.near=lerp(this.start.near,lens.near,t);
    cam.updateProjectionMatrix();
    this.elapsed+=Math.min(dt,.08);
    this.active=!!shot||t<1;
    pose(this.last,cam);
    // DroneModel restores visibility with its pose on each frame. Mask
    // only this lens's own airframe once the camera is inside its guard.
    if(this.body&&cam.position.distanceToSquared(this.body.position)<.055)this.body.visible=false;
  }

  private followDrone(scene:THREE.Scene,f:Frame,r:Robot,shot:CommandShot,changed:boolean,dt:number){
    const drone=r.drones?.find(d=>d.index===shot.index);
    if(!drone)return;
    if(this.body?.name!==drone.id||!this.body.parent)this.body=scene.getObjectByName(drone.id);
    const body=this.body;
    if(!body)return;
    const eye=this.lens,post=f.outposts.blue;
    const dx=post.x-f.court.width/2-body.position.x,dz=post.y-f.court.height/2-body.position.z;
    const distance=Math.hypot(dx,dz),bearing=Math.atan2(dz,dx);
    const armor=post.armor_plates?.[0]?.center[2];
    const bay=f.court.hangars?.[r.team];
    if(this.kind==='launch'&&bay){
      // During the vertical rise the central support is directly between
      // the vehicle and outpost. Watch the deck until it clears the post.
      const azimuth=bay.yaw+.32;
      eye.position.set(bay.x-f.court.width/2+.78*Math.cos(azimuth),bay.z+1.15,
        bay.y-f.court.height/2+.78*Math.sin(azimuth));
      eye.lookAt(body.position);
      eye.fov=58;
      return eye;
    }
    if(shot.kind==='drone'){
      const pitch=armor===undefined?-.24:clamp(Math.atan2(armor-body.position.y,distance),-.62,.24);
      eye.position.copy(body.position);
      eye.rotation.set(pitch,-Math.PI/2-shot.yaw,0,'YXZ');
      eye.fov=78;
      return eye;
    }
    if(changed){this.bearing=bearing;this.strikes=drone.strikes;}
    // Hold the contact framing through the rebound. Do not whip the
    // camera around when the vehicle's velocity reverses on impact.
    if(drone.strikes>this.strikes)return eye;
    if(distance>.65){
      const delta=bearing-this.bearing;
      this.bearing+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-5*dt));
    }
    const x=Math.cos(this.bearing),z=Math.sin(this.bearing);
    eye.position.copy(body.position);
    eye.position.x-=x*.94+z*.42;
    eye.position.z+=x*.42-z*.94;
    eye.position.y+=.37;
    this.focus.copy(body.position);
    this.focus.x+=x*.26;this.focus.z+=z*.26;
    if(armor!==undefined)this.focus.y+=clamp(armor-body.position.y,-.6,.6)*.24;
    eye.lookAt(this.focus);
    eye.fov=58;
    return eye;
  }

  private followDart(scene:THREE.Scene,f:Frame,shot:CommandShot){
    const eye=this.lens,round=f.darts?.red.flights[shot.index];
    if(!this.rack?.parent)this.rack=scene.getObjectByName('DartStation_red');
    if(!this.rack)return;
    if(!round){
      if(this.fired!==undefined){
        const hit=f.events.find(e=>e.team==='red'&&e.fired===this.fired&&(e.type==='dart_hit'||e.type==='dart_miss'));
        if(hit&&hit.x!==undefined&&hit.y!==undefined&&hit.z!==undefined){
          this.focus.set(hit.x-f.court.width/2,hit.z,hit.y-f.court.height/2);
          eye.lookAt(this.focus);
        }
        return eye;
      }
      // CommandView's external gate lens clears the side wall.
      this.rack.localToWorld(eye.position.set(3.12,1.17,.34));
      eye.lookAt(this.rack.localToWorld(this.focus.set(.3,.85,0)));
      eye.fov=50;
      return eye;
    }
    // updateDartFlights assigns every red round first, in flights order.
    // The group's origin is the nose and its rotated +Y is the shaft axis.
    if(!this.dart?.parent)this.dart=scene.getObjectByName('DartFlight'+shot.index);
    if(!this.dart?.visible)return eye;
    this.fired=round.fired;
    this.nose.copy(this.dart.position);
    this.axis.set(0,1,0).applyQuaternion(this.dart.quaternion);
    const origin=round.origin;
    const distance=origin?this.nose.distanceTo(this.focus.set(origin[0]-f.court.width/2,origin[2],origin[1]-f.court.height/2)):Infinity;
    // Slide from the side of the launcher into the slipstream after
    // clearing the gate. Keep the trailing eye above the descending shaft.
    const u=smoothstep(distance,0,8.3);
    this.offset.copy(this.axis).multiplyScalar(-.98);
    this.offset.z+=.42;
    this.offset.y+=.28;
    this.rack.localToWorld(eye.position.set(3.12,1.17,.34));
    eye.position.sub(this.focus).lerp(this.offset,u).add(this.nose);
    eye.position.z+=Math.sin(Math.PI*u)*1.24;
    this.focus.copy(this.nose).addScaledVector(this.axis,-.065);
    const enter=smoothstep(distance,0,1.4);
    this.focus.lerp(this.rack.localToWorld(this.offset.set(.3,.85,0)),1-enter);
    eye.lookAt(this.focus);
    eye.fov=lerp(50,49,u);
    return eye;
  }
}
