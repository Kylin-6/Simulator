// bun scripts/mobile_traffic.ts [APK assets directory]
// Park a real, braked 305 at each near-tunnel entrance before releasing the
// folding infantry or sentry. No edits to robot poses, collision geometry or event streams.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {newPlan,playerHardware,formation} from '../frontend/src/player/formation';
import {Mission} from '../frontend/src/mobile/missions';
import {trainingSetup} from '../frontend/src/mobile/training';
import {Navigator,course,dist,xy,local,zone,other,type Point} from '../frontend/src/mobile/routes';
import type {Frame,Robot} from '../frontend/src/types';

const web=process.argv[2]??'build/android/web';
const read=(name:string)=>JSON.parse(fs.readFileSync(web+'/'+name,'utf8'));
const cat={...playerHardware(read('api/drive/models')),...read('api/health'),skins:[]};
const plan=newPlan(cat);
const sides=['red','blue'] as const;
for(const team of sides)plan.squads['2027'][team].lineup[7]=2773;
const {init}=trainingSetup(formation(plan,cat),cat);
const api=(await WebAssembly.instantiate(fs.readFileSync(web+'/soul_mobile.wasm'))).instance.exports;
const te=new TextEncoder(),td=new TextDecoder();
function call(input:unknown):Frame{
  const bytes=te.encode(JSON.stringify(input)),start=api.prepare(bytes.length);
  new Uint8Array(api.memory.buffer,start,bytes.length).set(bytes);
  const size=api.execute();
  const result=JSON.parse(td.decode(new Uint8Array(api.memory.buffer,api.prepare(size),size)));
  assert.equal(result.error,undefined);
  return result;
}

// Exercise settled orders and the return to autonomous duty in both halves.
for(const model of [2773,2775,2776]){
  const lineup=init.lineups.red.filter(r=>r.slot===7).map(r=>({...r,model}));
  const frame=call({...init,lineups:{red:lineup,blue:lineup},sentry_modes:{red:'semi_automatic',blue:'semi_automatic'}});
  const jobs={red:new Mission(),blue:new Mission()};
  const target=(r:Robot)=>local(frame.court,r.team,[5.2,9.9]);
  const seen=new Set(),arrived=new Set(),done=new Set();
  for(let tick=0;tick<45/frame.dt;tick++){
    const commands:any={red:{},blue:{},player_drive:true};
    if(!tick)commands.commander=frame.robots.map(r=>({team:r.team,slot:7,request_id:r.id,action:{marker:target(r)}}));
    for(const r of frame.robots){
      const m=jobs[r.team];
      commands[r.team][7]=m.decide(frame,r);
      if(m.job==='patrol')seen.add(r.id);
      if(m.job==='patrol'&&dist(xy(r),target(r))<r.radius)arrived.add(r.id);
      if(arrived.has(r.id)&&m.job==='defend')done.add(r.id);
    }
    Object.assign(frame,call({op:'step',commands}));
    if(done.size===2)break;
  }
  console.log('patrol',model,frame.time,seen,arrived,done);
  assert.equal(done.size,2);
}

for(const [slot,model] of [[3,2733],[7,2773],[3,2734],[3,2735],[7,2774],[3,2736],[3,2737],[3,2738],[7,2775],[7,2776]]){
  const lineup=init.lineups.red.filter(r=>r.slot===slot||r.slot===4).map(r=>r.slot===slot?{...r,model}:r);
  console.log('Testing',model);
  const frame=call({...init,lineups:{red:lineup,blue:lineup}});
  // The serial-leg chassis can take the stairs to the outpost. Use a
  // destination beyond a clear tunnel to test its lowering and recovery.
  const clearLane=model===2735;
  const a=frame.court,goal=(r:Robot)=>local(a,r.team,model===2735?[16,2]:[17.2,5.65]);
  const start=new Map<string,Point>(),nav=new Map<string,Navigator>();
  for(const r of frame.robots){
    nav.set(r.id,new Navigator());
    if(r.slot===4)continue;
    const path=course(frame,r).plan(r,goal(r),[]);
    const i=path.findIndex(p=>p.link==='tunnel');
    assert.ok(i>0);
    const entry=path[i-1].to;
    assert.ok(Math.abs(entry[1]-zone(a,other(r.team)+'_near_tunnel_1')[1])<.01);
    start.set(r.team,entry);
  }
  const passed=new Set<string>(),arrived=new Set<string>(),parked=new Set<string>();
  const commands={red:{},blue:{},player_drive:true},brake={move:[0,0],brake:true};
  const launch=10;
  for(let tick=0;tick<40/frame.dt;tick++){
    if(tick%2===0)for(const r of frame.robots){
      const entry=start.get(r.team)!;
      const drive=(target:Point,tolerance=.23)=>nav.get(r.id)!.drive(frame,r,target,tolerance);
      if(r.slot===4){
        if(clearLane||dist(xy(r),entry)<.14)parked.add(r.team);
        commands[r.team][r.slot]=parked.has(r.team)?brake:drive(entry,.1);
      }else commands[r.team][r.slot]=frame.time<launch?brake:drive(goal(r));
    }
    if(!clearLane&&tick===launch/frame.dt){
      assert.equal(parked.size,2);
      for(const r of frame.robots)if(r.slot===4)assert.ok(dist(xy(r),start.get(r.team)!)<.3);
    }
    Object.assign(frame,call({op:'step',commands:tick?commands:{...commands,player_field:true,player_pickup_lift:true,step_base_armor:true,player_armor:'red'}}));
    for(const e of frame.events){
      assert.notEqual(e.type,'invalid_action');
      if(e.type==='terrain_buff'&&e.kind==='tunnel_through'){
        const r=frame.robots.find(r=>r.id===e.robot)!;
        assert.equal(r.transform_progress,1);
        assert.equal(r.slot,slot);
        assert.equal(Math.abs(r.y-start.get(r.team)![1])>.5,!clearLane);
        passed.add(r.team);
        console.log(r.id,clearLane?'near tunnel':'alternate tunnel',frame.time,xy(r));
      }
    }
    for(const r of frame.robots)if(r.slot===slot&&r.transform_progress===0&&dist(xy(r),goal(r))<.24)arrived.add(r.team);
    if(arrived.size===2)break;
  }
  console.log(slot,'arrived',frame.time,frame.robots.map(r=>[r.id,...xy(r)]));
  assert.equal(passed.size,2);
  assert.equal(arrived.size,2);
}
