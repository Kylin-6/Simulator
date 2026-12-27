const {test}=require('node:test'),assert=require('node:assert/strict');
const {defaults,assign,saveOptions,decodeOptions,driveCode,keyLabel,tr}=require('../frontend/src/player/options.ts');
test('invalid preferences and duplicate keys fall back independently',()=>{
  const prefs=decodeOptions({language:'ja',quality:'invalid',keys:{...defaults,KeyW:'KeyA'}});
  assert.equal(prefs.language,'ja');
  assert.equal(prefs.quality,'balanced');
  assert.deepEqual(prefs.keys,defaults);
  assert.equal(assign(defaults,'KeyW','KeyP'),defaults);
});
test('physical keys swap or unbind, touch actions remain logical',()=>{
  const keys=assign(assign(defaults,'KeyW','KeyS'),'KeyA','KeyB');
  saveOptions({keys,quality:'high',language:'en'});
  try{
    const key=code=>driveCode({isTrusted:true,code});
    assert.equal(key('KeyW'),'KeyS');
    assert.equal(key('KeyS'),'KeyW');
    assert.equal(key('KeyB'),'KeyA');
    assert.equal(key('KeyA'),'');
    assert.equal(key('KeyP'),'KeyP');
    assert.equal(driveCode({isTrusted:false,code:'KeyA'}),'KeyA');
    assert.equal(keyLabel('KeyA'),'B');
    assert.equal(tr('一','二','three','四'),'three');
  }finally{saveOptions(decodeOptions(null));}
});
