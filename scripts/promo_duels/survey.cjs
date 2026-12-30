const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createInterface}=require('node:readline'),{spawn}=require('node:child_process')
require('./work.cjs')
const low=pid=>os.setPriority(pid,os.constants.priority.PRIORITY_BELOW_NORMAL)
low(process.pid)
const jobs={}
for(let k=781;k<=788;k++)jobs['s'+k]=[k,[2711,2735,2736,2761,2775],[2712,2733,2734,2761,2771],48]
const slots=[1,3,4,6,7],lineup=a=>a.map((model,i)=>({model,slot:slots[i]}))
async function record(input){
 const [take,to]=input.split(':')
 const [seed,red,blue,span]=jobs[take]
 const out='rush/'+(to?take+'to'+to:take)
 const dest=path.resolve('../../simulation/target/release/rmuc-sim.exe')
 if(fs.existsSync(out+'/result.json'))return
 fs.mkdirSync(out,{recursive:true})
 const sim=spawn(dest,[],{windowsHide:true,stdio:['pipe','pipe','inherit']})
 low(sim.pid)
 try{
 const iter=createInterface({input:sim.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]()
 async function next(){const {value,done}=await iter.next();if(done)throw Error('no frame');const f=JSON.parse(value);if(f.error)throw Error(f.error);return f}
 async function call(op,p){sim.stdin.write(JSON.stringify({op,...p})+'\n');return next()}
 const params={map:'rmuc2027',seed,player_terrain:true,duration:420,lineups:{red:lineup(red),blue:lineup(blue)}}
 const init=await call('init',params)
 const save=(id,d)=>fs.writeFileSync(out+'/'+id+'.json',JSON.stringify(d))
 save('init',init)
 const orders={red:{},blue:{}},seats=[]
 for(const r of init.robots){
  const {team,slot,role}=r;
  if(role==='aerial')orders[team][slot]={drones:Object.fromEntries(r.drones.map(d=>[d.index,{attack:true}]))}
  else seats.push({team,slot,kind:role==='heavy'?'heavy':'ground'})
 }
 const setup={interval:2,seats,orders}
 await call('builtin_setup',setup)
 let frame=init,buf=[],part=0;const counts={},events=[],poses=[]
 const flush=()=>{if(buf.length){save(part,buf);part++;buf=[];save('events',events);save('poses',poses)}}
 const start=Date.now()
 while(frame.status!=='finished'&&frame.time<Math.min(420,Number(to||span))){
 const commands={red:{},blue:{},...(!frame.tick?{player_drive:true,player_field:true,player_pickup_lift:true,step_base_armor:true}:{})}
 frame=await call('builtin_step',{commands,manual:{red:{},blue:{}},patrols:[]})
 await next()
 if(frame.tick===1){console.log(take,frame.dt,frame.engine,frame.engine_hash,frame.rules_hash);save('first',frame)}
 buf.push(frame)
 poses.push([frame.time,frame.robots.filter(r=>r.role!=='aerial').map(r=>[r.id,r.x,r.y,r.z,r.aim,r.hp,r.alive,r.grounded])])
 for(const e of frame.events){counts[e.type]=(counts[e.type]||0)+1;events.push([frame.time,e])}
 if(buf.length===100){flush();console.log(take,frame.time,Math.round((Date.now()-start)/100)/10,counts.shot,counts.hit,counts.destroy)}
 }
 flush();save('result',{params,setup,time:frame.time,reason:frame.reason,winner:frame.winner,teams:frame.teams,counts})
 console.log('recorded',take,frame.time,frame.reason,frame.winner)
 }finally{sim.kill()}
}
;(async()=>{for(const id of (process.argv.length>2?process.argv.slice(2):Object.keys(jobs))){if(fs.existsSync('pause'))break;await record(id)}})().catch(e=>{console.error(e);process.exitCode=1})
