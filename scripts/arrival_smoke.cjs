// Run on an isolated loopback player. Hold the real station asset across the skip.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [url,executablePath]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    page.setDefaultTimeout(60000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let release;
    const held=new Promise(resolve=>{release=resolve;});
    const station=new URL('assets/dart-station-rmuc2027.glb',url).href;
    await page.route(station,async route=>{await held;await route.continue();});
    const request=page.waitForRequest(station);
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await request;
    await page.locator('.soul-skip').click();
    await page.keyboard.press('Enter');
    await page.locator('.soul-arrival.showing.fast').waitFor();
    assert.equal(await page.locator('.bay-home[inert]').count(),1);
    assert.equal(await page.locator('dialog[open]').count(),0);
    release();
    await page.locator('.soul-arrival').waitFor({state:'detached'});
    await page.getByRole('button',{name:'跳过教程'}).click();
    assert.equal(await page.locator('.bay-loading,.bay-home[inert]').count(),0);
    await page.keyboard.press('Enter');
    await page.getByRole('dialog',{name:'选择比赛模式'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Delayed model, skip, keyboard lock and menu entry passed.');
  }finally{await browser.close();}
})();
