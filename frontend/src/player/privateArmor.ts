import {Matrix4,Vector3,Mesh,Raycaster,Quaternion,Euler} from 'three';
import {mountLayout,type MountLayout} from './privateOptics';
import type {Formation} from './transport';
import {activeRigs,roomRigs,seatKey,buildRig,type Plate,type Rig} from './privateRig';

export function privateHardware(formation:Formation){
  const private_mounts:Record<string,MountLayout>={};
  const private_armor:Record<string,number[][]>={};
  for(const team of ['red','blue'] as const){
    const lineup=team===formation.team?formation.lineup:formation.opponent_lineup;
    for(const [slot,model] of Object.entries(lineup)){
      if(formation.modes[team][slot]==='off')continue;
      const rig=formation.test_drive?roomRigs.get(formation)?.get(seatKey(team,Number(slot))):activeRigs.get([formation.map??'rmuc2027',team,slot,model].join('/'));
      if(rig){
        const id=seatKey(team,Number(slot));
        private_armor[id]=armorLayout(rig);
        const layout=mountLayout(rig);
        if(layout)private_mounts[id]=layout;
      }
    }
  }
  return {private_armor,private_mounts};
}

export const faces=['前','右','后','左'];
const vec=(x:number,y:number,z:number)=>new Vector3(x,y,z);
const degrees=180/Math.PI;
const toPhysics=(v:Vector3)=>[v.x,v.z,v.y];
export function placement(r:Rig,p:Plate){
  const c=new Vector3(...p.xyz),n=new Vector3(...p.normal),u=new Vector3(...p.up);
  let fixed=true;
  for(let i=p.link;i>=0;){
    const j=r.links[i].joint,q=new Quaternion().setFromEuler(new Euler(...j.rpy,'ZYX'));
    fixed&&=j.kind==='fixed';
    c.applyQuaternion(q).add(new Vector3(...j.xyz));n.applyQuaternion(q);u.applyQuaternion(q);i=j.parent;
  }
  const rotate=(v:Vector3)=>vec(v.x,v.z,-v.y);
  const center=rotate(c).multiplyScalar(r.scale).add(vec(0,r.lift,0)),normal=rotate(n),up=rotate(u);
  const right=normal.clone().cross(up).normalize();
  const roll=Math.atan2(right.y,up.y);
  return {center,normal,right,up,fixed,roll};
}
export function armorLayout(r:Rig){
  if(!r.armor||r.armor.some(p=>!p))throw Error('S124 请标出前、右、后、左四块装甲');
  const rows=r.armor.map((p,i)=>{
    const {center,normal,roll,fixed,right,up}=placement(r,p!);
    const side=faces[i]+'装甲';
    if(!fixed)throw Error('S126 '+side+'必须固定到底盘，不能经过活动关节');
    const yaw=i*Math.PI/2,c=Math.cos(yaw),s=Math.sin(yaw);
    const tilt=Math.acos(normal.y)*degrees;
    if(Math.abs(normal.y-Math.sin(Math.PI/12))>1e-6)throw Error('S124 '+side+'法向与向上方向夹角 '+tilt.toFixed(3)+'°，要求 75°');
    if(Math.abs(Math.atan2(normal.z*c-normal.x*s,normal.x*c+normal.z*s))*degrees>5+1e-8||Math.abs(roll)*degrees>=5-1e-9)
      throw Error('S124 '+side+'方向偏差须 ≤ 5°，边缘倾角须 < 5°');
    if(center.x*c+center.z*s<=0||Math.abs(center.x*s-center.z*c)>.050000001)throw Error('S125 '+side+'所在侧错误或横向偏移超过 50 mm');
    if(Math.hypot(center.x,center.z)>1)throw Error(side+'超出模拟器 1 m 安装范围');
    const h=center.y-.065*up.y,d=.0705*Math.abs(right.y);
    if(h-d<=0||h+d>.400000001)throw Error('S129 '+side+'下缘须离地且不高于 400 mm');
    return {row:[...toPhysics(center),...toPhysics(normal),roll],lo:h-d,hi:h+d};
  });
  if(Math.max(...rows.map(a=>a.hi))-Math.min(...rows.map(a=>a.lo))>.100000001)
    throw Error('S128 四块装甲的下缘高度差超过 100 mm');
  const axis=(a:number,b:number)=>vec(rows[a].row[0]-rows[b].row[0],0,rows[a].row[1]-rows[b].row[1]).normalize();
  if(Math.abs(axis(0,2).dot(axis(1,3)))>Math.sin(.01/degrees))throw Error('S125 前后与左右装甲中心连线须垂直');
  return rows.map(a=>a.row);
}

