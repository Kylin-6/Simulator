import fs from 'node:fs'
import {ray,load} from './sight.mjs'
const ed=load('duels.json')
let last=null
const cache=new Map()
const folder=run=>'rush/'+run+'/'
function get(run,index){
 const file=folder(run)+index+'.json'
 if(!cache.has(file)){
  if(cache.size>5)cache.delete(cache.keys().next().value)
  cache.set(file,load(file))
 }
 return cache.get(file)
}
const round=x=>Math.round(x*1000)/1000
const all=[]
for(const s of ed){
 if(!['cast','film','fpv'].includes(s.kind)||!s.speed||s.name==='outro') continue
 const run=s.run||'main',path=folder(run),init=load(path+'init.json')
 const ev=load(path+'events.json').map(q=>q[1])
 const a=s.at,b=a+s.speed*s.n/60
 const info={name:s.name,cut:[s.start,s.end],run,source:[round(a),round(b)],id:s.id,destructions:ev.filter(e=>e.type==='destroy'&&e.time>=a&&e.time<b).map(e=>[e.id,e.killer,e.robot,round(e.time)])}
 if(last&&last.run===run&&last.source[1]>a+.04)info.backwards=round(last.source[1]-a)
 let dead=0,off=0,blocked=0,air=0,jumps=[],blockedTimes=[]
 for(let i=0;i<s.n;i++){
  const t=s.at+i/60*s.speed,n=Math.max(1,Math.ceil(t/init.dt-1e-7))
  const f=get(run,Math.floor((n-1)/100))[(n-1)%100]
  const prev=get(run,Math.floor((Math.max(n-1,1)-1)/100))[(Math.max(n-1,1)-1)%100]
  const r=s.id?f.robots.find(x=>x.id===s.id)||f.robots.flatMap(x=>x.drones||[]).find(q=>q.id===s.id):null
  if(s.id&&!r)throw Error(s.name)
  if(r?.alive===false)dead++
  if(r?.grounded===false&&r?.role!=='aerial'&&!s.id.includes('-d'))air++
  if(i%3===0||Math.floor((t+.0166)/init.dt)!==Math.floor(t/init.dt)){
   for(let j=0;j<f.robots.length;j++){
    const q=f.robots[j],p=prev.robots[j]
    if(Math.hypot(q.x-p.x,q.y-p.y)>1&&!jumps.some(z=>z[0]===q.id&&z[1]===f.time))jumps.push([q.id,f.time])
   }
  }
  if(s.kind==='fpv') continue
  const p=i/(s.n-1),ease=s.ease??.44,u=(1-ease)*p+ease*p*p*(3-2*p)
  const val=x=>!Array.isArray(x)?x:x.length===2?(1-u)*x[0]+u*x[1]:(1-u)**2*x[0]+2*u*(1-u)*x[1]+u*u*x[2]
  const add=(a,b)=>a.map((x,j)=>x+b[j])
  const anchor=s.dart?f.darts[s.dart].flights[0].position:s.look?s.look.map(val):[r.x,r.y,r.z]
  if(s.pair){const q=f.robots.find(x=>x.id===s.pair),alpha=val(s.mix??.5);[q.x,q.y,q.z].forEach((x,j)=>anchor[j]+=(x-anchor[j])*alpha)}
  const angle=val(s.angle)*Math.PI/180
  const eye=s.eye?s.eye.map(val):s.offset?add(anchor,s.offset.map(val)):add(anchor,[Math.cos(angle)*val(s.r),Math.sin(angle)*val(s.r),val(s.h)])
  const look=add(anchor,(s.aim??[0,0,.17]).map(val))
  if(![...eye,...look].every(Number.isFinite))throw Error(s.name)
  if(eye[0]<0||eye[0]>init.court.width||eye[1]<0||eye[1]>init.court.height)off++
  const oc=ray(eye,look,.13)
  if(oc!==false){blocked++;blockedTimes.push(round(s.start+i/60))}
 }
 Object.assign(info,{dead,air,blocked,off,n:s.n,blockedTimes:[blockedTimes[0],blockedTimes.at(-1)],jumps})
 if(dead||air||blocked||jumps.length||info.backwards)console.log(info.name,info.cut[0],s.n,'dead',dead,'air',air,'blocked',blocked,JSON.stringify(info.blockedTimes),'jumps',JSON.stringify(jumps),'back',info.backwards||'-')
 all.push(info);last=info
}
fs.writeFileSync('scan.json',JSON.stringify(all,null,1))
