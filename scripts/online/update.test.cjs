const {test}=require('node:test');
const assert=require('node:assert/strict');
const {install,newer,verify,version}=require('./update.cjs');
const notice=require('../desktop-release.json');
test('release identity and numeric ordering',()=>{
  assert.equal(verify(notice),version);
  assert.throws(()=>verify({...notice,version:'9.0.0'}));
  assert.throws(()=>verify({...notice,product:'other'}));
  assert(newer('0.10.0','0.9.9'));
  assert(!newer('0.8.1','0.8.1'));
  assert(!newer('0.8.0','0.8.1'));
  assert.throws(()=>newer('0.8','0.8.1'));
});
test('current version stays silent and asks for metadata only',async()=>{
  let count=0,load;
  const origin='https://127.0.0.1:62719';
  const w={isDestroyed:()=>false,webContents:{on:(_,cb)=>load=cb,getURL:()=>origin+'/'}};
  const ses={fetch:async url=>{
    assert.equal(url,origin+'/api/room/desktop/release.json');
    count++;return Response.json(notice);
  }};
  const prompts=[];
  install(null,ses,origin,()=>w,{showMessageBox:(_,opts)=>prompts.push(opts)});
  load();await new Promise(resolve=>setImmediate(resolve));load();
  assert.equal(count,1);
  assert.deepEqual(prompts,[]);
});
