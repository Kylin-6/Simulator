import {readFileSync,writeFileSync} from 'node:fs'
import {MeshoptSimplifier} from 'meshoptimizer'
await MeshoptSimplifier.ready
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)))
const src=read('li01-mesh.json'),out={}
for(const [name,{v,idx}] of Object.entries(src)){
 const ids=name==='window'?idx:MeshoptSimplifier.simplify(new Uint32Array(idx),new Float32Array(v),3,3*(name==='ends'?1200:4400),.001)[0]
 const points=[],lookup=new Map(),tri=[]
 for(const k of ids){
  if(!lookup.has(k)){lookup.set(k,points.length/3);points.push(...v.slice(3*k,3*k+3))}
  tri.push(lookup.get(k))
 }
 out[name]={v:points,idx:tri}
 console.log(name,tri.length/3,...[0,1,2].map(j=>{const a=points.filter((_,i)=>i%3===j);return [Math.min(...a),Math.max(...a)]}))
}
writeFileSync(new URL('li01.json',import.meta.url),JSON.stringify(out))
