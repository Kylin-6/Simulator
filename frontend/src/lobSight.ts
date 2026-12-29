import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Tangent of the clear half-angle. Both seats are bored to
// this cone so the front retaining ring never cuts into the rear glass.
export const sightSlope=85/235;
const X=new T.Vector3(1,0,0),sides=[-1,1],halfTurn=Math.PI/2;
const graphite=0x252b36,alloy=0x909aa6,gold=0xd39945,blue=0x535786;
const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.62,roughness:.39,side:T.DoubleSide});
const coating=new T.MeshBasicMaterial({color:0x74cce0,transparent:true,opacity:.055,depthWrite:false,side:T.DoubleSide});
coating.forceSinglePass=true;

function joint(parent:T.Object3D,name:string,x=0,y=0,z=0){
  const g=new T.Group();
  g.name=name;g.position.set(x,y,z);parent.add(g);
  return g;
}

// One opaque draw per rigid member. All dimensions below are in mm.
function casting(parent:T.Object3D){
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
  function servo(x:number,y:number,z:number){
    box(graphite,x-4,y,z,16,10,6);
    box(blue,x-4,y,z+3,16,10,.6);
    box(alloy,x-8,y,z+3.4,5,6,.3);
    pin(gold,x,y,z+4,2.7,2);
  }
  function lens(name:string,x:number){
    const r=x*sightSlope;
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
  return {box,rail,pin,servo,lens,finish};
}

function tandem(base:T.Group){
  // The two fixed pivots are staggered by (12,-9). Both arms turn by
  // the same angle and the carrier cancels their rotation at the rear pin.
  const fixed=casting(base),rear=joint(base,'SightServo',-10,12),front=joint(base,'SightFollower',2,3);
  const deck=joint(rear,'SightCarrier',46,-2),cell=joint(deck,'SightCell',-36,-10);
  const carrier=casting(cell);
  for(const s of sides){
    fixed.rail(graphite,-10,12,2,3,26*s,5,2);
    fixed.rail(graphite,0,0,2,3,26*s,5,2);
    fixed.pin(alloy,0,0,24.5*s,3,3);
    carrier.rail(blue,36,10,48,1,28*s,5,2);
    carrier.box(alloy,36,10,20*s,3,3,17);
    carrier.box(alloy,48,1,24*s,3,4,10);
  }
  fixed.servo(-10,12,27.5);fixed.finish();
  for(const arm of [rear,front]){
    const link=casting(arm);
    for(const s of sides){
      link.rail(blue,0,0,46,-2,32*s,4,1.8);
      link.pin(alloy,0,0,29.5*s,2.1,8);
      link.pin(alloy,46,-2,30*s,2.1,7);
      link.pin(graphite,46,-2,33.6*s,1,.4);
    }
    link.finish();
  }
  carrier.lens('SightRearGlass',36);carrier.lens('SightFrontGlass',48);carrier.finish();
  return (t:number)=>{
    rear.rotation.z=front.rotation.z=halfTurn*(1-t);
    deck.rotation.z=-rear.rotation.z;
  };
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
  const base=joint(eye,'LobSight');
  base.scale.setScalar(.001);
  const move=single?tandem(base):flipDown(base);
  const dir=new T.Vector3(),inverse=new T.Quaternion();
  move(0);
  // Aim the sight cradle about the nodal point. The camera and glass
  // share the pilot ray even as the launcher follows a different pitch.
  return (progress:number,scope?:{yaw:number;pitch:number})=>{
    const t=T.MathUtils.smoothstep(progress,0,1);
    move(t);
    base.quaternion.identity();
    if(scope&&t>0){
      const c=Math.cos(scope.pitch);
      dir.set(c*Math.cos(scope.yaw),Math.sin(scope.pitch),c*Math.sin(scope.yaw));
      dir.applyQuaternion(eye.getWorldQuaternion(inverse).invert());
      base.quaternion.setFromUnitVectors(X,dir);
    }
  };
}
