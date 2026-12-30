// Run after building the offline engine. Check the same JSON boundary as engine.worker.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {default_lineup,slots,map}=require('../player/catalog.json').health.seasons['2027'];
const binary=fs.readFileSync('android/engine/target/wasm32-unknown-unknown/release/soul_mobile.wasm');
const wasm=new WebAssembly.Instance(new WebAssembly.Module(binary)).exports;
function run(data){
  const bytes=Buffer.from(JSON.stringify(data)),ptr=wasm.prepare(bytes.length);
  new Uint8Array(wasm.memory.buffer,ptr,bytes.length).set(bytes);
  const n=wasm.execute(),address=wasm.prepare(n);
  const result=JSON.parse(Buffer.from(wasm.memory.buffer,address,n).toString());
  assert.equal(result.error,undefined,result.error);
  return result;
}
const lineup=slots.map(slot=>({slot,model:default_lineup[slot]}));
const bots=Object.fromEntries(slots.map(slot=>[slot,'ai']));
const init={op:'init',map,duration:420,seed:42,lineups:{red:lineup,blue:lineup},
  modes:{red:{...bots,6:'player'},blue:bots},driver:{team:'red',slot:6},skins:{}};
const start=run(init);
assert.equal(Object.keys(start.uc_orders).length,8);
assert.equal(start.uc_orders['red-6'],undefined);
const step=commander=>run({op:'step',commands:{red:{},blue:{},player_drive:true,player_field:true,commander}});
for(const tactic of ['guard','push','pincer','auto']){
  const result=step([{team:'red',slot:6,request_id:tactic,action:{tactic}}]);
  assert.ok(result.events.some(e=>e.type==='commander_applied'&&e.kind==='tactic'&&e.mode===tactic));
  const {uc_orders:orders,rune_goals}=step([]);
  const jobs=[orders['red-3'].job,orders['red-4'].job];
  if(tactic==='guard'){
    // The free sentry starts on the rune. An infantry takes the vacant guard post.
    assert.ok(rune_goals['red-7']);
    assert.deepEqual(jobs.sort(),['capture','screen']);
    assert.equal(orders['red-1'].job,'recover_post');
  }
  if(tactic==='push')assert.ok(jobs.includes('push'));
  console.log(tactic,jobs);
}
assert.deepEqual(run(init).uc_orders,start.uc_orders);

// Bun can load the actual TypeScript worker. Run a minute with four requests,
// checking the public frame separately from the internal planning boundary.
async function exerciseWorker(){
  let frame;
  globalThis.self={postMessage:data=>{
    assert.ok(!data.error,data.error);
    assert.ok(!('uc_orders' in data));
    frame=data;
  }};
  globalThis.fetch=async url=>{
    assert.ok(url.endsWith('soul_mobile.wasm'));
    return new Response(binary);
  };
  await import('../frontend/src/mobile/engine.worker.ts');
  await self.onmessage({data:init});
  const events={},receipts=[],sequence=['guard','push','pincer','auto'];
  for(let tick=0;tick<1200;tick++){
    const commands={red:{},blue:{},player_drive:true};
    if(!tick)Object.assign(commands,{player_field:true,player_pickup_lift:true,step_base_armor:true,player_armor:'red'});
    if(tick%300===0)commands.commander=[{team:'red',slot:6,request_id:'team-'+tick,action:{tactic:sequence[tick/300]}}];
    await self.onmessage({data:{op:'step',commands}});
    assert.equal(frame.tick,tick+1);
    for(const e of frame.events){
      events[e.type]=(events[e.type]||0)+1;
      if(e.kind!=='tactic')continue;
      assert.equal(e.type,'commander_applied');
      assert.equal(e.team,'red');
      receipts.push([e.request_id,e.mode]);
    }
  }
  console.log(frame.time,events,receipts);
  assert.deepEqual(receipts,sequence.map((mode,i)=>['team-'+(300*i),mode]));
  assert.ok(events.hit>0);
  assert.ok(events.terrain_buff>0);
}
if(process.argv.includes('--worker'))exerciseWorker().catch(e=>{console.error(e);process.exitCode=1});
