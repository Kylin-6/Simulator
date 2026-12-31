import {useFrame} from '@react-three/fiber';
import {useEffect,useMemo,useRef} from 'react';
import * as THREE from 'three';
import {sightBlocked} from '../aiming';
import {terrainHeight} from '../terrain';
import type {Point} from '../mobile/routes';
import type {Court} from '../types';
import type {CommandShot} from './GuideCommandCamera';

export const followMs=1900;
export type Flight={start:number;path:number[][];heavy:boolean};
export type SeatTransfer={from:number;to:number;finish:()=>void};
export type GuideTarget={node:HTMLDivElement|null;position?:number[];court?:Court;path?:Point[];commandCamera?:CommandShot};

const {lerp,smoothstep}=THREE.MathUtils;

// Pull out over each chassis before crossing the field. Test the lower
// diagonal against the same rotated walls and terrain used for line of sight.
function shoulder(court:Court,eye:THREE.Vector3,yaw:number){
  const x=eye.x+court.width/2,y=eye.z+court.height/2;
  for(const distance of [1.65,1.2,.8,.45]){
    const u=x-distance*Math.cos(yaw),v=y-distance*Math.sin(yaw);
    if(u<.12||v<.12||u>court.width-.12||v>court.height-.12)continue;
    if(!sightBlocked(court,[x,y,eye.y],[u,v,eye.y+.85],-.06))return distance;
  }
  return 0;
}

// The director still poses the receiving lens every frame. Cache the last
// displayed driving or projectile camera pose, then land on the live
// lens, including roll, suspension, custom optics and the hangar gimbal.
export class SeatCamera {
  private start=new THREE.Vector3();
  private rotation=new THREE.Quaternion();
  private target=new THREE.Quaternion();
  private ray=new THREE.Vector3();
  private current?:SeatTransfer;
  private elapsed=0;
  private duration=0;
  private yaw=0;
  private turn=0;
  private rear=0;
  private front=0;
  private peak=0;
  private fov=0;
  private near=0;

  remember(lens:THREE.PerspectiveCamera){
    this.current=undefined;
    this.start.copy(lens.position);
    this.rotation.copy(lens.quaternion);
    this.fov=lens.fov;
    this.near=lens.near;
  }

  fly(cam:THREE.PerspectiveCamera,lens:THREE.PerspectiveCamera,move:SeatTransfer,court:Court,dt:number){
    if(move!==this.current){
      this.current=move;
      this.elapsed=0;
      const distance=this.start.distanceTo(lens.position);
      this.duration=2.15+Math.min(.85,distance*.045);
      this.ray.set(0,0,-1).applyQuaternion(this.rotation);
      this.yaw=Math.atan2(this.ray.z,this.ray.x);
      lens.getWorldDirection(this.ray);
      const end=Math.atan2(this.ray.z,this.ray.x),change=end-this.yaw;
      this.turn=Math.atan2(Math.sin(change),Math.cos(change));
      this.rear=shoulder(court,this.start,this.yaw);
      this.front=shoulder(court,lens.position,end);
      const top=court.obstacles.reduce((h,w)=>Math.max(h,(w.bottom??0)+w.height),0);
      const rotor=court.rune;
      this.peak=Math.max(4.1+distance*.11,top+1.25,rotor?rotor.z+(rotor.arm_radius_m??0)+1.5:0,
        this.start.y+3.4,lens.position.y+3.4);
    }
    const t=this.elapsed/this.duration;
    const u=Math.min(t,1-t),rise=smoothstep(u,0,.46),cross=smoothstep(t,.21,.79);
    const tilt=smoothstep(u,0,.21);
    const pull=smoothstep(u,.025,.25)*(1-smoothstep(u,.25,.48))*(t<.5?this.rear:this.front);
    const yaw=this.yaw+this.turn*smoothstep(t,.22,.78);
    const fov=lerp(lerp(this.fov,lens.fov,cross),72,tilt);
    const near=lerp(lerp(this.near,lens.near,cross),.09,tilt);
    this.target.copy(lens.quaternion);
    cam.position.lerpVectors(this.start,lens.position,cross);
    cam.position.y=lerp(cam.position.y,this.peak,rise);
    cam.position.x-=pull*Math.cos(yaw);
    cam.position.z-=pull*Math.sin(yaw);
    cam.rotation.set(-1.15-.16*smoothstep(u,.24,.48),-Math.PI/2-yaw,0,'YXZ');
    cam.quaternion.slerp(t<.5?this.rotation:this.target,1-tilt);
    cam.up.set(0,1,0).applyQuaternion(cam.quaternion);
    cam.fov=fov;cam.near=near;cam.updateProjectionMatrix();
    if(t>=1)move.finish();
    else this.elapsed=Math.min(this.duration,this.elapsed+Math.min(dt,.08));
  }
}

