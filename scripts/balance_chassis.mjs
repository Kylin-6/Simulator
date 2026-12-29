// node scripts/balance_chassis.mjs <directory of SW tessellation exports>
// The three inputs are the default configurations of 平衡小车总装, 平衡小车架
// and 弹仓. The child assemblies expose plates suppressed in the full-car view.
// Only the reduced display geometry in balance_chassis.json enters the bake.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {Matrix4,Vector3,Vector2,ShapeUtils} from 'three'
import {MeshoptSimplifier as opt} from 'meshoptimizer'
await opt.ready
opt.useExperimentalFeatures=true
const dir=process.argv[2],out={}
const basis=new Matrix4().set(0,0,-1,0, 0,1,0,170, 1,0,0,0, 0,0,0,1)
function load(key,sha,base=basis){
  const {report,config}=JSON.parse(readFileSync(join(dir,key+'.json')))
  const data=readFileSync(join(dir,key+'.bin'))
  assert.equal(config,'默认')
  assert.equal(createHash('sha256').update(data).digest('hex'),sha)
  const transform=i=>{
    const t=report[i].xf
    assert.equal(t[12],1)
    return base.clone().multiply(new Matrix4().fromArray([...t.slice(0,3),0,...t.slice(3,6),0,...t.slice(6,9),0,...t.slice(9,12).map(x=>x*1000),1]))
  }
  function mesh(i){
    const c=report[i]
    assert.ok(!c.suppressed&&!c.hide&&c.mode==='part'&&c.length%9===0&&c.length,c.name)
    const xf=transform(i),src=new Float32Array(data.buffer,data.byteOffset+c.offset,c.length)
    const map=new Map(),v=[],f=[]
    for(let j=0;j<src.length;j+=3){
      const p=new Vector3().fromArray(src,j).multiplyScalar(1000).applyMatrix4(xf)
      const k=p.toArray().map(x=>Math.round(x*1000)).join()
      if(!map.has(k)){map.set(k,v.length);v.push(p)}
      f.push(map.get(k))
    }
    return {v,f}
  }
  return {mesh,transform,axis:i=>new Vector3().setFromMatrixPosition(transform(i))}
}
const car=load('assembly','3725212ce907c6562af4feba18aa52909a7785a2c6a225b9821e019d5e4bac03')
const frame=load('frame','85c2b6cbf4aaad8391c9bb9ac2b02aa063a5cb13f2e80fafe83b0e8a0e59c767',car.transform(1))
const bay=load('bay','799b27d76fbab30087fe4e6b9e15be04b38a7199f92cb49973f0ea0e60e8dde5',car.transform(123))
const carbon=0x36383f,black=0x0c0f16,edge=0x404653,tyre=0x11151b,metal=0x89909c,
  silver=0xc9ccd2,violet=0x947acb,plum=0x5f508b,brass=0xf6bf63,white=0xe3d6af
