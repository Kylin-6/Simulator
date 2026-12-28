require('./work.cjs')
const fs=require('node:fs'),path=require('node:path')
const original=path.resolve('../soul-crossplay/sprint/source/build/soul-crossplay/rush/main')
const run='dual42'
const read=name=>JSON.parse(fs.readFileSync(path.join(original,name),'utf8'))
const events=read('events.json').filter(([t,e])=>e.team==='red'&&e.difficulty===4&&['assembly_start','assembly_success'].includes(e.type))
if(events.length!==2||events[1][1].time!==206.7||events[1][1].income_per_10s!==120)throw Error('check replay')
const origin=200.8
const shots=require('./duels.cjs')
shots.length=0
const add=(name,t,d,angle,r,h,aim,fov)=>shots.push({run,kind:'film',name,id:'red-1',at:t,n:Math.round(d*60),speed:1,blur:3,halo:1.1,ease:.22,angle,r,h,aim,fov})
add('dualA',origin,2.3,[-63,-44],[1.86,1.53],[1.12,.85],[.18,.25,.62],47)
add('dualB',203.1,2.5,[-129,-156],[1.68,1.35],[1.6,1.35],[.18,.25,.65],48)
add('dualC',205.6,3.2,[-121,-91],[2.15,2.26],[1.67,1.08],[0,0,.54],44)
const base=path.join('rush',run)
fs.mkdirSync(base,{recursive:true})
const {dt}=read('init.json')
function supply(file){
 const dest=path.join(base,file)
 if(!fs.existsSync(dest))fs.copyFileSync(path.join(original,file),dest,fs.constants.COPYFILE_EXCL)
}
supply('init.json')
let confirmed=false
for(let j=Math.floor((origin-.5)/dt/100);j<=Math.floor((origin+8+.12)/dt/100);j++){
 const file=j+'.json'
 supply(file)
 for(const frame of JSON.parse(fs.readFileSync(path.join(base,file),'utf8'))){
  if(frame.time<origin||frame.time>=origin+8)continue
  const robot=frame.robots.find(r=>r.id==='red-1')
  if(frame.seed!==42||!robot.alive||!robot.grounded||robot.arm_count!==2)throw Error('check red-1 at '+frame.time)
  if(frame.time<=events[1][1].time&&(robot.arm_mode!=='assembly'||robot.arm2_mode!=='assembly'))throw Error('check arm action')
  if(frame.events.some(e=>e.id===events[1][1].id&&e.type==='assembly_success'))confirmed=true
 }
}
if(!confirmed)throw Error('assembly event absent from render input')
fs.writeFileSync('out/dual.events.json',JSON.stringify({origin,shots,events},null,2))
fs.writeFileSync('out/dual.txt',shots.map(s=>"file '"+s.name+".mkv'").join('\n')+'\n')
require('./shoot.cjs')
