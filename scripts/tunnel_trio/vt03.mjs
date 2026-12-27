import * as T from 'three'
import {vt03Body,vt03Lens} from '../ground_parts.mjs'
import {black,geo,group} from './parts.mjs'

export function populateVT03(transmitter,unitsPerMm=1){
 const finish=new T.MeshStandardMaterial({name:'VT03',vertexColors:true,metalness:black.metalness,roughness:black.roughness})
 vt03Body((g,color,x,y,z)=>{
  const tint=new T.Color(color),colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3)
  for(let i=0;i<colors.count;i++)colors.setXYZ(i,tint.r,tint.g,tint.b)
  g.setAttribute('color',colors)
  geo(transmitter,finish,g.scale(unitsPerMm,unitsPerMm,unitsPerMm),x*unitsPerMm,y*unitsPerMm,z*unitsPerMm)
 })
 group(transmitter,'OpticalCenter',...vt03Lens.map(n=>n*unitsPerMm))
}
