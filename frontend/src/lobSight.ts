import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Tangent of the unobstructed half-angle of the sight.
export const sightSlope=85/235;
const X=new T.Vector3(1,0,0),sides=[-1,1],halfTurn=Math.PI/2;
const graphite=0x252b36,alloy=0x909aa6,gold=0xd39945,blue=0x535786;
const metal=new T.MeshStandardMaterial({name:'SightCasting',vertexColors:true,metalness:.62,roughness:.39,side:T.DoubleSide});
const coating=new T.MeshBasicMaterial({color:0x74cce0,transparent:true,opacity:.055,depthWrite:false,side:T.DoubleSide});
coating.forceSinglePass=true;

function joint(parent:T.Object3D,name:string,x=0,y=0,z=0){
  const g=new T.Group();
  g.name=name;g.position.set(x,y,z);parent.add(g);
  return g;
}

// One opaque draw per rigid member. All dimensions below are in mm.
export function casting(parent:T.Object3D){
  const parts:T.BufferGeometry[]=[];
  function put(g:T.BufferGeometry,color:number,x:number,y:number,z:number){
    const shape=g.index?g.toNonIndexed():g;
    shape.deleteAttribute('uv');
    const tint=new T.Color(color),n=shape.attributes.position.count;
    const rgb=new T.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)rgb.setXYZ(i,tint.r,tint.g,tint.b);
    shape.setAttribute('color',rgb);parts.push(shape.translate(x,y,z));
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,a=0){
    put(new T.BoxGeometry(w,h,d).rotateZ(a),color,x,y,z);
  }
  function rail(color:number,x:number,y:number,u:number,v:number,z:number,width:number,depth:number){
    box(color,(x+u)/2,(y+v)/2,z,Math.hypot(u-x,v-y),width,depth,Math.atan2(v-y,u-x));
  }
  function pin(color:number,x:number,y:number,z:number,r:number,length:number){
    put(new T.CylinderGeometry(r,r,length,16).rotateX(halfTurn),color,x,y,z);
  }
  function barrel(color:number,x:number,r:number,length:number){
    put(new T.CylinderGeometry(r,r,length,32).rotateZ(-halfTurn),color,x,0,0);
  }
  function servo(x:number,y:number,z:number){
    box(graphite,x-4,y,z,16,10,6);
    box(blue,x-4,y,z+3,16,10,.6);
    box(alloy,x-8,y,z+3.4,5,6,.3);
    pin(gold,x,y,z+4,2.7,2);
  }
  function lens(name:string,x:number,clearance=0){
    const r=x*sightSlope+clearance;
    const section=[[-1.6,-1.6*sightSlope],[1.6,1.6*sightSlope],[1.6,2.4],
      [.8,3],[-1,3],[-1.6,2.4],[-1.6,-1.6*sightSlope]];
    const rim=new T.LatheGeometry(section.map(([u,v])=>new T.Vector2(r+v,u)),64);
    put(rim.rotateZ(-halfTurn),graphite,x,0,0);
    put(new T.TorusGeometry(r+2.1,.28,5,64).rotateY(halfTurn),gold,x-1.62,0,0);
    const disc=new T.Mesh(new T.CircleGeometry(r,64).rotateY(halfTurn),coating);
    disc.name=name;disc.position.x=x;parent.add(disc);
  }
  function finish(){
    const mesh=new T.Mesh(mergeGeometries(parts),metal);
    mesh.name=parent.name+'Frame';parent.add(mesh);
  }
  return {put,box,rail,pin,barrel,servo,lens,finish};
}

// The connector's X axis is the quick-change bore. The original short
// exchange linkage rides the outer sleeve while the lock dogs stay put.
export function bindCameraRoll(connector:T.Object3D,servo:T.Object3D,follower:T.Object3D){
  let ring=connector.getObjectByName('CameraRoll');
  if(!ring){
    const shell=connector.children.filter((o):o is T.Mesh=>o instanceof T.Mesh&&o.material.name!=='HCStatus');
    ring=joint(connector,'CameraRoll');
    ring.add(servo,follower);
    // quickCamera and the three guide cheeks share two GLB batches. Split
    // the mount from the stationary dogs without mutating shared buffers.
    for(const part of shell){
      const source=part.geometry,pos=source.attributes.position,index=source.index;
      const fixed:number[]=[],moving:number[]=[];
      const count=index?.count??pos.count;
      for(let i=0;i<count;i+=3){
        const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
        // scripts/heavy_body.mjs: the outboard cheeks start at Y=40,
        // their rear feet at X=-27.5, Y=32. The status collar is concentric.
        const high=Math.min(pos.getY(a),pos.getY(b),pos.getY(c));
        const side=Math.min(Math.abs(pos.getZ(a)),Math.abs(pos.getZ(b)),Math.abs(pos.getZ(c)));
        const back=Math.max(pos.getX(a),pos.getX(b),pos.getX(c));
        const bracket=high>.0395&&side>.033||high>.031&&back<-.027;
        (bracket?moving:fixed).push(a,b,c);
      }
      if(!moving.length)continue;
      if(!fixed.length){ring.add(part);continue;}
      const mount=part.clone(false);
      mount.geometry=source.clone().setIndex(moving);
      part.geometry=source.clone().setIndex(fixed);
      mount.name=part.name+'CameraMount';
      ring.add(mount);
    }
  }
  return (t:number)=>{ring.rotation.x=Math.PI*t;};
}

