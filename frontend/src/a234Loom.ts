import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Display routing in joint-local mm. One material and one draw per rigid group.
// Raised ribs use the same continuous surface as the jacket, including on bends.
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const jacket=0x17181d,groove=0x08090c,boot=0x25262c,band=0x60616a;
const up=v(0,1,0);
function harness(parent:T.Object3D,name:string){
  const pieces:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,colour:number){
    g.deleteAttribute('uv');
    const n=g.getAttribute('position').count,c=new T.Color(colour);
    const rgb=new T.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)rgb.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',rgb);
    pieces.push(g);
    return rgb;
  }
  function sleeve(points:T.Vector3[],r:number,clips:number[]=[],ribs?:number){
    const curve=new T.CatmullRomCurve3(points);
    const length=curve.getLength(),sides=8,steps=2*(ribs??Math.ceil(length/3.4));
    const tube=new T.TubeGeometry(curve,steps,r,sides,false);
    const rgb=add(tube,jacket),shadow=new T.Color(groove);
    const pos=tube.getAttribute('position');
    const q=new T.Vector3();
    for(let i=1;i<steps;i+=2){
      const center=curve.getPointAt(i/steps);
      for(let j=i*(sides+1);j<(i+1)*(sides+1);j++){
        q.fromBufferAttribute(pos,j).lerp(center,.13);
        pos.setXYZ(j,q.x,q.y,q.z);
        rgb.setXYZ(j,shadow.r,shadow.g,shadow.b);
      }
    }
    function ferrule(t:number,rad:number,length:number,colour:number){
      const g=new T.CylinderGeometry(rad,rad,length,12);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,curve.getTangentAt(t)));
      const p=curve.getPointAt(t);
      add(g.translate(p.x,p.y,p.z),colour);
    }
    for(const t of [0,1]){
      ferrule(t,r+1.35,7,boot);
      ferrule(t+(t===0?1:-1)*2/length,r+1.55,1.35,band);
    }
    for(const t of clips){
      ferrule(t,r+.55,4.6,boot);
      ferrule(t,r+.85,2.4,band);
    }
  }
  function geometry(){
    return mergeGeometries(pieces).scale(.001,.001,.001);
  }
  function finish(){
    const mesh=new T.Mesh(geometry(),new T.MeshStandardMaterial({vertexColors:true,roughness:.66,metalness:.12}));
    mesh.name=name;
    parent.add(mesh);
    return mesh;
  }
  return {add,sleeve,geometry,finish};
}

const trimLimit=Math.PI/18;
export function routeA234(major:T.Object3D,minor:T.Object3D,arm:T.Object3D,head:T.Object3D){
  const deck=harness(major,'A234DeckLoom');
  // Replace the two dangling tails at the original MID360 plug faces.
  for(const name of ['MID360_0','MID360_1']){
    const sensor=major.getObjectByName(name)!;
    const plug=(x:number)=>v(x,-15.2,0).applyQuaternion(sensor.quaternion)
      .addScaledVector(sensor.position,1000);
    const tail=name==='MID360_0'
      ?[v(136,78,-98),v(134,55,-81),v(122,37,-75),v(108,35,-75)]
      :[v(-21,78,150),v(-32,78,133),v(-34,95,124),v(-44.8,101,124)];
    deck.sleeve([plug(-47.4),plug(-56),...tail],3.2,[.48]);
  }
  // Power and signal runs stay below the belt and outside both riser plates.
  deck.sleeve([v(68,24,76),v(55,21,78),v(28,17,69),v(0,18,69),
    v(-22,33,78),v(-30,61,83),v(-44.8,67,83)],4.1,[.32,.74]);
  deck.sleeve([v(54.5,31,-70),v(40,30,-73),v(12,18,-69),v(-9,25,-71),
    v(-16,50,-83),v(-29,65,-97),v(-44.8,70,-97)],3.7,[.33,.72]);
  deck.finish();

  // The upper arm plugs into a coaxial gland. Only the short length between
  // the rear bay and that gland flexes with trim. Morph targets are shared
  // geometry; each robot has its own absolute, seekable influences.
  function loop(yaw:number){
    const wire=harness(major,'A234TrimLoom');
    const seat=(z:number)=>v(z*Math.sin(yaw),arm.position.y*1000,z*Math.cos(yaw))
      .addScaledVector(minor.position,1000);
    wire.sleeve([v(-44.8,106,70),v(-31,106,70),v(-12,95,78),
      v(10+Math.sin(yaw)*22,87,77),seat(66),seat(54)],4.2,[.26],34);
    return wire;
  }
  const flex=loop(0).finish();
  const poses=[loop(-trimLimit).geometry(),loop(trimLimit).geometry()];
  flex.geometry.morphAttributes.position=poses.map(g=>g.getAttribute('position'));
  flex.geometry.morphAttributes.normal=poses.map(g=>g.getAttribute('normal'));
  flex.updateMorphTargets();

  const motors=harness(arm,'A234ArmLoom');
  motors.add(new T.CylinderGeometry(8,8,12,16).rotateX(Math.PI/2).translate(0,0,48),boot);
  motors.sleeve([v(-8,0,48),v(-17,0,49),v(-29,9,61),v(-36,31,64),
    v(-35,47,64),v(-27,55.9,64)],4.2,[.48]);
  const rise=head.position.y*1000;
  motors.sleeve([v(-36,31,64),v(-39,51,67),v(-36,78,69),v(-36,rise-10,69),
    v(-27,rise,69)],3.25,[.53]);
  motors.finish();

  const top=harness(head,'A234HeadLoom');
  top.sleeve([v(132,9,-77),v(132,10,-91),v(107,20,-95),v(87,33,-87),
    v(63,34,-74),v(43,34,-62),v(32,30,-49)],2.8,[.29,.73]);
  top.sleeve([v(117,14,63),v(106,15,68),v(91,20,67),v(76,31,62),
    v(56,34,48),v(37,34,35),v(27,30,23)],2.8,[.36,.78]);
  top.finish();
}

export function bindTrimLoom(root:T.Object3D){
  const weights=(root.getObjectByName('A234TrimLoom') as T.Mesh|undefined)?.morphTargetInfluences;
  if(!weights)return;
  return (yaw:number)=>{
    const t=T.MathUtils.clamp(yaw/trimLimit,-1,1);
    weights[0]=Math.max(0,-t);
    weights[1]=Math.max(0,t);
  };
}
