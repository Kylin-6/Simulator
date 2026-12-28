const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
function compile(file){
  return ts.transpileModule(fs.readFileSync(path.join(__dirname,'../frontend/src',file),'utf8'),{
    fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}
  }).outputText;
}
const code=compile('player/EntryControls.tsx');
const prefs={exports:{},require:id=>id==='../mobile/device'?{touch:false}:require(id)};
vm.runInNewContext(compile('player/options.ts'),prefs);
const performance={exports:{},require:id=>id==='./options'?prefs.exports:require(id)};
vm.runInNewContext(compile('player/PerformanceSettings.tsx'),performance);
test('countdown is driven through the cockpit, only the authoritative distance flag shows the penalty',()=>{
  const scope={exports:{},require:id=>id==='./options'?prefs.exports:id==='./PerformanceSettings'?performance.exports:
    ['../mobile/device','../inspection','../GimbalSensitivity','../DriveHud'].includes(id)?{}:require(id)};
  vm.runInNewContext(code,scope);
  for(const season of ['2027','2026'])for(const outside of [false,true]){
    const view=scope.exports.EntryControls({robot:{slot:4},stage:'countdown',season,check:{outside}});
    const html=require('react-dom/server').renderToStaticMarkup(view);
    assert.match(html,outside?/开赛红牌生效/:/可自由驾驶/);
    assert.match(html,/5 米/);
  }
});

const {PerformanceSettings,performanceProfile}=performance.exports;
const {renderToStaticMarkup}=require('react-dom/server');
const {profiles,health}=require('../player/catalog.json');
const rules=require('../config/rules.json').rulebook_2027.profiles;
const robot={role:'infantry',chassis_profile:rules.defaults.infantry_chassis,weapon_profile:rules.defaults.infantry_weapon,profile:'melee'};
const render=(unit,editor,season='2027')=>renderToStaticMarkup(PerformanceSettings({robot:unit,season,editor}));
test('RMUC 2027 only infantry get a loadout even if other seats carry profile defaults',()=>{
  for(const role of [...Object.values(health.seasons['2027'].roles),'hero','engineer','scout']){
    if(role==='infantry')continue;
    const unit={...robot,role};
    assert.equal(performanceProfile('2027',unit),undefined);
    const html=render(unit);
    assert.match(html,/暂无此配置/);
    assert.doesNotMatch(html,/底盘|发射机构|优先|近战|远程|button/);
  }
  assert.match(render({...robot,role:'hero'},undefined,'2026'),/英雄类型.*近战/);
});
test('level one loadout choices agree with tables 5-17 and 5-18 and in-match P is read only',()=>{
  const value=performanceProfile('2027',robot);
  assert.equal(value.chassis,'hp');
  assert.equal(value.weapon,'cooling');
  const html=render(robot,{profiles,value,disabled:false});
  for(const kind of ['infantry_chassis','infantry_weapon'])for(const [key,stats] of Object.entries(profiles[kind]))
    assert.deepEqual(stats,rules[kind][key][0]);
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,2);
  for(const label of ['血量优先','功率优先','冷却优先','爆发优先','200 · 45 W','150 · 60 W','40 · 冷却 12/s','170 · 冷却 5/s'])assert.ok(html.includes(label),label);
  const locked=render({...robot,chassis_profile:'power',weapon_profile:'burst',profile_locked:true});
  assert.match(locked,/底盘.*功率优先.*发射机构.*爆发优先/);
  assert.doesNotMatch(locked,/button|血量优先|冷却优先/);
});

test('the pending choice is only used for the correct seat before the first tick',()=>{
  const selection={chassis:'power',weapon:'cooling'};
  assert.equal(performanceProfile('2027',robot,selection),selection);
  assert.equal(performanceProfile('2027',{...robot,role:'sentry'},selection),undefined);
  assert.equal(performanceProfile('2027',{...robot,role:'heavy'},selection),undefined);
  assert.equal(performanceProfile('2027',{...robot,role:'aerial'},selection),undefined);
  assert.equal(performanceProfile('2027',robot,'melee').chassis,'hp');
});
