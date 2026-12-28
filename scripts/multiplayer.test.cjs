const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../frontend/src/player/Multiplayer.tsx'),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,
  target:ts.ScriptTarget.ES2022}}).outputText;
const context={exports:{},require:()=>({}),URL,location:{origin:'http://127.0.0.1:62716'}};
vm.runInNewContext(code,context);
const {roomAddress}=context.exports;

test('player link retains the supplied listener, bare private IP uses Linux default',()=>{
  assert.equal(roomAddress('192.168.50.3'),'http://192.168.50.3:62716/');
  assert.equal(roomAddress('10.1.1.1:62717'),'http://10.1.1.1:62717/');
  assert.equal(roomAddress(' https://172.16.20.6:8100/ '),'https://172.16.20.6:8100/');
  assert.equal(roomAddress('https://172.31.0.9/'),'https://172.31.0.9/');
});

test('join never navigates to arbitrary content, credentials, or the same local launcher',()=>{
  for(const bad of ['127.0.0.1','http://127.0.0.1:62716/','http://192.168.1.1:0','10.0.0.1:65536',
    'http://192.168.1.1/api/host/state','https://a@10.0.0.1','192.168.1.1/?key=x','1.1.1.1',
    '172.32.0.1','10.0.1.256','10.01.0.1','javascript:alert(0)'])assert.throws(()=>roomAddress(bad),bad);
});

const finder=fs.readFileSync(path.join(__dirname,'../frontend/src/player/RoomFinder.tsx'),'utf8');
const app=ts.transpileModule(finder,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,
  target:ts.ScriptTarget.ES2022}}).outputText;
function cloudClient(fetch){
  const context={exports:{},require:()=>({}),fetch};
  vm.runInNewContext(app,context);
  return context.exports;
}

test('cloud room distinguishes seats, mid-match viewing, disabled and outdated services',()=>{
  const {cloudStatus}=cloudClient();
  const room={enabled:true,online:true,used:4,capacity:10};
  assert.equal(cloudStatus({enabled:true,password_only:true}),'进入');
  assert.equal(cloudStatus({enabled:true,password_only:true,online:false}),'离线');
  assert.equal(cloudStatus(room),'加入');
  assert.equal(cloudStatus({...room,used:10}),'已满');
  assert.equal(cloudStatus({...room,busy:true,used:10}),'观战');
  assert.equal(cloudStatus({...room,busy:true,compatible:false}),'版本不符');
  assert.equal(cloudStatus({...room,online:false}),'离线');
});

test('cloud login requires an explicit password and preserves its exact value',async()=>{
  const calls=[],signal=new AbortController().signal;
  const {cloudAddress}=cloudClient(async(url,options)=>{
    assert.equal(url,'/api/local/cloud/connect');
    assert.equal(options.method,'POST');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.redirect,'error');
    assert.equal(options.signal,signal);
    calls.push(JSON.parse(options.body));
    return {ok:true,json:async()=>({port:50001})};
  });
  assert.equal(await cloudAddress(signal,'Case-Sensitive'),'http://127.0.0.1:50001/');
  assert.equal(await cloudAddress(signal,'  00123456  '),'http://127.0.0.1:50001/');
  for(const invalid of [undefined,'','a'.repeat(65)]){
    await assert.rejects(cloudAddress(signal,invalid),/密码/);
  }
  assert.deepEqual(calls,[{code:'Case-Sensitive'},{code:'  00123456  '}]);
  assert.throws(()=>roomAddress('00123456'));
  assert.throws(()=>roomAddress('https://111.170.46.186:62719/'));
});

test('cloud password errors keep login, throttling and unreachable service distinct',async()=>{
  for(const [status,reason] of [[403,/密码不正确/],[429,/尝试次数过多/],[502,/无法连接/],[409,/版本/]]){
    const {cloudAddress}=cloudClient(async()=>({ok:false,status,json:async()=>({})}));
    await assert.rejects(cloudAddress(undefined,'test-only'),reason);
  }
});

test('cloud join refuses invalid local ports and does not echo a rejected invitation',async()=>{
  for(const port of [null,0,65536,50000.5,'127.0.0.1:1@other']){
    const {cloudAddress}=cloudClient(async()=>({ok:true,json:async()=>({port})}));
    await assert.rejects(cloudAddress(undefined,'test-only'),/本机连接/);
  }
  const {cloudAddress}=cloudClient(async()=>({ok:false,json:async()=>({detail:'邀请码错误 00123456'})}));
  await assert.rejects(cloudAddress(undefined,'00123456'),/^(?!.*00123456).*请核对/);
});
