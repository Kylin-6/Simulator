const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../frontend/src/liveSnapshot.ts'),'utf8');
const code=ts.transpileModule(source,{fileName:'liveSnapshot.ts',compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX
}}).outputText;
const scope={exports:{},atob,require:id=>id==='react'?require('react'):{}};
vm.runInNewContext(code,scope);
const {liveSnapshotFeed}=scope.exports;
test('worker snapshots keep an isolated delta baseline and discard late messages after close',()=>{
  let socket,worker,reconnect;
  const states=[],connections=[];
  scope.location={protocol:'http:',host:'localhost'};
  scope.window={setTimeout(fn){reconnect=fn;return 1;},clearTimeout(){}};
  scope.WebSocket=class {
    constructor(){socket=this;}
    close(){this.onclose({code:1000});}
    send(){}
  };
  const workerCode=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../frontend/src/snapshot.worker.ts'),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  scope.exports.installSnapshotWorker(()=>{
    const self={postMessage(data){worker.onmessage({data:structuredClone(data)});}};
    vm.runInNewContext(workerCode,{exports:{},self,require:()=>scope.exports});
    return worker={postMessage(data){self.onmessage({data});},terminate(){this.stopped=true;}};
  });
  const stop=scope.exports.subscribeSnapshots('/api/drive/ws',s=>states.push(s),v=>connections.push(v),
    {hello:{},expired:()=>assert.fail()});
  const send=(type,state)=>socket.onmessage({data:JSON.stringify({type,state:{match_id:'match',...state}})});
  send('static',{frame:{court:{}}});
  send('snapshot',{busy:true,revision:1,frame:{tick:1,robots:[{x:3,hp:100}]}});
  states[0].frame.robots[0].x=7;
  send('snapshot',{busy:true,revision:2,base_revision:1,frame:{tick:2,robots:[{patch:{hp:90}}]}});
  assert.deepEqual(states[1].frame.robots,[{x:3,hp:90}]);
  assert.equal(states[0].frame.court,states[1].frame.court);
  send('snapshot',{busy:true,revision:4,base_revision:3,frame:{tick:4}});
  assert.equal(worker.stopped,true);
  worker.onmessage({data:{type:'snapshot',state:states[1]}});
  assert.equal(states.length,2);
  assert.deepEqual(connections,[true,false]);
  reconnect();
  worker.onerror({preventDefault(){}});
  assert.equal(worker.stopped,true);
  reconnect();
  send('snapshot',{busy:true,revision:5,frame:{tick:5,court:{},robots:[]}});
  assert.equal(states.at(-1).revision,5);
  stop();
});
test('local worker reuses unchanged metadata without skipping ticks or crossing a match or reconnect',()=>{
  const workerCode=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../frontend/src/snapshot.worker.ts'),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  let socket,reconnect;
  const sent=[],accepted=[];
  scope.location={protocol:'http:',host:'localhost'};
  scope.window={setTimeout(fn){reconnect=fn;return 1;},clearTimeout(){}};
  scope.WebSocket=class {constructor(){socket=this;}close(){this.onclose({code:1000});}};
  scope.exports.installSnapshotWorker(()=>{
    const self={postMessage(message){sent.push(structuredClone(message));worker.onmessage({data:structuredClone(message)});}};
    vm.runInNewContext(workerCode,{exports:{},self,require:()=>scope.exports});
    const worker={postMessage(data){self.onmessage({data});},terminate(){}};
    return worker;
  });
  const stop=scope.exports.subscribeSnapshots('/api/drive/ws',state=>accepted.push(state),()=>{});
  const metadata={driver:{spectate:true},teams:{red:{name:'A'},blue:{name:'B'}}};
  const feed=(tick,meta,match_id='a')=>socket.onmessage({data:JSON.stringify({
    type:'snapshot',state:{match_id,metadata:meta,frame:{court:{},tick,robots:[{x:tick}]}}
  })});
  feed(1,metadata);feed(2,metadata);
  assert.equal(sent[1].reuseMetadata,true);
  assert.equal(sent[1].state.metadata,null);
  assert.equal(accepted[1].metadata,accepted[0].metadata);
  metadata.teams.blue.name='C';
  feed(3,metadata);feed(4,null);feed(5,metadata);feed(6,metadata,'b');
  assert.equal(accepted[2].metadata.teams.blue.name,'C');
  assert.equal(accepted[0].metadata.teams.blue.name,'B');
  assert.equal(accepted[3].metadata,null);
  assert.notEqual(accepted[4].metadata,accepted[2].metadata);
  assert.notEqual(accepted[5].metadata,accepted[4].metadata);
  socket.close();reconnect();feed(7,metadata,'b');
  assert.notEqual(accepted[6].metadata,accepted[5].metadata);
  assert.deepEqual(accepted.map(s=>s.frame.robots[0].x),[1,2,3,4,5,6,7]);
  stop();
});

