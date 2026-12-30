import * as T from 'three'
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {geo} from '../tunnel_trio/parts.mjs'

// Visible SOLIDWORKS triangles in joint-local axes. Each record retains the
// assembly instance name, signed 0.01 mm positions and unsigned triangle indices.
const cache=new WeakMap()
function decode(data){
 const mesh=new T.BufferGeometry()
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer
 mesh.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from(new Int16Array(bytes(data[1])),v=>v*.01),3))
 mesh.setIndex(new T.BufferAttribute(new Uint16Array(bytes(data[2])),1))
 return toCreasedNormals(mesh,Math.PI/5)
}
export function assembly(data,key){
 return (parent,mat,ids,x=0,y=0,z=0)=>{
  for(const id of ids){
   const row=data[key+'_'+id]
   if(!row)throw Error('Missing CAD part '+key+'_'+id)
   if(!cache.has(row))cache.set(row,decode(row))
   geo(parent,mat,cache.get(row),x,y,z)
  }
 }
}
