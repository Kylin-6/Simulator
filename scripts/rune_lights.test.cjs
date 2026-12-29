const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../frontend/src/runeLights.ts'),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
const context={exports:{}};vm.runInNewContext(compiled.outputText,context);
const {runeArmLight,runeActive,runeProgress}=context.exports;

test('a small hit retains the outer ring while the next target is selected',()=>{
  const state={status:'activating',lit:[1],activated_arms:[0],targets:[{arm:0,hit:true,last_hit_at:2,last_hit_valid:true}]};
  assert.equal(runeArmLight(state,0,2),'hit');
  assert.equal(runeArmLight(state,0,4),'hit');
  assert.equal(runeArmLight(state,1,4),'target');
  assert.equal(runeArmLight(state,2,4),'off');
});
test('an undetected contact never flashes on the physical arm',()=>{
  const state={status:'activating',lit:[1],activated_arms:[],targets:[{arm:0,last_hit_at:2,last_hit_valid:false}]};
  assert.equal(runeArmLight(state,0,1.9),'off');
  assert.equal(runeArmLight(state,0,2.2),'off');
  assert.equal(runeArmLight(state,0,2.36),'off');
  assert.equal(runeArmLight(state,1,2.36),'target');
});
test('all five arms stay lit for the entire buff, even if struck again',()=>{
  const state={status:'active',active_until:49,activated_arms:[0,1,2,3,4],targets:[{arm:0,last_hit_at:10,last_hit_valid:false}]};
  for(const time of [4,10,10.2,30,48.999]){
    assert.equal(runeActive(state,time),true);
    for(let arm=0;arm<5;arm++)assert.equal(runeArmLight(state,arm,time),'active');
  }
  for(let arm=0;arm<5;arm++)assert.equal(runeArmLight(state,arm,49),'off');
});
test('expired or failed activation clears old hit records in historical replays',()=>{
  for(const status of ['idle','failed']){
    const state={status,lit:[1],activated_arms:[0,1,2,3,4],targets:[{arm:0,hit:true}]};
    for(let arm=0;arm<5;arm++)assert.equal(runeArmLight(state,arm,50),'off');
  }
});
test('red and blue faces retain independent activation state',()=>{
  const red={status:'active',active_until:45};
  const blue={status:'activating',lit:[2],activated_arms:[1]};
  assert.equal(runeArmLight(red,2,20),'active');
  assert.equal(runeArmLight(blue,2,20),'target');
  assert.equal(runeArmLight(blue,1,20),'hit');
  assert.equal(runeArmLight(blue,0,20),'off');
});
test('a group transition blacks out both lamps and completed arms until the referee relights',()=>{
  for(const mode of ['small','large']){
    const state={status:'activating',mode,rounds:3,lit:[1,2],activated_arms:[0],relight_at:2.2};
    for(let i=0;i<5;i++)assert.equal(runeArmLight(state,i,2.15),'off');
    assert.equal(runeProgress(state),0);
  }
});
test('a large hit removes one cue for the whole secondary window, without any gold or full arm',()=>{
  const state={status:'activating',mode:'large',rounds:2,lit:[1],activated_arms:[0,3,0],targets:[{arm:0,hit:true,last_hit_at:2,last_hit_valid:true}]};
  assert.equal(runeArmLight(state,0,2.1),'off');
  assert.equal(runeArmLight(state,1,2.9),'target');
  assert.equal(runeProgress(state),.4);
  for(let n=0;n<5;n++)assert.equal(runeProgress({...state,rounds:n}),n/5);
});

test('large rune clears prior pairs without hiding the new targets',()=>{
  const state={status:'activating',mode:'large',lit:[0,1],activated_arms:[0,2,3,4],
    targets:[{arm:0,last_hit_at:2,last_hit_valid:true}]};
  assert.equal(runeArmLight(state,0,2.05),'target');
  assert.equal(runeArmLight(state,0,3),'target');
  assert.equal(runeArmLight(state,2,3),'off');
});
