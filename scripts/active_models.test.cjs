const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const rules=require('../config/rules.json');
const player=require('../player/catalog.json');
const names=require('../config/player_models_2027.json');
const catalog=player['drive/models'];
const season=player.health.seasons['2027'];

test('all sixteen player designs have independent physics, matching lineups and shipped models',()=>{
  const ids=season.legal_models.map(String).sort();
  assert.equal(ids.length,16);
  assert.deepEqual(ids.filter(id=>catalog.models[id].role==='aerial'),['2761','2764']);
  for(const table of [names,rules.robot_designs,catalog.models])
    assert.deepEqual(Object.keys(table).sort(),ids);
  assert.deepEqual(rules.seasons['2027'].default_lineup,season.default_lineup);
  const checkAsset=url=>assert.ok(fs.statSync(path.join(__dirname,'../frontend/public',url)).size>0,url);
  for(const id of ids){
    const design=rules.robot_designs[id],model=catalog.models[id];
    assert.equal(design.slot,Number(id));
    assert.equal(design.seasons['2027'].legal,true);
    for(const row of [design,model]){
      assert.ok(!Object.hasOwn(row,'base_model'),id);
      checkAsset(row.asset);
    }
    for(const [key,value] of Object.entries(design)){
      if(!['name','focus','asset'].includes(key))assert.deepEqual(model[key],value,id+' '+key);
    }
  }
  for(const skin of catalog.builtin_skins){
    assert.ok(ids.includes(String(skin.base_model)));
    checkAsset(skin.asset);
  }
});
