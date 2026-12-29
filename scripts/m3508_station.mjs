// Lightweight display surfaces from the assembled motor end, pressure
// plates, bearing cover and 304 / 35A wheel. Local Z follows the rotor
// axis toward the electrical end. Local X follows the bore. No gearbox.
import * as T from 'three';
import {MeshoptSimplifier} from 'meshoptimizer';
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import samples from './m3508_station.json' with {type:'json'};

await MeshoptSimplifier.ready;
function decode(key,[points,faces]){
  const xyz=new Int16Array(Uint8Array.from(Buffer.from(points,'base64')).buffer);
  const index=new Uint16Array(Uint8Array.from(Buffer.from(faces,'base64')).buffer);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(xyz,x=>x/20000),3));
  // Quantization can collapse a sliver on the connector or a plate bevel.
  const p=g.attributes.position,a=new T.Vector3(),b=a.clone(),c=a.clone(),facesOut=[];
  for(let i=0;i<index.length;i+=3){
    a.fromBufferAttribute(p,index[i]);
    b.fromBufferAttribute(p,index[i+1]);
    c.fromBufferAttribute(p,index[i+2]);
    if(b.sub(a).cross(c.sub(a)).lengthSq()>1e-21)facesOut.push(index[i],index[i+1],index[i+2]);
  }
  // Decimate before splitting normals. The tread and shaft have finer
  // tolerances than the enclosed drive and still share the rotor axis.
  const tolerance=key==='tread'?.00022:key==='shaft'?.0004:.0008;
  const [indices]=MeshoptSimplifier.simplify(Uint32Array.from(facesOut),p.array,3,0,tolerance,['ErrorAbsolute']);
  g.setIndex(new T.BufferAttribute(indices,1));
  return toCreasedNormals(g,Math.PI/5);
}

export const station=Object.fromEntries(Object.entries(samples).map(([key,value])=>[key,decode(key,value)]));
