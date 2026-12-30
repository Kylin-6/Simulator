// bun scripts/bake_fi02.mjs [--check] after refreshing ground GLBs.
// Only the FI02 node and its two private meshes are written. All parts use
// chassis-local metres and the origin is the centre of the four windows.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {Color,Vector3} from 'three'
import {read,pack} from './glb_io.mjs'

// Contact plane, standoff, foot centres and half extents in mm. The original
// mast and the stock sentry's drive cross the middle of their lower decks.
const seats=new Map([
  ['/assets/rm27/balance.glb',[168,4,48,32,3]],
  ['/assets/rm27/balance-three.glb',[168,4,48,32,3]],
  ['/assets/robot-heavy-concept.glb',[72.919,4,25,40,4,2]],
  ['/assets/robot-heavy-dual.glb',[167,26,24,33]],
  ['/assets/robot-2711-spec2027.glb',[131,22,34,36,6,5,-110]],
  ['/assets/robot-2712-spec2027.glb',[131,22,34,36,6,5,-110]],
  ['/assets/robot-2771-spec2027.glb',[131,22,34,36,6,5,-110]],
  ['/assets/robot-2733-spec2027.glb',[90,42,55,23,3,3]],
  ['/assets/rm27/NJUST.glb',[-49,4.67,50,32,4,4,0,136.5]],
  ['/assets/rm27/NJUSTRegional.glb',[-49,4.67,50,32,4,4,0,136.5]],
  ['/assets/rm27/NJUSTProvincial.glb',[-49,4.67,50,32,4,4,0,136.5]],
  ['/assets/rm27/ORIGIN.glb',[-52,5,36,30]],
  ['/assets/rm27/Taurus3.glb',[-72,0.5,31,25,6,5,165]],
  ['/assets/rm27/Taurus3National.glb',[-49.5,6,36,30]],
  ['/assets/rm27/Taurus7.glb',[-49.5,6,36,30]],
  ['/assets/rm27/TCR4.glb',[-49.5,5,36,30,6,5,1.88,148.47]],
  ['/assets/rm27/TCR4Leg.glb',[-73.5,1,36,30,6,5,167.15]],
  ['/assets/rm27/robot-2771-spec2027.glb',[140.8,26,40,32]],
  ['/assets/rm27/robot-2771-three.glb',[140.8,26,40,32]],
  ['/assets/rm27/A234.glb',[26,3,24,20,4,4]],
  ['/assets/rm27/TDT.glb',[-43.5,4,36,30]],
  ['/assets/rm27/DreamChaser7.glb',[-44,28,26,44,5,3]],
])