test('local drive opts into flow control and acknowledges only pre-match frames',()=>{
  const local={exports:{},require:scope.require,location:{protocol:'http:',host:'localhost'},
    window:{clearTimeout(){},setTimeout(){}}};
  const sent=[];
  let socket;
  local.WebSocket=class {
    static OPEN=1;
    readyState=1;
    constructor(){socket=this;}
    send(data){sent.push(JSON.parse(data));}
    close(){}
  };
  vm.runInNewContext(code,local);
  const stop=local.exports.subscribeSnapshots('/api/drive/ws',()=>{},()=>{});
  socket.onopen();
  for(const [revision,prematch] of [[1,{stage:'self_check'}],[2,{stage:'countdown'}],[3,null]]){
    socket.onmessage({data:JSON.stringify({type:'snapshot',state:{
      match_id:'local',busy:true,revision,prematch,frame:{court:{}}
    }})});
  }
  assert.deepEqual(sent,[{flow:true},1,2]);
  stop();
});

test('only passive handset updates enter the interruptible render path',()=>{
  let next;
  const commits=[];
  scope.document={hidden:false};
  scope.window={requestAnimationFrame(fn){next=fn;return 1;},cancelAnimationFrame(){next=undefined;}};
  const hud=scope.exports.mobileSnapshotView(s=>commits.push('now'+s.frame.tick),s=>commits.push('passive'+s.frame.tick));
  const state=tick=>({busy:true,frame:{status:'running',tick}});
  hud.push(state(1),[]);next(1);
  hud.push(state(2),[]);hud.push(state(3),[],true);next(50);
  hud.push({...state(4),paused:true},[]);
  assert.deepEqual(commits,['passive1','now3','now4']);
});

test('mobile HUD coalesces a burst but preserves hits and bypasses the queue for controls',()=>{
  let seq=0;
  const frames=new Map(),states=[];
  scope.document={hidden:false};
  scope.window={
    requestAnimationFrame(fn){frames.set(++seq,fn);return seq;},
    cancelAnimationFrame(id){frames.delete(id);}
  };
  const hud=scope.exports.mobileSnapshotView(s=>states.push(s.frame.tick));
  const push=(tick,events=[],extra={})=>hud.push({busy:true,frame:{tick,status:'running'},...extra},events);
  push(1,[{type:'hit'}]);push(2);
  assert.deepEqual(Array.from(push(3,[{type:'destroy'}]),e=>e.type),['hit','destroy']);
  assert.equal(frames.size,1);
  for(const fn of frames.values())fn(0);
  frames.clear();
  assert.deepEqual(states,[3]);
  assert.deepEqual(push(4),[]);
  push(5,[],{paused:true});
  assert.equal(frames.size,0);
  push(6,[],{prematch:{sample:1}});
  push(7);hud.cancel();
  push(8);push(9,[],{busy:false});
  assert.deepEqual(states,[3,5,6,9]);
  assert.equal(frames.size,0);
});