// Clip triangles against the five open sides of Fig. 3-25, in plate coordinates.
// A vertex test alone would miss a large panel spanning the entire forbidden zone.
type Point=[number,number,number];
const sideSlope=Math.tan(55/degrees),topSlope=Math.tan(30/degrees),bottomSlope=Math.tan(15/degrees);
const planes=[
  ([, ,z]:Point)=>z,
  ([x,,z]:Point)=>.0555+sideSlope*z-x,
  ([x,,z]:Point)=>.0555+sideSlope*z+x,
  ([,y,z]:Point)=>.048+topSlope*z-y,
  ([,y,z]:Point)=>.048+bottomSlope*z+y,
];
function blocked(poly:Point[]){
  for(const distance of planes){
    let a=poly[poly.length-1],da=distance(a);
    const next:Point[]=[];
    for(const b of poly){
      const db=distance(b);
      if((da>0)!==(db>0)){
        const t=da/(da-db);
        next.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])]);
      }
      if(db>0)next.push(b);
      a=b;da=db;
    }
    if(!next.length)return false;
    poly=next;
  }
  return true;
}
export function inspectArmor(r:Rig){
  const layout=armorLayout(r);
  const model=buildRig(r);
  try{
    model.root.updateMatrixWorld(true);
    const meshes:Mesh[]=[];
    model.root.traverse(o=>{if(o instanceof Mesh)meshes.push(o);});
    for(const [i,p] of r.armor!.entries()){
      const {center,normal,right,up}=placement(r,p!);
      const frame=new Matrix4().makeBasis(right,up,normal).setPosition(center).invert();
      const side=faces[i]+'装甲';
      const axis=vec(normal.x,0,normal.z).normalize();
      let guard=-Infinity;
      const outward=center.dot(axis)+.065*Math.abs(up.dot(axis))+.0705*Math.abs(right.dot(axis));
      // Confirm the tagged detector is actually backed by a fixed surface.
      const fixed=meshes.filter(m=>{
        for(let k=m.userData.rigLink;k>=0;k=r.links[k].joint.parent)if(r.links[k].joint.kind!=='fixed')return false;
        return true;
      });
      for(const x of [-.05,0,.05])for(const y of [-.042,0,.042]){
        const start=center.clone().addScaledVector(right,x).addScaledVector(up,y).addScaledVector(normal,.003);
        const ray=new Raycaster(start,normal.clone().negate(),0,.006);
        if(!ray.intersectObjects(fixed,false).length)throw Error(side+'受击区未贴合固定板面，检查中心、比例与方向');
      }
      for(const mesh of meshes){
        const g=mesh.geometry,a=g.getAttribute('position'),index=g.index;
        const m=frame.clone().multiply(mesh.matrixWorld);
        const point=new Vector3(),coords:Point[]=[];
        let front=false;
        for(let j=0;j<a.count;j++){
          point.fromBufferAttribute(a,j).applyMatrix4(mesh.matrixWorld);
          const extent=point.dot(axis);
          point.fromBufferAttribute(a,j).applyMatrix4(m);
          if(Math.abs(point.x)>.071||Math.abs(point.y)>.070||point.z<-.039||point.z>.003)
            guard=Math.max(guard,extent);
          coords.push(point.toArray());front||=point.z>1e-6;
        }
        if(!front)continue;
        const at=(j:number)=>coords[index?index.getX(j):j];
        for(let j=0;j<(index?.count??a.count);j+=3){
          const a=at(j),b=at(j+1),c=at(j+2);
          if(Math.max(a[2],b[2],c[2])<=1e-6)continue;
          // The stock module's own lamps and raised details stand up to 2.8 mm proud.
          if([a,b,c].every(([x,y,z])=>Math.abs(x)<=.07051&&Math.abs(y)<=.068&&z<=.003))continue;
          if(blocked([a,b,c]))throw Error('S133 '+side+'受击区被遮挡 · '+(r.links[mesh.userData.rigLink].joint.name||'根连杆'));
        }
      }
      if(guard<=outward+1e-6)throw Error('S131 '+side+'外侧缺少防撞保护');
    }
    return layout;
  }finally{model.dispose();}
}
