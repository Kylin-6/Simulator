const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const assert=require('node:assert/strict');
const path=require('node:path');
const ext=process.platform==='win32'?'.exe':'';
const exe=path.resolve('simulation/target/release/rmuc-sim'+ext);
const engine=spawn(exe,[],{windowsHide:true,stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:engine.stdout})[Symbol.asyncIterator]();
async function read(){
  const {value,done}=await lines.next();
  assert(!done,'simulation closed before the end of the game');
  const reply=JSON.parse(value);
  if(reply.error)throw Error(reply.error);
  return reply;
}
async function request(body){
  engine.stdin.write(JSON.stringify(body)+'\n');
  return read();
}
async function match(){
  const map='rmul2027',duration=300;
  let f=await request({op:'init',seed:42,map,duration,player_terrain:true});
  assert.equal(f.court.name,map);
  for(const side of ['red','blue']){
    assert.equal(f.teams[side].control,600);
    assert.deepEqual(f.robots.filter(r=>r.team===side).map(r=>r.slot),[1,3,7]);
  }
  const seats=f.robots.map(({team,slot,role})=>({team,slot,kind:role==='heavy'?'heavy':'ground'}));
  await request({op:'builtin_setup',interval:2,orders:{red:{},blue:{}},seats});
  const events={},captures=new Set(),shots=new Set();
  const step={op:'builtin_step',commands:{red:{},blue:{},player_drive:true,player_field:true},manual:{},patrols:[]};
  for(let i=1;i<=6000;i++){
    f=await request(step);
    await read(); // the other line contains the orders applied to this tick
    assert.equal(f.tick,i);
    assert.equal(f.robots.length,6);
    for(const ev of f.events)events[ev.type]=(events[ev.type]||0)+1;
    for(const [key,z] of Object.entries(f.zones))if(z.owner)captures.add(key);
    for(const r of f.robots)if(r.last_shot_time>=0)shots.add(r.id);
    if(f.status==='finished')break;
  }
  const red=f.teams.red.control,blue=f.teams.blue.control;
  console.log(JSON.stringify({time:f.time,red,blue,reason:f.reason,winner:f.winner,events,shots:[...shots],captures:[...captures]}));
  assert.equal(f.status,'finished');
  assert(f.time===duration||Math.min(red,blue)===0);
  if(red!==blue)assert.equal(f.winner,red>blue?'red':'blue');
  assert.equal(events.finish,1);
  assert.equal(shots.size,6);
  assert.equal(events.launcher_installed,2);
  assert(events.respawn>0);
  for(const zone of ['central','red_highland','blue_highland'])assert(captures.has(zone),zone);
}
match().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>engine.kill());
