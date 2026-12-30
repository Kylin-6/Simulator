import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {read,pack} from './glb_io.mjs'
import {withReader} from './bake_fi02.mjs'
import checkDisplay from './check_display.cjs'

const models=JSON.parse(readFileSync('player/catalog.json'))['drive/models'].models
const file=id=>'frontend/public'+models[id].asset
const omni=read(readFileSync(file(2733))),dog=read(readFileSync(file(2771)))
// Source wheel order: rear +Z, rear -Z, front +Z, front -Z.
// TDT and NJUST have outward facing axles. The heavy uses reversed side indices.
const normal=[0,1,2,3],reverse=[1,0,3,2]
const layouts=new Map([
  [2734,[omni,reverse]],[2774,[omni,reverse]],
  [2736,[omni,normal]],[2737,[omni,normal]],[2775,[omni,normal]],[2776,[omni,normal]],
  [2711,[dog,reverse]],
])

// These exports contain only rigid meshes. Remove unused geometry without
// rewriting any unrelated vertex data, joint names or motion tracks.
function prune(doc,data){
  assert(!doc.animations&&!doc.skins&&!doc.images)
  function compact(key,owners,field){
    const used=new Set(owners.map(o=>o[field])),map=new Map()
    doc[key]=doc[key].filter((_,i)=>{
      if(!used.has(i))return false
      map.set(i,map.size);return true
    })
    for(const o of owners)o[field]=map.get(o[field])
    return map
  }
  compact('meshes',doc.nodes.filter(n=>n.mesh!=null),'mesh')
  const parts=doc.meshes.flatMap(m=>m.primitives)
  compact('materials',parts,'material')
  const ids=new Set(parts.flatMap(p=>[p.indices,...Object.values(p.attributes)]))
  const links=Array.from(ids,id=>({id,old:id}))
  compact('accessors',links,'id')
  const remap=new Map(links.map(o=>[o.old,o.id]))
  for(const p of parts){
    p.indices=remap.get(p.indices)
    for(const k in p.attributes)p.attributes[k]=remap.get(p.attributes[k])
  }
  const views=compact('bufferViews',doc.accessors,'bufferView')
  return data.filter((_,i)=>views.has(i))
}