// Hard normals on the bevel and standoffs. Each bevel has an actual cutout
// for the flush lens, so unpowered windows still close the housing.
function surface(){
  const positions=[],normals=[],colors=[],indices=[]
  function face(points,paint,hole){
    const [a,b,c]=points.map(p=>new Vector3(...p))
    const normal=b.sub(a).cross(c.sub(a)).normalize()
    const base=positions.length/3
    for(const p of hole?[...points,...hole]:points){
      positions.push(...p.map(v=>v*.001))
      normals.push(...normal.toArray())
      if(paint)colors.push(...new Color(paint).toArray())
    }
    if(hole)for(let i=0;i<4;i++){
      const j=(i+1)%4
      indices.push(base+i,base+j,base+j+4,base+i,base+j+4,base+i+4)
    }
    else indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  return {positions,normals,colors,indices,face}
}

export function withReader(bytes,url){
  const {doc,data,node}=read(Buffer.from(bytes))
  const body=node('Chassis')
  assert(body&&seats.has(url),url)
  const [plane,drop,cx,cz,w=6,d=5,offset=0,lateral=0]=seats.get(url)
  const shell=surface(),windows=surface()
  const x=121.67/2,z=105.67/2,h=17.8/2
  const corners=[[-x,-z],[-x,z],[x,z],[x,-z]]
  const top=corners.map(([a,b])=>[a,h,b]),bottom=corners.map(([a,b])=>[.91*a,-h,.91*b])
  shell.face(top,0x272930)
  shell.face([...bottom].reverse(),0x14151c)
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    const lens=[[-22,-2.5],[22,-2.5],[22,2.5],[-22,2.5]].map(([u,v])=>{
      const scale=.955+.045*v/h
      return i===0?[-x*scale,v,u]:i===1?[u,v,z*scale]:i===2?[x*scale,v,-u]:[-u,v,-z*scale]
    })
    shell.face([bottom[i],bottom[j],top[j],top[i]],0x20232d,lens)
    windows.face(lens)
  }
  for(const u of [-cx,cx])for(const v of [-cz,cz]){
    // H01 has a sloping rear panel and a flat forward panel at 73 mm.
    const [left,right]=url==='/assets/robot-heavy-concept.glb'
      ?u<0?[.348,.2769]:[.081,.081]:[0,0]
    const base=[[-w,-d],[-w,d],[w,d],[w,-d]].map(([a,b])=>[u+a,h,v+b])
    const cap=base.map(([a,y,b])=>[a,y+drop+(a<u?left:right),b])
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      shell.face([base[i],base[j],cap[j],cap[i]],i%2?0x727882:0x474d57)
    }
  }

  // Reuse the existing accessors on re-bake. Preserve every other mesh,
  // material, animation and node index, including shared CAD buffers.
  let mount=node('FI02')
  if(!mount){
    mount={name:'FI02',children:[]}
    body.children.push(doc.nodes.push(mount)-1)
  }
  assert(body.children.includes(doc.nodes.indexOf(mount)))
  mount.translation=[offset*.001,(plane-drop-h)*.001,lateral*.001]
  if(lateral||url==='/assets/rm27/Taurus3.glb'||url==='/assets/rm27/TCR4Leg.glb'||url==='/assets/rm27/A234.glb')mount.rotation=[0,Math.SQRT1_2,0,Math.SQRT1_2]
  function part(name,g,material){
    let mesh=node(name)
    if(!mesh){
      const primitive={attributes:{},material:doc.materials.push(material)-1}
      mesh={name,mesh:doc.meshes.push({primitives:[primitive]})-1}
      mount.children.push(doc.nodes.push(mesh)-1)
    }
    assert(mount.children.includes(doc.nodes.indexOf(mesh)))
    const p=doc.meshes[mesh.mesh].primitives[0]
    function stream(id,values,index=false){
      const array=index?Uint16Array.from(values):Float32Array.from(values)
      if(id===undefined){
        const bufferView=doc.bufferViews.push({buffer:0,target:index?34963:34962})-1
        id=doc.accessors.push({bufferView,componentType:index?5123:5126,type:index?'SCALAR':'VEC3'})-1
      }
      const a=doc.accessors[id]
      a.count=index?array.length:array.length/3
      if(values===g.positions){
        const axis=k=>array.filter((_,i)=>i%3===k)
        a.min=[0,1,2].map(k=>Math.min(...axis(k)))
        a.max=[0,1,2].map(k=>Math.max(...axis(k)))
      }
      data[a.bufferView]=Buffer.from(array.buffer)
      return id
    }
    const a=p.attributes
    a.POSITION=stream(a.POSITION,g.positions)
    a.NORMAL=stream(a.NORMAL,g.normals)
    if(g.colors.length)a.COLOR_0=stream(a.COLOR_0,g.colors)
    p.indices=stream(p.indices,g.indices,true)
  }
  part('FI02Housing',shell,{name:'FI02Housing',pbrMetallicRoughness:{metallicFactor:.19,roughnessFactor:.64}})
  // A dedicated TeamGlow material gives each vehicle an independent card pulse.
  part('FI02Windows',windows,{name:'TeamGlow',emissiveFactor:new Color(0x407bff).toArray(),
    pbrMetallicRoughness:{baseColorFactor:[...new Color(0x023895).toArray(),1],metallicFactor:0,roughnessFactor:.64}})
  assert.equal(mount.children.length,2)
  return pack(doc,data)
}

if(import.meta.main){
  for(const url of seats.keys()){
    const file='frontend/public'+url,input=readFileSync(file),out=withReader(input,url)
    if(process.argv.includes('--check'))assert(input.equals(out),url)
    else if(!input.equals(out))writeFileSync(file,out)
    console.log(url,createHash('sha256').update(out).digest('hex').slice(0,12))
  }
}
