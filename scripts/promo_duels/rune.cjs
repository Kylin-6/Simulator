const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createInterface}=require('node:readline'),{spawn}=require('node:child_process')
require('./work.cjs')
const low=pid=>os.setPriority(pid,os.constants.priority.PRIORITY_BELOW_NORMAL)
low(process.pid)
async function record(){
 const seed=42
 const out='rush/rune'
 const dest=path.resolve('../../simulation/target/release/rmuc-sim.exe')
 if(fs.existsSync(out+'/result.json'))return
 fs.mkdirSync(out,{recursive:true})
 const sim=spawn(dest,[],{windowsHide:true,stdio:['pipe','pipe','inherit']})
 low(sim.pid)
 try{
 const iter=createInterface({input:sim.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]()
 async function next(){const {value,done}=await iter.next();if(done)throw Error('no frame');const f=JSON.parse(value);if(f.error)throw Error(f.error);return f}
 async function call(op,p){sim.stdin.write(JSON.stringify({op,...p})+'\n');return next()}
 const params={map:'rmuc2027',seed,player_terrain:true,duration:420}
 const init=await call('init',params)
 const save=(id,d)=>fs.writeFileSync(out+'/'+id+'.json',JSON.stringify(d))
 const frames=[],events=[]
 let f=init,lock,lockedSince
 while(f.time<9){
  const r=f.runes.red,robot=f.robots.find(q=>q.id==='red-7')
  const cmd={}
  if(f.tick===24)cmd.rune_start=true
  if(r.status==='activating'){
   if(lock?.hit_deadline!==r.hit_deadline||f.time-lockedSince>=1.1){
    lock={arm:r.lit[0],hit_deadline:r.hit_deadline,pair_deadline:r.pair_deadline,last_shot_time:robot.last_shot_time}
    lockedSince=f.time
   }
   cmd.rune_target=lock
   cmd.fire=f.time-lockedSince>=.39
  }
  const commands={red:{7:cmd},blue:{},...(!f.tick?{player_drive:true,player_field:true,player_pickup_lift:true,step_base_armor:true}:{})}
  f=await call('step',{commands,static:false})
  frames.push(f)
  for(const e of f.events){
   if(e.type.startsWith('rune')||e.type==='shot')console.log(e.time,e.type,e.arm,e.valid,e.ring,e.robot)
   events.push([f.time,e])
  }
 }
 const event=events.find(([,e])=>e.type==='rune_activated')
 if(!event)throw Error('activation missing')
 console.log(event)
 save('init',init)
 save('events',events)
 for(let i=0;i<frames.length;i+=100)save(i/100,frames.slice(i,i+100))
 save('result',{params,event})
 }finally{sim.kill()}
}
record().catch(e=>{console.error(e);process.exitCode=1})