export function fitWheels(bytes,id,national=false){
  if(id===2738)return Buffer.from(bytes) // Keep the four HEXROLL 16 D154 assemblies.
  if(id===2736&&!national)return Buffer.from(bytes) // Taurus exports both OTOW rows directly.
  const [src,order]=layouts.get(id),{doc,data,node}=read(Buffer.from(bytes))
  const materials=new Map(),removed=new Set()
  function copy(index){
    const a=src.doc.accessors[index],v=a.bufferView
    const bufferView=doc.bufferViews.push({...src.doc.bufferViews[v]})-1
    data.push(src.data[v])
    return doc.accessors.push({...a,bufferView})-1
  }
  for(const [i,j] of order.entries()){
    const wheel=node((id===2711?'HCWheel':'Wheel_')+i)
    const original=src.node('Wheel_'+j),cad=src.doc.nodes[original.children[0]]
    const mesh=structuredClone(src.doc.meshes[cad.mesh])
    for(const p of mesh.primitives){
      if(!materials.has(p.material))materials.set(p.material,doc.materials.push(src.doc.materials[p.material])-1)
      p.material=materials.get(p.material)
      p.indices=copy(p.indices)
      for(const k in p.attributes)p.attributes[k]=copy(p.attributes[k])
    }
    // F1424: light rollers on dark discs. Preserve the shared wheel CAD
    // and its packed roughness/metalness, changing just this export.
    if(id===2734){
      const rubberCode=Math.round(.86*255)*256+Math.round(.015*255)
      for(const p of mesh.primitives){
        const colors=doc.accessors[p.attributes.COLOR_0]
        assert(colors.type==='VEC4'&&colors.componentType===5123&&colors.normalized)
        const buf=Buffer.from(data[colors.bufferView])
        for(let v=0;v<colors.count;v++){
          const offset=v*8
          if(buf.readUInt16LE(offset+6)!==rubberCode)continue
          const shade=Math.min(1,.73+buf.readUInt16LE(offset)/24000)
          for(const [j,c] of [.81,.71,.56].entries())buf.writeUInt16LE(Math.round(c*shade*65535),offset+2*j)
        }
        data[colors.bufferView]=buf
      }
    }
    const [first,...rest]=wheel.children
    for(const k of wheel.children)assert(doc.nodes[k].mesh!=null&&!doc.nodes[k].children)
    for(const k of rest)removed.add(k)
    wheel.children=[first]
    // Preserve the actual heavy axle height and the original fork clearance.
    const radius=id===2711?wheel.translation[1]:models[id].wheel_radius_m
    const contact=Math.min(...mesh.primitives.map(p=>doc.accessors[p.attributes.POSITION].min[1]))
    const radial=radius/-contact
    const width=id===2711 ? .04 : models[id].wheel_width_m
    const axial=width/.04
    // Only shorten the outboard hub beyond the 40 mm roller band.
    if(src===dog)for(const p of mesh.primitives){
      const attr=doc.accessors[p.attributes.POSITION],raw=Buffer.from(data[attr.bufferView])
      assert.equal(raw.length,attr.count*12)
      const limit=(id===2711 ? .0375 : .030)/axial
      const factor=(limit-.020)/((j<2?.0483:.0333)-.020)
      const zs=[]
      for(let k=8;k<raw.length;k+=12){
        const z=raw.readFloatLE(k)
        if(Math.abs(z)>.020)raw.writeFloatLE(Math.sign(z)*(.020+(Math.abs(z)-.020)*factor),k)
        zs.push(raw.readFloatLE(k))
      }
      attr.min=[...attr.min.slice(0,2),Math.min(...zs)]
      attr.max=[...attr.max.slice(0,2),Math.max(...zs)]
      data[attr.bufferView]=raw
    }
    delete wheel.scale
    const part=doc.nodes[first]
    // The H01 exporter applies displayMesh *after* fitting the wheels.
    // Keep those reviewed positions on a re-bake, but still check the
    // topology, other streams, hub transforms and the new FI02 buffers.
    if(id===2711&&doc.asset.generator==='ARTINX display'){
      if(!i)checkDisplay('frontend/public/assets')
      const original=doc.meshes[part.mesh].primitives
      assert.equal(original.length,mesh.primitives.length)
      for(const [k,p] of mesh.primitives.entries()){
        const a=doc.accessors[p.attributes.POSITION],old=doc.accessors[original[k].attributes.POSITION]
        assert.equal(a.count,old.count)
        data[a.bufferView]=data[old.bufferView]
        a.min=old.min
        a.max=old.max
      }
    }
    part.mesh=doc.meshes.push(mesh)-1
    part.scale=[radial,radial,axial]
    if(src===omni&&j%2)part.rotation=[0,1,0,0]
  }
  // Wheel replacement appends the drive buffers. Keep the reader last, as
  // in the model exporters, so repeating this step preserves the GLB digest.
  const reader=node('FI02')
  if(reader){
    const chassis=node('Chassis'),index=doc.nodes.indexOf(reader)
    assert(chassis.children.includes(index)&&reader.children.length===2)
    chassis.children=chassis.children.filter(i=>i!==index)
    removed.add(index)
    for(const child of reader.children)removed.add(child)
  }
  const indices=new Map()
  doc.nodes=doc.nodes.filter((_,i)=>{
    if(removed.has(i))return false
    indices.set(i,indices.size);return true
  })
  for(const n of doc.nodes)if(n.children)n.children=n.children.map(i=>indices.get(i))
  for(const s of doc.scenes)s.nodes=s.nodes.map(i=>indices.get(i))
  const result=pack(doc,prune(doc,data))
  return reader?withReader(result,models[id].asset):result
}

if(import.meta.main){
  const revisions='frontend/src/rm26Assets.json',assets=JSON.parse(readFileSync(revisions))
  const ts='frontend/src/heavyConcept.ts'
  let code=readFileSync(ts,'utf8')
  const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,12)
  const outputs=[]
  for(const id of layouts.keys()){
    const input=readFileSync(file(id)),out=fitWheels(input,id),url=models[id].asset
    assert(out.equals(fitWheels(out,id)),url)
    if(Object.hasOwn(assets,url)){
      if(process.argv.includes('--check'))assert.equal(assets[url],hash(out),url)
      assets[url]=hash(out)
    }
    else {
      assert(code.includes(hash(input)),url)
      code=code.replace(hash(input),hash(out))
    }
    console.log(url,hash(input),hash(out))
    if(!input.equals(out))outputs.push([file(id),out])
  }
  if(process.argv.includes('--check'))assert.equal(outputs.length,0)
  else if(outputs.length){
    for(const [path,bytes] of outputs)writeFileSync(path,bytes)
    writeFileSync(revisions,JSON.stringify(assets,null,2)+'\n')
    writeFileSync(ts,code)
  }
}
