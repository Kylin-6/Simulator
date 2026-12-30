const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'soul-tabs-'));
const app=spawn(path.resolve(process.argv[2]),['--exit-with-browser','--no-open','--port','0'],{
  env:{...process.env,RMUC_USER_DATA:temp},windowsHide:true,stdio:['pipe','pipe','inherit']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  let browser;
  try {
    const [data]=await once(app.stdout,'data');
    const url=data.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
    const health=await (await fetch(url+'api/health')).json();
    console.log(url,health.version);
    browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
    const context=await browser.newContext();
    // Skip the 3D bundle to exercise only the served page and native lifecycle.
    await context.route('**/assets/**',route=>route.abort());
    async function open(){
      const page=await context.newPage();
      const connected=page.waitForEvent('websocket',{predicate:ws=>ws.url().endsWith('/api/browser/tab')});
      await page.goto(url);
      await connected;
      await page.mouse.click(10,10);
      return page;
    }
    async function close(page,accept){
      const prompt=page.waitForEvent('dialog',{timeout:6000});
      await page.close({runBeforeUnload:true});
      const dialog=await prompt;
      assert.equal(dialog.type(),'beforeunload');
      if(accept) await dialog.accept(); else await dialog.dismiss();
    }
    const a=await open();
    await close(a,false);
    assert.ok(!a.isClosed());
    const b=await open();
    await wait(4700);
    assert.equal(app.exitCode,null);
    await close(b,true);
    await wait(4700);
    assert.equal(app.exitCode,null);
    a.once('dialog',d=>d.accept());
    const connected=a.waitForEvent('websocket');
    await a.reload();
    await connected;
    await wait(4700);
    assert.equal(app.exitCode,null);
    await a.mouse.click(10,10);
    await close(a,true);
    for(let i=0;i<80&&app.exitCode===null;i++)await wait(100);
    assert.equal(app.exitCode,0);
    console.log('PASS cancel, background, multiple tabs, reload, last close');
  } finally {
    if(browser)await browser.close();
    if(app.exitCode===null)app.kill();
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
