import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

// Half-open index ranges of complete legacy housings, ribs, muzzle rings and
// screws. Only apply to the exact baked exports these indices were measured on.
const heads=[
  ['rm27/balance','4c1ddd9ce9dd',[214.7,0,0],[[1188,2898],[0,492]]],
  ['rm27/robot-2771-spec2027','c1c4641bd13b',[214.7,0,0],[[1188,2898],[0,492]]],
  ['rm27/robot-2771-three','3d274c90ceda',[214.7,0,0],[[1188,2898],[0,492]]],
  ['robot-2733-spec2027','e2c180f7ae1c',[190.79,0,-.99934],[[3918,5568],[1032,1500]]],
  ['rm27/A234','d455b6512369',[219.33,-.05,-13.9],[[1260,4896]]],
]
const path=file=>'frontend/public/assets/'+file+'.glb'
const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,12)
import {read,pack} from './glb_io.mjs'
// Copy the existing speed17 export verbatim, including its creased normals,
// window cutouts and materials. Both source and destination use metres.
const source=read(readFileSync(path('rm27/ORIGIN')))
const module17=source.node('MuzzleSpeedModule')
for(const [file,revision,offset,cuts] of heads){
  if(process.argv.includes('--balance')&&file!=='rm27/balance')continue
  const bytes=readFileSync(path(file))
  const {doc,data,node}=read(bytes)
  if(node('MuzzleSpeedModule'))continue
  assert.equal(hash(bytes),revision,file)
  const legacy=node(cuts.length===1?'GunPitch_Black':'GunPitch_CAD')
  const parts=doc.meshes[legacy.mesh].primitives
  assert.equal(parts.length,cuts.length)
  parts.forEach(({indices,attributes},i)=>{
    const [start,end]=cuts[i],index=doc.accessors[indices]
    assert.equal(index.componentType,5123)
    const raw=data[index.bufferView]
    assert.equal(raw.length,index.count*2)
    const ids=Array.from(new Uint16Array(raw.buffer,raw.byteOffset,index.count))
    ids.splice(start,end-start)
    const keep=[...new Set(ids)].sort((a,b)=>a-b)
    const remap=new Map(keep.map((v,k)=>[v,k]))
    data[index.bufferView]=Buffer.from(Uint16Array.from(ids,v=>remap.get(v)).buffer)
    index.count=ids.length
    for(const [key,id] of Object.entries(attributes)){
      const a=doc.accessors[id],old=data[a.bufferView],stride=old.length/a.count
      assert.equal(stride,key==='COLOR_0'?8:12)
      const b=Buffer.concat(keep.map(v=>old.subarray(v*stride,(v+1)*stride)))
      data[a.bufferView]=b
      a.count=keep.length
      if(key==='POSITION')for(const [field,op] of [['min',Math.min],['max',Math.max]])
        a[field]=[0,4,8].map(k=>keep.reduce((x,_,j)=>op(x,b.readFloatLE(12*j+k)),b.readFloatLE(k)))
    }
  })
  function copy(id){
    const a=source.doc.accessors[id]
    const view=doc.bufferViews.push({...source.doc.bufferViews[a.bufferView]})-1
    data.push(source.data[a.bufferView])
    return doc.accessors.push({...a,bufferView:view})-1
  }
  doc.extensionsUsed=[...new Set([...(doc.extensionsUsed??[]),...source.doc.extensionsUsed])]
  const children=module17.children.map(id=>{
    const mesh=structuredClone(source.doc.meshes[source.doc.nodes[id].mesh])
    for(const p of mesh.primitives){
      p.material=doc.materials.push(source.doc.materials[p.material])-1
      p.indices=copy(p.indices)
      for(const key in p.attributes)p.attributes[key]=copy(p.attributes[key])
    }
    return doc.nodes.push({mesh:doc.meshes.push(mesh)-1})-1
  })
  // The folding omni applies its final pitch correction on GunPitch_CAD.
  const parent=file==='robot-2733-spec2027'?legacy:node('GunPitch')
  ;(parent.children??=[]).push(doc.nodes.push({name:module17.name,translation:offset.map(x=>x/1000),children})-1)
  const out=pack(doc,data)
  writeFileSync(path(file),out)
  console.log(file,revision,hash(out))
}
