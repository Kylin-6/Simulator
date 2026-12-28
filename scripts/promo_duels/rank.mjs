import fs from 'node:fs'
import {ray,poseAt,load} from './sight.mjs'
const r2=x=>Math.round(x*100)/100
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const point=(r,h=.21)=>[r[1],r[2],r[3]+h]
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2]
const stats=[]
const midMatch=process.argv.includes('--mid')
function inspect(id){
 const path='rush/'+id+'/'
 const poses=load(path+'poses.json'),events=load(path+'events.json').map(q=>q[1])
 const attacks=[]
 for(const e of events){
  if(!['hit','shot','destroy'].includes(e.type))continue
  const group=poseAt(poses,e.time),source=e.type==='shot'?e.robot:e.type==='hit'?e.source:e.killer
  const shooter=group.find(r=>r[0]===source)
  if(!shooter)continue
  let victim=e.type==='shot'?null:group.find(r=>r[0]===e.robot)
  const t=e.time,a=e.type==='shot'?[e.x,e.y,e.z]:point(shooter,.27)
  if(!victim&&e.type==='shot'){
   let best=1e6
   for(const q of group){
    if(!q[6]||q[0].startsWith(e.team))continue
    const b=point(q),d=dist(a,b),perp=Math.abs(Math.atan2(Math.sin(e.angle-Math.atan2(b[1]-a[1],b[0]-a[0])),Math.cos(e.angle-Math.atan2(b[1]-a[1],b[0]-a[0]))))*d
    const err=Math.abs(a[2]+d*Math.tan(e.pitch)-b[2])
    if(perp>.48||d>8.2||err>.61)continue
    const cost=perp+.16*err+.006*d
    if(cost>=best||ray(a,b,.12)!==false)continue
    best=cost;victim=q
   }
  }
  if(!victim)continue
  const b=point(victim),d=dist(a,b)
  if(d>8.2)continue
  attacks.push({source,target:victim[0],team:e.team==='red'?0:1,t,a,b,d,center:mid(a,b),k:e.type,damage:e.damage})
 }
 fs.writeFileSync(path+'direct.json',JSON.stringify(attacks))
 const list=[]
 const centers=[]
 for(const q of attacks){
  if(q.k!=='hit')continue
  if(!centers.some(o=>dist(o,q.center)<.88))centers.push(q.center)
 }
 for(const len of (midMatch?[8]:[4,6.4,8])){
  for(let i=midMatch?49:4;i+len<poses.at(-1)[0]-.28;i+=.25){
   const clip=attacks.filter(q=>q.t>=i&&q.t<i+len)
   if(clip.length<10)continue
   for(const xy of centers){
    const zone=clip.filter(q=>Math.max(dist(q.a,xy),dist(q.b,xy))<=4.65)
    if(zone.length<10)continue
    const shots=[0,0],hits=[0,0],actors=[new Set(),new Set()],damage=[0,0],kills=[],streams=[new Set(),new Set()],active=[new Set(),new Set()]
    for(const q of zone){
     const j=q.team
     if(q.k==='shot'){
      shots[j]++
      actors[j].add(q.source)
      active[j].add(Math.floor((q.t-i)*2))
     }else if(q.k==='hit'){
      hits[j]++;damage[j]+=q.damage;streams[j].add(q.source+'>'+q.target)
     }else kills.push({at:r2(q.t),by:q.source,on:q.target})
    }
    const mb=Math.min(...hits),ms=Math.min(...shots)
    if(mb<1||ms<3)continue
    const overlap=[...active[0]].filter(k=>active[1].has(k)).length
    if(!overlap)continue
    const nactors=actors[0].size+actors[1].size,total=shots[0]+shots[1],targeted=streams[0].size+streams[1].size
    const x=zone.flatMap(q=>[q.a[0],q.b[0]]),y=zone.flatMap(q=>[q.a[1],q.b[1]])
    const bbox=[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]
    const span=Math.hypot(bbox[2]-bbox[0],bbox[3]-bbox[1])
    const duel=Array.from(streams[0]).filter(p=>streams[1].has(p.split('>').reverse().join('>')))
    const reversal=(new Set(kills.map(q=>q.by.split('-')[0]))).size===2
    const score=(ms*.84+mb*2+hits[0]+hits[1]+total*.11+overlap*6+targeted*3+Math.min(kills.length,3)*11+14*reversal+5*duel.length+Math.min(actors[0].size,actors[1].size)*9+nactors*3)/(len**.49*(1+.023*span))
    list.push({id,t:i,end:r2(i+len),score:r2(score),shots,hits,damage,actors:actors.map(x=>Array.from(x)),overlap,duel,kills,bbox:bbox.map(r2),xy:mid(bbox,bbox.slice(2)).map(r2)})
   }
  }
 }
 list.sort((a,b)=>b.score-a.score)
 const best=[]
 for(const q of list){
  if(best.some(k=>Math.min(k.end,q.end)-Math.max(k.t,q.t)>1&&dist(k.xy,q.xy)<5))continue
  best.push(q)
  if(best.length===15)break
 }
 fs.writeFileSync(path+'best.json',JSON.stringify(best,null,1))
 const counts=load(path+'result.json').counts
 console.log(id,poses.at(-1)[0],counts.shot,counts.hit,counts.destroy,'top',JSON.stringify(best[0]))
 stats.push(...best)
}
for(const id of fs.readdirSync('rush'))if(id!=='rune'&&id.endsWith('to168')===midMatch&&fs.existsSync('rush/'+id+'/result.json'))inspect(id)
stats.sort((a,b)=>b.score-a.score)
fs.writeFileSync(midMatch?'mid.json':'battles.json',JSON.stringify(stats,null,1))