test('passive mobile panels commit at 10 Hz while controls and display frame effects are independent',()=>{
  let seq=0;
  const frames=new Map(),ticks=[];
  scope.document={hidden:false};
  scope.window={
    requestAnimationFrame(fn){frames.set(++seq,fn);return seq;},
    cancelAnimationFrame(id){frames.delete(id);}
  };
  const hud=scope.exports.mobileSnapshotView(s=>ticks.push(s.frame.tick));
  function paint(now){
    const batch=[...frames.values()];
    frames.clear();
    for(const fn of batch)fn(now);
  }
  function send(tick,urgent=false){
    const e=[{type:'hit',tick}];
    assert.equal(hud.push({busy:true,frame:{tick,status:'running'}},e,urgent),e);
  }
  for(let n=0;n<=20;n++){send(n);paint(50*n);}
  assert.deepEqual(ticks,[0,2,4,6,8,10,12,14,16,18,20]);
  send(21);paint(1050);
  send(22,true);
  assert.equal(ticks.at(-1),22);
  paint(1100);
  assert.equal(ticks.length,12);
  assert.equal(frames.size,0);
});

test('server pose fixture restores vectors, exact health and coordinates without mutating baseline',()=>{
  const before={robots:[{id:'red-1',hp:200,x:1,quaternion:[1,0,0,0]}]};
  const packet={robots:['AgELAADEEwADxBMAAA==',190]};
  const after=scope.exports.unpackPose(before,packet);
  assert.deepEqual(JSON.parse(JSON.stringify(after)),{robots:[{id:'red-1',hp:190,x:1.125,quaternion:[1,0,.125,0]}]});
  assert.equal(before.robots[0].x,1);
  assert.throws(()=>scope.exports.unpackPose(before,{robots:['AgELAA==',190]}));
});

function stream(){
  const marks=[];
  let feed={frame:null,generation:'initial',replay:false};
  const send=(tick,now,patch={},events=[])=>{
    const state={frame:{tick,dt:.05,status:'running'},match_id:'a',speed:1,paused:false,...patch};
    return feed=liveSnapshotFeed(feed,state,events,marks,now);
  };
  return {marks,send};
}

test('control echoes and reconnects retain the last distinct pose and its timestamp',()=>{
  const {marks,send}=stream();
  const first=send(10,100);
  const live=send(11,150,{},[{type:'hit'}]);
  for(const time of [155,167,180,194])assert.equal(send(11,time),live);
  assert.equal(live.events[0].type,'hit');
  const reconnected=send(11,195,{},[{type:'destroy'}]);
  assert.equal(reconnected.events[0].type,'destroy');
  assert.equal(reconnected.previous,first.frame);
  assert.equal(reconnected.received,150);
  assert.equal(marks.length,2);
  const skipped=send(13,250);
  assert.equal(skipped.previous,reconnected.frame);
  assert.equal(skipped.pace,50);
});

test('pause, speed changes, prematch and new matches start fresh pace windows',()=>{
  const {marks,send}=stream();
  assert.equal(send(0,0,{frame:{tick:0,dt:.05,status:'ready'}}).paused,true);
  assert.equal(marks.length,0);
  const first=send(1,100);
  send(2,150);
  const fast=send(2,175,{speed:2});
  assert.equal(fast.speed,2);
  assert.equal(fast.pace,25);
  assert.equal(fast.previous,first.frame);
  assert.equal(fast.received,150);
  assert.equal(send(2,200,{paused:true}).paused,true);
  assert.equal(marks.length,0);
  const resumed=send(2,5000);
  assert.equal(resumed.received,5000);
  assert.equal(resumed.previous,null);
  assert.equal(send(3,5050).previous,resumed.frame);
  assert.equal(send(4,5100).pace,50);
  const next=send(4,5200,{match_id:'b'});
  assert.equal(next.previous,null);
  assert.equal(next.received,5200);
  assert.equal(marks.length,1);
});