const fixed='Chassis_CAD',identity=new Matrix4()
const range=(lo,hi)=>Array.from({length:hi-lo+1},(_,i)=>i+lo)
function emit(name,xf,{v,f},color,limit,error=.5,material=Number([metal,silver,violet,plum,brass].includes(color))){
  const p=Float32Array.from(v.flatMap(q=>q.clone().applyMatrix4(xf).toArray()))
  let ix=Uint32Array.from(f)
  if(limit&&ix.length>limit*3){
    const [reduced]=opt.simplify(ix,p,3,limit*3,error*(name===fixed?2.3:1.6),['ErrorAbsolute','Prune'])
    if(reduced.length)ix=reduced
  }
  const indices=[],points=[],map=new Map()
  for(const i of ix){
    if(!map.has(i)){
      map.set(i,points.length/3)
      for(let k=0;k<3;k++)points.push(Math.round(p[i*3+k]*100))
    }
    indices.push(map.get(i))
  }
  assert.ok(indices.length>0,name)
  ;(out[name]??=[]).push({color,material,points,indices})
}
function mount(src,name=fixed,xf=identity){
  return (ids,...style)=>{for(const i of ids)emit(name,xf,src.mesh(i),...style)}
}
const rails=mount(frame),deck=mount(car),bin=mount(bay)
rails([0,1,2,3],black,370)
rails([6,7,8,15],edge,680,.32)
rails([9,10,11,12,13,14,16,17,18,19,20,26],metal,98,.8)
rails([21,22,23,24,25,27,28,29,30,31,32,33,39,41,42,43,44,62,72,83],white,112,.2)
rails([34,35,36,37,38,40,45,46,48,49,50,51,52,53,54,55],metal,48,.5)
rails([47,56,57,59,63,64,65,66],violet,78)
rails([58,67,68,70],edge,400,.32)
rails([60,61,69,71],metal,230,.32)
rails([73,76,77,79,80,81,82,84],carbon,620,.26)
rails([74,75,85,86,89,90,91,92,93,94,95,96,97],carbon,368,.22)
// The separate frame export extends under the front lid. Trim its upper
// guard at the lid's 168 mm edge to keep the slots open on both parts.
{
  const {v,f}=frame.mesh(78),cut=168,indices=[],edges=new Map()
  for(let j=0;j<f.length;j+=3){
    const face=[]
    for(let k=0;k<3;k++){
      const a=f[j+k],b=f[j+(k+1)%3],p=v[a],q=v[b]
      if(p.x>=cut)face.push(a)
      if((p.x>=cut)===(q.x>=cut))continue
      const key=Math.min(a,b)+','+Math.max(a,b)
      if(!edges.has(key))edges.set(key,v.push(p.clone().lerp(q,(cut-p.x)/(q.x-p.x)))-1)
      face.push(edges.get(key))
    }
    for(let k=2;k<face.length;k++)indices.push(face[0],face[k-1],face[k])
  }
  emit(fixed,identity,{v,f:indices},carbon,525,.18)
}
rails([88,...range(98,110),112,115,117,118],edge,56,.7)
rails([116,119],black,280)
bin([0,1,2,5,8],carbon,1350,.24)
bin([3,4],black,355,.55)
bin([6,7,...range(9,15)],edge,48,.8)
deck([135,138,141,142,143,147,148,149],edge,210,.37)
deck([144,154,158,159,161,162,163,215],metal,230)
deck([152,153,155,156,157],plum,445,.32)
deck([160,166,167,168,169,175,204,206,207,211,213],silver,95,.3)
deck([164,165,173,196,197,199,200,201,205,208,209,210,212,214],edge,133)
deck([171,172,202],carbon,340,.2)
deck([174,203],carbon,1450,.17)
deck([177,182,184],black,265)
deck([198],violet,670,.32)
// Fixed hip structure, side armour carriers, both pairs of motor cans.
deck([293,304,334,352],plum,106)
deck([294,332],edge,1660,.25)
deck([297,298,330,339],violet,760,.21)
deck([299,302,324,325,326,327],carbon,230,.3)
deck([301,310,312,315,328,329,337,338],carbon,436,.22)
deck([303,305,335,336],metal,360,.23)
deck([314,321,345,347],black,390,.32)
deck([307,317,342,349],black,680,.29)
deck([308,318,343,350],edge,140,.8)
deck([309,319,344,351],metal,225,.6)
deck([281,360,291,355],metal,118)
deck([282,287,290,358,359,362],edge,308,.25)
deck([284,363],brass,98)
// Replace only the 16T outer strip on each active sprocket. Keep the two
// different hubs, bolt circles and windows. Both outputs use the corrected
// 19T pitch and the 2 mm tooth width of the original mating part.
const tooth=car.mesh(269),rad=(p,o)=>Math.hypot(p.x-o.x,p.y-o.y)
const hip=new Vector3(0,300,0)
const profile=tooth.v.filter(p=>rad(p,hip)>34.5&&Math.abs(p.z-165.5)<.01)
  .map(p=>new Vector2(p.x,p.y-300)).sort((a,b)=>a.angle()-b.angle())
