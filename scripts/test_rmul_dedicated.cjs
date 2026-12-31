const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const path=require('node:path');
const scratch=require('./test_directory.cjs');

async function test(){
  const cwd=scratch('rmul-dedicated-'),map='rmul2027';
  const exe=path.resolve('player/target/release/artinx-player'+(process.platform==='win32'?'.exe':''));
  const child=spawn(exe,['--dist',path.resolve('frontend/dist'),'--dedicated','--host','127.0.0.2','--port','0','--map',map],
    {cwd,windowsHide:true,env:{...process.env,RMUC_USER_DATA:cwd},stdio:['ignore','pipe','inherit']});
  try{
    const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
    const host=(await lines.next()).value.split(' ').pop();
    const url=(await lines.next()).value.split(' ').pop();
    async function api(route,body,status=200){
      const endpoint=(route.startsWith('host/')?host:url)+'api/'+route;
      const response=await fetch(endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
      const data=await response.json();
      assert.equal(response.status,status,route+' '+JSON.stringify(data).slice(0,200));
      return data;
    }
    assert.equal((await api('host/state')).map,map);
    assert.equal((await api('host/map',{map:'rmuc2027'})).seats.length,10);
    assert.equal((await api('lan/room')).capacity,10);
    assert.equal((await api('host/map',{map})).seats.length,6);
    assert.equal((await api('lan/state',{})).map,map);
    await api('lan/join',{team:'red',slot:3,model:2733,name:'wrong'},409);
    const ids=[];
    for(const team of ['red','blue'])for(const [slot,model] of [[1,2711],[3,2733],[7,2771]]){
      const {player_id}=await api('lan/join',{map,team,slot,model,name:team+slot});
      ids.push(player_id);
      await api('lan/ready',{player_id,ready:true});
    }
    const room=await api('lan/room');
    assert.deepEqual([room.used,room.capacity],[6,6]);
    await api('host/map',{map:'rmuc2027'},409);
    await api('lan/start',{player_id:ids[0]},409);
    const start=await api('host/start',{detailed_mechanisms:false});
    assert.deepEqual([start.map,start.busy,start.total],[map,true,6]);
    for(const player_id of ids)assert.ok((await api('lan/state',{player_id})).match.match_id);
    console.log('Dedicated LAN 3V3 OK');
  }finally{child.kill();}
}
test().catch(error=>{console.error(error);process.exitCode=1});
