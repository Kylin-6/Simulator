require('./work.cjs')
const fs=require('node:fs')
const shots=require('./duels.cjs')
let start=0
for(const s of shots){s.start=start;s.end=start+=s.n/60}
fs.writeFileSync('duels.json',JSON.stringify(shots,null,1))
for (const run of new Set(shots.map(s=>s.run))){
 const group=shots.filter(s=>s.run===run)
 const id=run.split('to')[0], origin=group[0].at
 let n=0
 for(const q of group){
  if(Math.abs(q.at-origin-n/60)>.000001)throw Error('gap: '+q.name)
  n+=q.n
 }
 if(n!==480)throw Error('length: '+id)
 const events=[],cues=[],last={}
 for(const [,e] of JSON.parse(fs.readFileSync('rush/'+run+'/events.json'))){
  const at=+(e.time-origin).toFixed(9)
  if(at<0||at>=8||!['shot','hit','destroy'].includes(e.type))continue
  const s=group.find(s=>e.time>=s.at&&e.time<s.at+s.n/60)
  const key=e.type==='shot'&&e.role==='heavy'?'heavy':e.type
  const c={at,frame:Math.min(479,Math.round(at*60)),key,name:s.name,run,raw:e}
  events.push(c)
  const near=s.id?[e.source,e.killer,e.robot].includes(s.id):Math.hypot(e.x-(Array.isArray(s.look[0])?s.look[0][0]:s.look[0]),e.y-(Array.isArray(s.look[1])?s.look[1][0]:s.look[1]))<5
  if(!near||at-(last[key]??-1)<({shot:.21,hit:.25,destroy:.5,heavy:.34})[key])continue
  last[key]=at
  cues.push([at,key,s.name])
 }
 console.log(id,origin,cues.length,events.filter(c=>c.key==='destroy').map(c=>[c.at,c.frame,c.raw.killer,c.raw.robot]))
 fs.writeFileSync('out/'+id+'.events.json',JSON.stringify(events,null,1))
 fs.writeFileSync('out/'+id+'.cues.json',JSON.stringify(cues))
 fs.writeFileSync('out/'+id+'.txt',group.map(q=>'file '+q.name+'.mkv\nduration '+(q.n/60).toFixed(9)).join('\n')+'\n')
}
