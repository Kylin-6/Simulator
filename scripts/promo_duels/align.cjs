require('./work.cjs')
const fs=require('node:fs')
const rune=process.argv.includes('--rune')
const shots=rune?require('./rune_shots.cjs'):require('./duels.cjs')
let start=0
for(const s of shots){s.start=start;s.end=start+=s.n/60}
fs.writeFileSync(rune?'rune.json':'duels.json',JSON.stringify(shots,null,1))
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
  if(at<0||at>=8||!['shot','hit','destroy','rune_hit','rune_activated','rune_start'].includes(e.type))continue
  const s=group.find(s=>e.time>=s.at&&e.time<s.at+s.n/60)
  const key=e.type==='rune_hit'?'hit':e.type==='shot'&&e.role==='heavy'?'heavy':e.type
  const c={at,frame:Math.min(479,Math.round(at*60)),key,name:s.name,run,raw:e}
  events.push(c)
  if(key==='rune_start')continue
  const near=rune?true:s.id?[e.source,e.killer,e.robot].includes(s.id):Math.hypot(e.x-(Array.isArray(s.look[0])?s.look[0][0]:s.look[0]),e.y-(Array.isArray(s.look[1])?s.look[1][0]:s.look[1]))<5
  if(!near||at-(last[key]??-1)<({shot:.21,hit:.25,destroy:.5,heavy:.34})[key])continue
  last[key]=at
  cues.push([at,key,s.name])
 }
 if(rune){
  const valid=events.filter(c=>c.raw.type==='rune_hit'&&c.raw.valid&&c.raw.robot==='red-7')
  const active=events.find(c=>c.key==='rune_activated'&&c.raw.team==='red')
  if(!active||new Set(valid.map(c=>c.raw.arm)).size!==5||active.name!=='runeActive')throw Error('rune timing mismatch')
 }
 console.log(id,origin,cues.length,events.filter(c=>c.key==='destroy').map(c=>[c.at,c.frame,c.raw.killer,c.raw.robot]))
 fs.writeFileSync('out/'+id+'.events.json',JSON.stringify(events,null,1))
 fs.writeFileSync('out/'+id+'.cues.json',JSON.stringify(cues))
 fs.writeFileSync('out/'+id+'.txt',group.map(q=>'file '+q.name+'.mkv\nduration '+(q.n/60).toFixed(9)).join('\n')+'\n')
}
