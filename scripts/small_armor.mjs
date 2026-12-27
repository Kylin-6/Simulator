import * as T from 'three'
import plate from '../frontend/src/sidePlate.json' with {type:'json'}

// Mesh 27. Origin on the impact skin, local +X outward. Units per metre
// are 1000 on the trial rigs and 1 on the heavy chassis.
export function smallArmor(holder,materials,units){
  for(const key of ['body','panel','bolts','lamp']){
    const {points,indices}=plate[key]
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points.map(v=>v*units/100000),3))
    g.setIndex(indices)
    g.computeVertexNormals()
    holder.add(new T.Mesh(g,materials[key]))
  }
}
