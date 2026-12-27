const {test}=require('node:test');
const assert=require('node:assert/strict');
const {robotNotes}=require('../frontend/src/player/robotNotes.ts');
const {clipsFor,advance,legMotion}=require('../frontend/src/player/showMotion.ts');
const catalog=require('../player/catalog.json')['drive/models'];
const ids=catalog.seasons['2027'].legal_models;
test('every playable robot has a sourced dossier and individually seekable clips',()=>{
  assert.deepEqual(Object.keys(robotNotes).map(Number),[...ids].sort((a,b)=>a-b));
  for(const id of ids){
    const model=catalog.models[id],clips=clipsFor(model);
    const [name,history,guide,source]=robotNotes[id];
    assert.ok(name&&history&&guide&&source[0]&&new URL(source[1]).protocol==='https:');
    assert.ok(clips.length>1);
    assert.equal(new Set(clips.map(c=>c.label)).size,clips.length);
    const clock={clips,selected:-1,playing:false,speed:1,elapsed:0,report(){}};
    let start=0;
    clips.forEach((clip,index)=>{
      clock.elapsed=start+clip.duration/2;
      advance(clock,1);
      assert.equal(clock.action,clip.label);
      assert.ok(Math.abs(clock.phase-.5)<1e-8);
      const single={...clock,selected:index,elapsed:clip.duration/2};
      advance(single,1);
      assert.ok(Math.abs(single.current-clock.current)<1e-8);
      if(model.leg_type){
        for(let i=0;i<=100;i++){
          const pose=legMotion(model,{...single,phase:i/100});
          assert.ok(Object.values(pose).every(Number.isFinite));
          assert.ok(pose.length>=model.leg_min_m-1e-8&&pose.length<=model.leg_max_m+1e-8);
        }
      }
      start+=clip.duration;
    });
    clock.elapsed=start;advance(clock,1);
    assert.equal(clock.action,clips.at(-1).label);
    clock.playing=true;advance(clock,.02);
    assert.equal(clock.action,clips[0].label);
    assert.ok(Math.abs(clock.elapsed-.02)<1e-8);
  }
});