// The ring flips about the camera trunnions. No second parallelogram.
function singleCell(base:T.Group){
  const cell=joint(base,'SightCell'),rim=casting(cell);
  for(const s of sides){
    rim.pin(alloy,0,0,24*s,4,7);
    rim.rail(blue,0,0,48,0,24*s,4,3);
    rim.box(alloy,48,0,22*s,3,4,7);
  }
  rim.lens('SightFrontGlass',48,1);
  rim.finish();
  return (t:number)=>{cell.rotation.z=halfTurn*(1-t);};
}

function flipDown(base:T.Group){
  // The upper hinge and its servo stay on the mast. Opening swings the
  // single cell down from above the lens hood, around the transverse axle.
  const fixed=casting(base),arm=joint(base,'SightServo',22,34),cell=joint(arm,'SightCell',-22,-34);
  const blade=casting(cell);
  for(const s of sides){
    fixed.pin(alloy,0,0,24*s,3,4);
    fixed.rail(graphite,0,0,0,34,25*s,4,2);
    fixed.rail(graphite,0,34,22,34,25*s,4,2);
    blade.rail(blue,22,34,40,0,22*s,4,2);
    blade.box(alloy,40,0,19*s,3,4,7);
  }
  fixed.servo(22,34,29);fixed.finish();
  blade.pin(gold,22,34,0,1.8,66);
  blade.lens('SightFrontGlass',40);blade.finish();
  return (t:number)=>{arm.rotation.z=halfTurn*(1-t);};
}

export function bindLobSight(asset:T.Object3D,single:boolean){
  const eye=asset.getObjectByName('OpticalCenter');
  if(!eye)throw Error('吊射瞄具缺少 VT03 光心');
  // Pivot the entire VT03 around its entrance pupil. Rotating only the
  // optic leaves the camera hood across the lower edge of a depressed view.
  const camera=eye.parent!;
  let pivot=single?camera.parent:undefined;
  if(single&&pivot?.name!=='SightPivot'){
    camera.updateMatrix();
    const center=eye.position.clone().applyMatrix4(camera.matrix);
    // Tie the pupil bearings to the existing front follower pins. The
    // cheeks sit outside the VT03 shell and inside the rocker plates.
    const ears=joint(camera.parent!,'SightEars');
    ears.scale.setScalar(.001);
    const mount=casting(ears),x=center.x*1000,y=center.y*1000;
    for(const side of sides){
      mount.rail(graphite,24,24,x,y,35*side,9,3);
      mount.pin(alloy,x,y,29*side,4,15);
      mount.pin(gold,x,y,37*side,2.5,1);
    }
    mount.finish();
    pivot=joint(camera.parent!,'SightPivot',center.x,center.y,center.z);
    camera.position.sub(pivot.position);
    pivot.add(camera);
  }
  eye.getObjectByName('LobSight')?.removeFromParent();
  const base=joint(eye,'LobSight');
  base.scale.setScalar(.001);
  const move=single?singleCell(base):flipDown(base);
  const dir=new T.Vector3(),inverse=new T.Quaternion(),level=new T.Quaternion();
  const inverted=new T.Quaternion().setFromAxisAngle(X,Math.PI);
  const up=new T.Vector3(0,1,0),rest=camera.quaternion.clone().invert();
  move(0);
  // The VT03 stays level in lob mode. Only the glass follows the selected
  // impact point below the horizon. Both rotate around the same pupil.
  return (progress:number,scope?:{yaw:number;pitch:number})=>{
    const t=T.MathUtils.smoothstep(progress,0,1);
    move(single?T.MathUtils.smoothstep(progress,.75,1):t);
    if(pivot){
      pivot.quaternion.identity();
      if(progress>.75){
        dir.copy(X).applyQuaternion(eye.getWorldQuaternion(inverse));
        const yaw=scope?.yaw??Math.atan2(dir.z,dir.x);
        level.setFromAxisAngle(up,-yaw).multiply(inverted);
        pivot.parent!.getWorldQuaternion(inverse).invert();
        pivot.quaternion.slerp(inverse.multiply(level).multiply(rest),T.MathUtils.smoothstep(progress,.75,1));
      }
    }
    base.quaternion.identity();
    if(scope&&t>0&&(!single||progress>.75)){
      const c=Math.cos(scope.pitch);
      dir.set(c*Math.cos(scope.yaw),Math.sin(scope.pitch),c*Math.sin(scope.yaw));
      dir.applyQuaternion(eye.getWorldQuaternion(inverse).invert());
      base.quaternion.setFromUnitVectors(X,dir);
      if(single)base.quaternion.slerp(rest,1-T.MathUtils.smoothstep(progress,.75,1));
    }
  };
}
