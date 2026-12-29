const test=require('node:test');
const assert=require('node:assert/strict');
const {completedMatch,loadHighlights}=require('../frontend/src/player/postMatch.ts');
const {advanceReel,planReel,postCamera}=require('../frontend/src/player/reelDirector.ts');
const {PerspectiveCamera,Vector3}=require('three');
const {CLIP_PREROLL,CLIP_SECONDS}=require('../frontend/src/highlights.ts');

test('only a natural terminal snapshot starts the player ceremony',()=>{
  const terminal={busy:true,frame:{status:'finished',winner:null,reason:null}};
  assert.equal(completedMatch(terminal,false),true);
  assert.equal(completedMatch({...terminal,busy:false},false),true);
  assert.equal(completedMatch(terminal,true),false);
  assert.equal(completedMatch({...terminal,error:'interrupted'},false),false);
  assert.equal(completedMatch({frame:{status:'finished',reason:'stopped'}},false),false);
  assert.equal(completedMatch({busy:false,frame:{status:'running'}},false),false);
  assert.equal(completedMatch(undefined,false),false);
});

const frame=i=>({time:i*.05,court:{width:28,height:15},robots:[
  {id:'red-3',x:11+i*.01,y:9,z:0},{id:'blue-4',x:18,y:8,z:0,alive:i<45}],
  bases:{blue:{x:25,y:6,z:0}},outposts:{blue:{x:19,y:7,z:0}}});
const duel={star:'red-3',rival:'blue-4',time:2.25};
test('ramp keeps source time monotone, lands on contact and covers short terminal windows',()=>{
  for(const count of [1,2,46,53,100]){
    const frames=Array.from({length:count},(_,i)=>frame(i));
    const shot=planReel(duel,frames,false);
    let previous=0;
    for(let j=0;j<=120;j++){
      const {index,source,alpha}=advanceReel(shot,j/24);
      assert.ok(index>=0&&index<count&&alpha>=0&&alpha<=1&&source>=previous);
      previous=source;
    }
    assert.equal(previous,frames.at(-1).time);
    const contact=advanceReel(shot,shot.impact);
    assert.equal(contact.index,Math.min(45,count-1));
    if(count===46)assert.ok(shot.impact>4);
    if(count===100){
      const near=advanceReel(shot,shot.impact+.1).source;
      assert.ok(near-contact.source<.05);
    }
  }
});
test('establish both robots, hold the impact target after destruction and honour reduced motion',()=>{
  const camera=new PerspectiveCamera(42,16/9,.1,220),look=new Vector3();
  const frames=Array.from({length:100},(_,i)=>frame(i));
  for(const reduced of [false,true]){
    const shot=planReel(duel,frames,reduced);
    for(const elapsed of [0,1,shot.impact,4.9]){
      advanceReel(shot,elapsed);
      postCamera(shot,elapsed,camera,look);camera.updateMatrixWorld();
      assert.ok(camera.position.y>1);
      if(elapsed<shot.cut||reduced){
        for(const robot of frames[Math.floor(shot.cursor)].robots){
          const screen=new Vector3(robot.x-14,.36,robot.y-7.5).project(camera);
          assert.ok(Math.abs(screen.x)<.9&&Math.abs(screen.y)<.7);
        }
      }else assert.ok(look.distanceTo(new Vector3(4,.36,.5))<.001);
    }
  }
});
test('drone strikes frame the correct structure, missing subjects use the overview',()=>{
  const f=frame(0);
  f.robots[0].drones=[{id:'air',x:17,y:7,z:1}];
  const clip={star:'red-3',drone:'air',rivalTeam:'blue',time:0};
  const shot=planReel({...clip,subject:'outpost'},[f],false);
  assert.equal(shot.wide[0].x,4);
  assert.equal(shot.detail[0].x,5);
  assert.equal(planReel({...clip,subject:'base'},[f],false).detail[0].x,11);
  assert.equal(planReel({time:0},[f],false).close,false);
});

test('reads only the requested match windows, including a one-frame final beat',async()=>{
  const fetch=globalThis.fetch,signal=new AbortController().signal,clips=[{time:1},{time:5}];
  const data={metadata:{match_id:'local'},static:{dt:.05},frames:[{tick:1},{tick:2},{tick:100}],
    windows:[{start:0,count:2},{start:2,count:1}]};
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/api/highlights');assert.equal(options.method,'POST');assert.equal(options.signal,signal);
    assert.deepEqual(JSON.parse(options.body),{match_id:'local',at:[1,5],before:CLIP_PREROLL,seconds:CLIP_SECONDS});
    return Response.json(data);
  };
  try{
    const windows=await loadHighlights('local',clips,signal);
    assert.deepEqual(windows.map(w=>w.map(f=>f.tick)),[[1,2],[100]]);
    assert.equal(windows[0][1].dt,.05);
    data.metadata.match_id='other';
    await assert.rejects(loadHighlights('local',clips,signal));
    data.metadata.match_id='local';data.windows[1].count=2;
    await assert.rejects(loadHighlights('local',clips,signal));
  }finally{globalThis.fetch=fetch;}
});
