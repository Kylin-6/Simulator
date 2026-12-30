import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Pin=[number,number,number];
const mm=([x,y,z]:Pin)=>new T.Vector3(x,y,z).multiplyScalar(.001);

// Routes use local millimetres. Each moving joint splits the loom at its
// pin axis so both ends stay coincident during a seek or reversed motion.
function cable(link:T.Object3D,path:Pin[],socket=false){
  const points=path.map(mm);
  const curve=new T.CatmullRomCurve3(points);
  const pieces:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,hex:number){
    const rgb=new T.Color(hex),colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    pieces.push(g);
  }
  add(new T.TubeGeometry(curve,(path.length-1)*5,.00185,8,false),0x171820);
  if(socket){
    const tip=points[points.length-1],dir=tip.clone().sub(points[points.length-2]).normalize();
    const axis=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir);
    for(const [d,r,h,color] of [[13,3.1,9,0x242630],[6,4.6,7,0x7d818c],
      [9,4.9,1,0x424550],[4,5,1,0xa1a4a9],[1,5.5,4,0x393948]]){
      const c=tip.clone().addScaledVector(dir,-d*.001);
      add(new T.CylinderGeometry(r*.001,r*.001,h*.001,12).applyQuaternion(axis).translate(c.x,c.y,c.z),color);
    }
  }
  const mesh=new T.Mesh(mergeGeometries(pieces),new T.MeshStandardMaterial({vertexColors:true,metalness:.24,roughness:.56}));
  mesh.name='UW01Cable';
  link.add(mesh);
  pieces.forEach(p=>p.dispose());
}

export function wireUW01(root:T.Object3D,url:string){
  const get=(name:string)=>root.getObjectByName(name)!;
  const u=get('UW01');
  if(get('UW01Cable'))return root;
  if(url==='/assets/robot-2733-spec2027.glb'){
    const arm=get('FoldArm'),pin=arm.userData.pins[3];
    cable(get('AntennaCarrier'),[[-20,48,-264],[-10,47,-274],[4,37,-263],[6,33,-238],[-10,32,-201],[0,0,-175]]);
    cable(arm,[[pin[0]*1000,pin[1]*1000,-175],[13,70,-179],[9,23,-179],[0,0,-175]]);
    cable(get('Turret'),[[0,arm.position.y*1000,-175],[-26,191,-180],[-60,190,-177],[-91,198,-166],[-91,198,-143]],true);
  }else if(url==='/assets/rm27/TCR4.glb'||url==='/assets/rm27/TCR4Leg.glb'){
    const tray=get('UwbTray'),level=get('LevelCarrier');
    const start=mm([-58.7,5.35,-7.75]).applyQuaternion(u.quaternion).add(u.position).multiplyScalar(1000).toArray() as Pin;
    cable(tray,[start,[start[0],start[1],start[2]+7],[-45,5,-112],[-45,5,-79],[-28,10,-66],[0,0,-68]]);
    cable(get('ElevationLink'),[[tray.position.x*1000,tray.position.y*1000,-68],[-24,133,-63],[-14,114,-62],
      [level.position.x*1000,level.position.y*1000,-60]]);
    cable(get('GunPitch'),[[0,0,-60],[-17,8,-57],[-66,13,-62],[-91,9,-58],[-91,9,-37]],true);
  }else if(u){
    const link=u.parent!;
    // The exported pigtail ends 59.08 mm from the mounting centre.
    const start=mm([-58.7,5.35,-7.75]).applyQuaternion(u.quaternion).add(u.position).multiplyScalar(1000).toArray() as Pin;
    switch(link.name){
      case 'RearBay':
        cable(link,[start,[-183,83,208],[-172,86,207],[-164,75,182],[-161,59,170],[-161,52,150]],true);
        break;
      case 'AftBay':
        cable(link,[start,[-154,35,215],[-149,31,224],[-141,21,224],[-136,16,215],[-139,15.5,195]],true);
        break;
      case 'UwbTray':
        cable(link,[start,[-23,7,107],[-33,3,89],[-49,3,61],[-52,4.2,36]],true);
        break;
      case 'Turret':{
        if(url==='/assets/rm27/A234.glb'){
          cable(link,[start,[-190,120,-157],[-171,118,-146],[-157,106,-147],[-135,106,-147]],true);
          break;
        }
        const top=link.position.y*1000+354;
        cable(link,[start,[-251,553,76],[-259,543,73],[-245,532,71],[-201,528,74],[-153,509,76],
          [-106,480,77],[-63,447,78],[-29,410,78],[-22,387,61],[-15,370,36],[0,354,0]]);
        cable(get('Chassis'),[[0,top,0],[-20,top-5,22],[-50,top-8,31],[-71,top-12,31],[-71,top-37,31]],true);
        break;
      }
      case 'Chassis':
        cable(link,[start,[-230,952,1],[-242,942,6],[-244,921,-20],[-239,896,-33],[-239,690,-33],
          [-240,474,-33],[-241,368,-34],[-227,355,-50],[-190,357,-51],[-190,339,-51]],true);
        break;
      case 'NjustUwb':
        cable(link,[start,[-143,72,-112],[-131,68,-120],[-115,62,-119],[-83,61,-119],[-64,56,-99],[-65,49,-76]],true);
        break;
      case 'YawGuard':
        cable(link,[[-120,36.35,7.75],[-117,39,8],[-117,49,9],[-113,57,12],[-92,57,15],
          [-77,50,17],[-65,39,14],[-63,15,14]],true);
        break;
      case 'UW01Level':
        cable(link,[start,[-28,16,-8],[-32,6,-10],[-24,-3,-10],[-12,-4,-7],[0,0,-6]]);
        cable(get('OriginElectronics'),[[-211,33,-6],[-202,30,-6],[-191,29,-6],[-182,29,-6],[-173,29,-6]],true);
        break;
      case 'UW01Coupler':
        cable(link,[start,[-37,34,229],[-10,29,223],[20,24,215],[39,21,205],[43,6,198]]);
        cable(get('UW01Follower'),[[300,0,198],[284,8,195],[251,8,195],[150,8,195],[48,8,195],[13,9,195],[0,0,198]]);
        cable(get('HCYaw'),[[43,111,198],[55,100,193],[47,54,190],[41,40,184],[39,40,88],[37,29,53],[0,0,0]]);
        cable(get('Chassis'),[[-6.9252,291.47455,0],[19,261,22],[32,233,58],[67,211,74],[113,207,74],[113,182,74]],true);
        break;
    }
  }
  return root;
}
