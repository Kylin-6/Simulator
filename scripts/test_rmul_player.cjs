// Desktop and room protocol, including replay reconstruction. Run after building
// artinx-player, the frontend and the matching simulation CLI.
const {spawn,execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const scratch=require('./test_directory.cjs');
const ext=process.platform==='win32'?'.exe':'';
const root=path.resolve(process.argv[2]||'.');
const exe=path.join(root,'player/target/release/artinx-player'+ext);
const verify=path.resolve('simulation/target/release/rmuc-sim'+ext);
const dist=path.join(root,'frontend/dist');
const map='rmul2027',lineup={1:2711,3:2733,7:2771};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function checkArmorMounts(frame){
  const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
  const {Vector3}=require('three');
  for(const [model,file] of [
    [2733,'robot-2733-spec2027.glb'],
    [2771,'rm27/robot-2771-spec2027.glb'],[2771,'rm27/robot-2771-three.glb'],
    [2773,'rm27/A234.glb'],
    [305,'rm27/balance.glb'],[305,'rm27/balance-three.glb'],
  ]){
    const robot=frame.robots.find(r=>r.model_slot===model);
    const data=fs.readFileSync(path.resolve('frontend/public/assets',file));
    const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
    for(const [face,mount] of [0,3,2,1].entries()){
      const {x,y,z}=scene.getObjectByName('ArmorMount_'+mount).getWorldPosition(new Vector3());
      const [a,b,c]=robot.armor_hit_centers_m[face];
      assert(Math.hypot(a-x,b-z,c-y)<1e-6,file+' face '+face);
    }
  }
}

async function test(lan,later=false){
  const cwd=scratch('rmul-player-');
  const child=spawn(exe,['--dist',dist,'--port','0',...(lan?['--lan']:[])],
    {cwd,windowsHide:true,env:{...process.env,RMUC_USER_DATA:cwd},stdio:['ignore','pipe','inherit']});
  const sockets=[];
  try{
    const url=await new Promise((resolve,reject)=>{
      child.once('exit',code=>reject(Error('exit '+code)));
      child.stdout.once('data',d=>resolve(String(d).trim().split(' ').pop()));
    });
    const api=async(route,body,status=200)=>{
      const r=await fetch(url+'api/'+route,body?{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
      }:{});
      const data=await r.json();
      assert.equal(r.status,status,route+' '+JSON.stringify(data).slice(0,200));
      return data;
    };
    assert.equal((await api('court-preview')).frame.court.name,'rmuc2027');
    const preview=(await api('court-preview?map='+map)).frame;
    assert.equal(preview.court.name,map);
    assert.deepEqual([preview.court.width,preview.court.height],[12,8]);
    assert.equal(preview.robots.length,6);
    const players=[];
    if(lan){
      const red={name:'红方',map,team:'red',model:2733,slot:3};
      const sentry=await api('lan/join',{...red,slot:7,model:2771});
      assert.equal(sentry.you.slot,7);
      await api('lan/leave',{player_id:sentry.player_id});
      const owner=await api('lan/join',red);
      assert.equal(owner.map,map);
      await api('lan/join',{...red,team:'blue',map:'rmuc2027'},409);
      const blue=await api('lan/join',{name:'蓝方',map,team:'blue',model:2712,slot:1});
      for(const p of [owner,blue]){
        const {player_id,you:{team,slot}}=p;
        players.push({player_id,team,slot,sequence:0});
        await api('lan/ready',{player_id,ready:true});
      }
      const start=await api('lan/start',{player_id:owner.player_id});
      for(const p of players)p.match_id=start.match.match_id;
    }else{
      const request={season:'2027',map,team:'red',slot:3,lineup};
      for(const change of [{slot:4},{map:'unknown'},{modes:{blue:{1:'off',3:'off'}}},
        {lineup:{...lineup,3:2712}},{modes:{blue:{7:'player'}}}])
        await api('drive/start',{...request,...change},409);
      const series={format:'bo3',rounds:['red'],suspended:{red:[1],blue:[]},
        banned:{red:[7],blue:[3]}};
      for(const change of [{},{rounds:['blue','blue']},{format:'bo2',rounds:[null,null]},
        {format:'bo3',rounds:['other']}]){
        await api('drive/start',{...request,rmul_series:{...series,...change},
          ...(change.rounds?{modes:{red:{1:'off',7:'off'},blue:{3:'off'}}}:{})},409);
      }
      if(later){
        request.rmul_series=series;
        request.modes={red:{1:'off',7:'off'},blue:{3:'off'}};
      }else request.opponent_lineup={...lineup,3:305,7:2773};
      const {player_id,match_id}=await api('drive/start',request);
      players.push({player_id,match_id,team:'red',slot:3,sequence:0});
    }
    const views=players.map(p=>{
      const state={},ws=new WebSocket(url.replace('http:','ws:')+'api/drive/ws');
      sockets.push(ws);
      if(lan)ws.onopen=()=>ws.send(JSON.stringify({player_id:p.player_id,match_id:p.match_id}));
      ws.onmessage=e=>{
        const data=JSON.parse(e.data);
        if(data.type==='static')state.fixed=data.state.frame;
        if(data.type==='snapshot')state.live=data.state;
      };
      return state;
    });
    const wait=async fn=>{
      for(let i=0;i<500;i++){
        if(views.every(s=>s.live&&fn(s.live)))return;
        await delay(35);
      }
      throw Error('等待画面超时 '+JSON.stringify(views.map(s=>[s.live?.prematch,s.live?.frame?.tick,s.live?.error])));
    };
    const control=(command,who=players,props={})=>Promise.all(who.map(p=>api('drive/control',{
      player_id:p.player_id,match_id:p.match_id,sequence:++p.sequence,command,...props
    })));
    await wait(s=>s.prematch?.lineup);
    for(const {fixed,live} of views){
      assert.equal(fixed.court.name,map);
      assert.equal(live.metadata.map,map);
      assert.equal(live.prematch.duration,later?21.5:28.7);
      assert.equal(fixed.rulebook_rules.match.preparation_s,0);
      assert.equal(live.frame.duration,300);
      for(const side of ['red','blue']){
        assert.equal(live.frame.teams[side].control,600);
        assert.deepEqual(live.frame.robots.filter(r=>r.team===side).map(r=>r.slot),
          later?(side==='red'?[3]:[1,7]):[1,3,7]);
      }
    }
    await control('ready');
    const requester=players.at(-1);
    await api('drive/control',{...requester,sequence:++requester.sequence,command:'technical_pause'},409);
    if(lan){
      await control('skip_prematch',[players[0]]);
      await wait(s=>s.prematch?.remaining<28.5);
      assert(views.every(v=>v.live.prematch.lineup));
      await control('skip_prematch',[players[1]]);
    }else await control('skip_prematch');
    await wait(s=>s.prematch?.lineup===false);
    assert.equal(views[0].live.prematch.duration,15);
    assert.equal(views[0].live.prematch.profiles.infantry_chassis.power.hp,300);
    const p=players[0];
    await control('profile',[p],{profile:{chassis:'power',weapon:'burst'}});
    await control('confirm_profile');
    await wait(s=>s.prematch?.stage==='countdown');
    const action={move:[0,1],fire:false};
    await api('drive/input',{...p,sequence:++p.sequence,tick:0,countdown:views[0].live.prematch.sample,action},409);
    await wait(s=>s.frame.tick>=23);
    const pilot=()=>views[0].live.frame.robots.find(r=>r.id==='red-3');
    assert.equal(pilot().max_hp,300);
    assert.equal(pilot().max_heat,230);
    const before=pilot().y;
    await api('drive/input',{...p,sequence:++p.sequence,tick:views[0].live.frame.tick,
      action:{...action,buy_ammo:{amount:10,remote:false}}});
    await wait(s=>s.frame.tick>=43);
    assert(pilot().y>before+0.05);
    assert(pilot().ammo>=10);
    assert(views[0].live.frame.robots.some(r=>r.slot===7&&Math.abs(r.y-preview.robots.find(a=>a.id===r.id).y)>0.2));
    if(!lan&&!later)await checkArmorMounts(views[0].live.frame);
    await control('stop',players.slice().reverse());
    await wait(s=>!s.busy);
    const file=path.join(cwd,'native',p.match_id+'.json');
    const replay=JSON.parse(fs.readFileSync(file));
    assert.equal(replay.static.court.name,map);
    assert.equal(replay.metadata.duration,300);
    assert(!replay.actions[0].countdown_actions);
    if(later)assert.deepEqual(replay.metadata.rmul_series.rounds,['red']);
    console.log(lan?'LAN':later?'BO3 round 2':'Solo',execFileSync(verify,['--verify-replay',file],{encoding:'utf8',windowsHide:true}).trim());
    if(lan){
      assert.equal((await api('lan/state',{})).players.length,0);
      const back=await api('lan/join',{name:'回归',team:'red',slot:7,model:2771});
      assert.equal(back.map,'rmuc2027');
      await api('lan/leave',{player_id:back.player_id});
    }
  }finally{
    sockets.forEach(s=>s.close());
    child.kill();
  }
}
(async()=>{await test(false);await test(true);await test(false,true)})().catch(e=>{console.error(e);process.exitCode=1});
