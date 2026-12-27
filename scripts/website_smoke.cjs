// node scripts/website_smoke.cjs [public homepage URL] [screenshot directory]
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const [address,shots]=process.argv.slice(2);
const url=address||pathToFileURL(path.resolve('build/pages/index.html')).href;
(async()=>{
  const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined});
  try{
    for (const [width,height] of [[1440,900],[844,390],[390,844],[320,640]]){
      const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400) errors.push(r.url())});
      await page.goto(url,{waitUntil:'load',timeout:60000});
      const snap=async name=>shots&&page.screenshot({path:path.join(shots,width+'-'+name+'.png')});
      const click=name=>page.getByRole('button',{name,exact:true}).click();
      const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await fit();
      await snap('home');
      assert.equal(await page.locator('.primary').getAttribute('href'),'./play/');
      assert.equal(await page.locator('.get').count(),4);
      for(const hash of await page.locator('code').allTextContents())assert.match(hash,/^[0-9a-f]{64}$/);
      await click('下一台机体');
      assert.match(await page.locator('.bay figure:not([hidden]) figcaption').innerText(),/主动悬挂步兵/);
      await page.keyboard.press('ArrowRight');
      assert.match(await page.locator('.bay figure:not([hidden]) figcaption').innerText(),/串联腿平衡步兵/);
      await click('下一台机体');
      if(width<=800)await click('导航菜单');
      await page.getByRole('link',{name:'玩法介绍'}).click();
      for(let i=0;i<3;i++){
        await page.locator('[data-mode]').nth(i).click();
        const button=page.locator('.shots figure:visible button');
        await button.click();
        await page.locator('dialog img').evaluate(el=>el.decode());
        await page.keyboard.press('Escape');
        await page.locator('dialog').waitFor({state:'hidden'});
        assert.equal(await button.evaluate(el=>el===document.activeElement),true);
      }
      await page.locator('.secondary[href="#download"]').click();
      await snap('download');
      await page.locator('article summary').first().click();
      await page.locator('.help summary').first().click();
      await fit();
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS',width,height);
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