// Use a single dynamic mesh so the phone draws all dashes and chevrons in
// one call. Anchor the spacing to the turn ahead, not the moving chassis.
function routePaint(){
  const geometry=new THREE.BufferGeometry();
  const vertices=new THREE.BufferAttribute(new Float32Array(4096*3),3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',vertices);
  geometry.setDrawRange(0,0);
  let last:Point[]|undefined;
  function update(court:Court,path:Point[]){
    if(last===path)return;
    last=path;
    let count=0;
    function vertex(x:number,y:number){
      vertices.setXYZ(count++,x-court.width/2,terrainHeight(court,x,y)+.012,y-court.height/2);
    }
    // Sample both edges along each stroke. A ramp may rise transversely
    // and a tread can interrupt the stroke before its end.
    function stroke(x:number,y:number,dx:number,dy:number,width:number){
      const length=Math.hypot(dx,dy),n=Math.ceil(length/.085);
      const sx=dx/n,sy=dy/n,rx=-dy*width/length,ry=dx*width/length;
      for(let j=0;j<n&&count+6<=vertices.count;j++){
        const u=x+sx,v=y+sy;
        vertex(x-rx,y-ry);vertex(x+rx,y+ry);vertex(u+rx,v+ry);
        vertex(x-rx,y-ry);vertex(u+rx,v+ry);vertex(u-rx,v-ry);
        x=u;y=v;
      }
    }
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i],dx=x-path[i-1][0],dy=y-path[i-1][1];
      const length=Math.hypot(dx,dy);
      if(length<.08)continue;
      const ux=dx/length,uy=dy/length;
      for(let k=0;k*.37<length-.06;k++){
        const back=k*.37,available=length-back;
        const px=x-ux*back,py=y-uy*back;
        if(k%4===0){
          const arm=Math.min(available,.23);
          for(const side of [-1,1]){
            stroke(px,py,(-ux-uy*side)*arm,(-uy+ux*side)*arm,.05);
          }
        }else{
          const dash=Math.min(.21,available);
          stroke(px,py,-ux*dash,-uy*dash,.038);
        }
      }
    }
    geometry.setDrawRange(0,count);
    vertices.clearUpdateRanges();
    vertices.addUpdateRange(0,count*3);
    vertices.needsUpdate=true;
  }
  return {geometry,update};
}

export function AimMarker({target}:{target:GuideTarget}){
  const marker=useRef<THREE.Mesh>(null);
  const paint=useMemo(routePaint,[]);
  const point=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera})=>{
    const {node,position,path,court}=target;
    if(marker.current){
      marker.current.visible=!!path&&!!court;
      if(path&&court)paint.update(court,path);
    }
    if(!node)return;
    if(!position){node.hidden=true;return;}
    camera.updateMatrixWorld();
    point.fromArray(position).project(camera);
    node.hidden=Math.abs(point.x)>1||Math.abs(point.y)>1||Math.abs(point.z)>1;
    node.style.left=(50+50*point.x)+'%';
    node.style.top=(50-50*point.y)+'%';
  },.4);
  return <mesh name="guide-route" ref={marker} visible={false} geometry={paint.geometry} frustumCulled={false}>
    <meshBasicMaterial color="#bcff54" toneMapped={false} side={THREE.DoubleSide}
      polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
  </mesh>;
}

// The simulation is held on impact. Sample the projectile's actual muzzle,
// integration frames and final contact in world space for a short chase shot.
export function GuideFlight({flight}:{flight:Flight}){
  const ball=useRef<THREE.Mesh>(null);
  const pulse=useRef<THREE.Mesh>(null);
  const curve=useMemo(()=>new THREE.CatmullRomCurve3(flight.path.map(p=>new THREE.Vector3(...p))),[flight]);
  const direction=useMemo(()=>new THREE.Vector3(),[]);
  const look=useMemo(()=>new THREE.Vector3(),[]);
  const trail=useMemo(()=>{
    const geometry=new THREE.BufferGeometry().setFromPoints(curve.getSpacedPoints(96));
    return new THREE.Line(geometry,new THREE.LineBasicMaterial({color:'#ffdb82',transparent:true,opacity:.8,depthWrite:false,toneMapped:false}));
  },[curve]);
  useEffect(()=>()=>{trail.geometry.dispose();trail.material.dispose();},[trail]);
  useFrame(({camera})=>{
    if(!ball.current)return;
    const elapsed=Math.max(0,performance.now()-flight.start);
    const t=Math.min(1,elapsed/(followMs-500));
    const center=curve.getPointAt(t,ball.current.position);
    curve.getTangentAt(t,direction);
    camera.position.copy(center).addScaledVector(direction,-.48);
    camera.position.y+=.105;
    camera.position.x-=direction.z*.13;
    camera.position.z+=direction.x*.13;
    look.copy(center).addScaledVector(direction,.085);
    camera.lookAt(look);
    ball.current.visible=t<1;
    const tip=Math.floor(t*96),tail=Math.max(0,tip-18);
    trail.geometry.setDrawRange(tail,tip-tail+1);
    trail.visible=t<1;
    if(pulse.current){
      const age=Math.max(0,(elapsed-followMs+500)/500);
      pulse.current.visible=t===1;
      pulse.current.quaternion.copy(camera.quaternion);
      pulse.current.scale.setScalar(.3+age*1.25);
      (pulse.current.material as THREE.MeshBasicMaterial).opacity=1-age;
    }
  },.5);
  return <group>
    <primitive object={trail}/>
    <mesh ref={pulse} position={curve.getPointAt(1)} visible={false} renderOrder={12}>
      <ringGeometry args={[.041,.047,40]}/>
      <meshBasicMaterial color="#c2ff61" transparent toneMapped={false} depthWrite={false} depthTest={false}/>
    </mesh>
    <mesh ref={ball}><sphereGeometry args={[flight.heavy?.02125:.0084,24,16]}/>
      <meshStandardMaterial color="#ffcd63" emissive="#ff6b19" emissiveIntensity={1.5}/></mesh>
    <mesh position={curve.getPointAt(1)}><sphereGeometry args={[.013,12,8]}/>
      <meshBasicMaterial color="#beff53" toneMapped={false}/></mesh>
  </group>;
}