assert.equal(profile.length,171)
const tips=tooth.v.filter(p=>rad(p,hip)>41.5&&Math.abs(p.z-166)<.01).map(p=>new Vector2(p.x,p.y-300))
assert.equal(tips.length,38)
for(const v of profile)if(v.length()>38.5)v.copy(tips.reduce((a,b)=>a.distanceTo(v)<b.distanceTo(v)?a:b))
for(const [i,axis,z] of [[311,317,166.5],[320,307,159.5],[331,342,-166.5],[340,349,-159.5]]){
  const {v,f}=car.mesh(i),o=car.axis(axis),keep=[]
  const edges=[new Set(),new Set()]
  for(let j=0;j<f.length;j+=3){
    const tri=f.slice(j,j+3),p=tri.map(k=>v[k])
    if(p.every(a=>rad(a,o)>28.5)&&Math.max(...p.map(a=>a.z))-Math.min(...p.map(a=>a.z))>.01){
      for(const k of tri)if(Math.abs(Math.abs(v[k].z-z)-1)<.01)edges[Number(v[k].z>z)].add(k)
    }else keep.push(...tri)
  }
  const start=v.length,n=profile.length
  for(const [side,e] of edges.entries()){
    const ids=[...e].sort((a,b)=>Math.atan2(v[a].y-o.y,v[a].x-o.x)-Math.atan2(v[b].y-o.y,v[b].x-o.x))
    const hole=ids.map(k=>new Vector2(v[k].x-o.x,v[k].y-o.y))
    const remap=[...profile.map(a=>v.push(new Vector3(o.x+a.x,o.y+a.y,z+2*side-1))-1),...ids]
    const faces=ShapeUtils.triangulateShape(profile,[hole])
    assert.equal(faces.length,remap.length)
    for(const [a,b,c] of faces)keep.push(remap[a],remap[side?b:c],remap[side?c:b])
  }
  for(let j=0;j<n;j++){
    const a=start+j,b=start+(j+1)%n
    keep.push(a,b,a+n,a+n,b,b+n)
  }
  emit(fixed,identity,{v,f:keep},edge,0)
}
// Treat the axle end plate and its fasteners as rotating wheel hardware.
// Split by connected solids before simplification, never through a face.
function gearbox(mesh,side){
  const {v,f}=mesh,parent=v.map((_,i)=>i)
  const find=i=>parent[i]===i?i:parent[i]=find(parent[i])
  for(let j=0;j<f.length;j+=3){
    const r=find(f[j]);parent[find(f[j+1])]=r;parent[find(f[j+2])]=r
  }
  const min=new Map(),parts=[[],[],[]]
  for(const [i,q] of v.entries())min.set(find(i),Math.min(min.get(find(i))??Infinity,Math.abs(q.z)))
  for(const i of f){
    const z=min.get(find(i))-1.2*side
    parts[z>229?1:z>225?2:0].push(i)
  }
  assert.equal(parts[1].length,21452*3)
  return parts.map(f=>({v,f}))
}
for(const side of [0,1]){
  const axis=i=>car.axis(i[side]),h=hip.clone().setZ([181.3,-175.3][side])
  const pivot=ids=>axis(ids).setZ(h.z)
  const knee=pivot([225,378]),wheel=pivot([279,413]),rocker=pivot([241,382])
  const crank=pivot([242,385]),tie=pivot([234,386]),upper=pivot([239,370]),lower=pivot([238,379])
  const local=(a,b,length,rest=-Math.PI/2)=>{
    const q=b.clone().sub(a)
    assert.ok(Math.abs(q.length()-length)<.001)
    return new Matrix4().makeRotationZ(rest-Math.atan2(q.y,q.x)).multiply(new Matrix4().makeTranslation(-a.x,-a.y,-a.z))
  }
  const thigh=local(h,knee,210),shank=local(knee,wheel,250)
  const offset=new Vector3(48.5,-15.6,0).applyMatrix4(thigh.clone().invert())
  const foot=new Vector3(0,-48.6,0).applyMatrix4(shank.clone().invert())
  const name=side?'LegL_Thigh':'LegR_Thigh',shin=side?'LegL_Shank_CAD':'LegR_Shank_CAD'
  const body=mount(car,name+'_CAD',thigh),leg=mount(car,shin,shank)
  const link=(id,xf)=>mount(car,name+'_'+id,xf)
  body([side?371:220],carbon,1470,.15)
  body([side?424:267],violet,214,.19)
  body(side?[372,375,376,378,391,401]:[225,228,229,230,232,235],metal,145,.27)
  body([side?410:261],plum,405,.25)
  body([side?409:269],edge,880,.14)
  body([side?361:285],black,504,.3)
  body([side?354:289],violet,525,.31)
  body([side?356:286],brass,105)
  leg([side?374:221],carbon,1900,.14)
  leg([side?422:277],black,510,.33)
  leg([side?403:258],edge,370,.19)
  leg([side?408:249],metal,355,.22)
  leg([side?395:222],silver,122,.17)
  const cran=link('Crank',local(h,crank,113.4,Math.PI))
  cran([side?367:227],violet,700,.16,0)
  cran([side?398:263],edge,925,.13,0)
  cran(side?[384,388,390,405,406]:[236,246,257,250,271],black,252,.21,0)
  const bar=link('Rocker',local(rocker,tie,135,0))
  bar([side?366:255],carbon,560,.16)
  bar(side?[368,377,382,383,404,421]:[241,243,248,254,260,266],silver,104,.23)
  const parallel=link('Parallel',local(upper,lower,96.6))
  parallel([side?369:219],carbon,328,.16)
  parallel(side?[370,379,380,387,399,402]:[231,233,238,239,240,244],metal,88,.2)
  parallel(side?[414,418]:[264],silver,145,.15)
  // Only the left subassembly contains the outer 22 mm knee pin.
  // Reuse it on the right at the same bore, aligned to each 8 mm link.
  if(side){
    const pin=car.mesh(414),xf=local(upper,lower,96.6)
    for(const p of pin.v){
      p.applyMatrix4(xf)
      p.z=2-(p.z+9.2)
    }
    pin.f.reverse()
    emit('LegR_Thigh_Parallel',identity,pin,silver,145,.15)
  }
  const rod=link('Tie',local(crank,tie,135,Math.PI))
  rod([side?373:224],carbon,328,.16)
  rod(side?[385,386,389,394,397,407]:[223,226,234,237,242,245],metal,88,.2)
  rod(side?[416,417]:[268,276],silver,145,.15)
  const span=foot.distanceTo(offset)
  const strut=link('Strut',local(offset,foot,span,Math.PI)),tube=link('Piston',local(foot,offset,span,Math.PI))
  strut([side?400:262],black,154,.15)
  strut([side?415:274],silver,144)
  strut(side?[393,396,419]:[251,252,253,273],metal,119,.22)
  tube([side?412:265],black,398,.14)
  tube([side?411:272],edge,145,.18)
  tube(side?[381,392,420]:[247,256,259,270],metal,119,.22)
  const rim='Wheel_'+side+'_CAD',center=wheel.clone().setZ(side?-223.55:222.35)
  const at=new Matrix4().makeTranslation(-center.x,-center.y,-center.z)
  const [housing,cap,screws]=gearbox(car.mesh(side?423:275),side)
  emit(shin,shank,housing,edge,1720,.34)
  emit(rim,at,cap,metal,1250,.27)
  emit(rim,at,screws,black,320,.28)
  const {v,f}=car.mesh(side?413:279),rubber=[],spokes=[]
  for(let j=0;j<f.length;j+=3){
    const tri=f.slice(j,j+3)
    ;(tri.every(i=>rad(v[i],center)>=52.98)?rubber:spokes).push(...tri)
  }
  const top=v.find(q=>rad(q,center)>59.99)
  const roll=new Matrix4().makeRotationZ(Math.PI/2-Math.atan2(top.y-center.y,top.x-center.x)).multiply(at)
  emit(rim,roll,{v,f:rubber},tyre,0)
  emit(rim,roll,{v,f:spokes},silver,1180,.13)
}
for(const [name,parts] of Object.entries(out))console.log(name,parts.length,parts.reduce((n,p)=>n+p.indices.length/3,0))
writeFileSync(new URL('balance_chassis.json',import.meta.url),JSON.stringify(out))

