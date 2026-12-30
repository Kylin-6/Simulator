import * as T from 'three'
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import cad from './rm26/tcrBase.json' with {type:'json'}

// DJI GM6020 v1.4 p.3. TCR drive_55 in 0.01 mm, output +Y.
// Keep connected shells intact. A plane cut would split the hollow shaft
// and the outer rotor skirt, which both extend well into the stator.
const [,positions,indices]=cad.drive_55
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer
const vertices=new T.BufferAttribute(new Int16Array(bytes(positions)),3)
const faces=new Uint16Array(bytes(indices))
const parent=Array.from({length:vertices.count},(_,i)=>i)
function root(i){
  while(parent[i]!==i)i=parent[i]=parent[parent[i]]
  return i
}
for(let i=0;i<faces.length;i+=3){
  const a=root(faces[i])
  parent[root(faces[i+1])]=a
  parent[root(faces[i+2])]=a
}
const top=new Map()
for(let i=0;i<vertices.count;i++){
  const id=root(i)
  top.set(id,Math.max(top.get(id)??-Infinity,vertices.getY(i)))
}
// Six enclosed pockets in the output cap span Y=-94.5 to -92.1 mm.
const shells={rotor:[],stator:[],socket:[]}
for(const i of faces){
  const y=top.get(root(i))
  const key=y===-8800||y===-9210?'rotor':y===-9517?'stator':'socket'
  shells[key].push((vertices.getX(i)-7100)/100,(vertices.getY(i)+11050)/100,vertices.getZ(i)/100)
}
const parts={}
for(const [key,xyz] of Object.entries(shells)){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  parts[key]=toCreasedNormals(g,Math.PI/8)
}
export function gm6020(fixed,moving,{black,edge,steel},scale=1){
  for(const [key,material] of [['stator',black],['socket',steel],['rotor',edge]]){
    const mesh=new T.Mesh(parts[key],material)
    mesh.scale.setScalar(scale)
    const mount=key==='rotor'?moving:fixed
    mount.add(mesh)
  }
}
