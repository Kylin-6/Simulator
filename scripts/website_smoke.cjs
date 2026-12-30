// node scripts/website_smoke.cjs [public homepage URL] [screenshot directory]
const mediaFile=require('../website/media.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL,fileURLToPath}=require('node:url');
const fs=require('node:fs');
const [address,shots]=process.argv.slice(2);
const url=address||pathToFileURL(path.resolve('build/pages/index.html')).href;
const base=new URL('./',url);
const chapters=['match','roster','demo','start','controls','online','replay','glossary','dev'];
async function guides(page,fit,width,snap){
  const ids=new Map(),links=[];
  async function collect(name){
    const data=await page.evaluate(()=>({
      ids:Array.from(document.querySelectorAll('[id]'),el=>el.id),
      links:Array.from(document.querySelectorAll('a[href]'),a=>a.href),
    }));
    ids.set(name,new Set(data.ids));
    for(const href of data.links)links.push({name,href});
  }
  await collect('');
  assert.equal(await page.locator('#handbook a[href$=".html"]').count(),chapters.length);
  for(const slug of chapters){
    const file=slug+'.html';
    await page.goto(new URL(file,base).href,{waitUntil:'load',timeout:60000});
    await collect(file);
    assert.equal(await page.locator('.prose h1').count(),1,file);
    assert.equal(await page.locator('.index [aria-current="page"]').getAttribute('href'),'./'+file);
    const sections=await page.locator('.prose > section').evaluateAll(els=>els.map(el=>'#'+el.id));
    assert.ok(sections.length>0,file);
    for(const selector of ['.toc a','details.local a']){
      assert.deepEqual(await page.locator(selector).evaluateAll(els=>els.map(el=>el.hash)),sections,file);
    }
    await fit();
    if(await page.locator('details.local summary').isVisible()){
      await page.locator('details.local summary').click();
      await fit();
      await page.locator('details.local summary').click();
    }
    if(slug==='match'){
      const field=page.locator('[data-field]');
      assert.equal(await field.locator('[data-place]').count(),7);
      for(const place of await field.locator('[data-place]').all()){
        await place.click();
        assert.equal(await place.getAttribute('aria-pressed'),'true');
        assert.equal(await field.locator('[data-spot].chosen').getAttribute('data-spot'),await place.getAttribute('data-place'));
        assert.equal(await field.locator('[aria-live] p:visible strong').innerText(),(await place.innerText()).replace(/^\d+\s*/, ''));
      }
      await field.locator('[data-spot="base"] > g').first().click();
      assert.equal(await field.locator('[data-place="base"]').getAttribute('aria-pressed'),'true');
      await fit();
      const calc=page.locator('.calc'),status=calc.locator('[role=status]');
      const front=calc.locator('[value="1"]'),bases=calc.locator('[value="3"]');
      assert.match(await status.innerText(),/18 秒追平，守满 19 秒后领先/);
      await front.uncheck();
      assert.match(await status.innerText(),/控制度不增加/);
      await bases.check();
      assert.match(await status.innerText(),/6 秒追平，守满 7 秒后领先/);
      await front.check();
      assert.match(await status.innerText(),/每秒增加 4 点，守满 5 秒后领先/);
      const range=calc.locator('[type="range"]');
      await range.press('End');
      assert.equal(await calc.locator('output').innerText(),'120');
      assert.match(await status.innerText(),/30 秒追平，守满 31 秒后领先/);
      await fit();
      await snap('score');
    }
    if(slug==='start'){
      const button=page.locator('.prose button.zoom').first();
      await button.click();
      const viewer=page.locator('dialog.viewer');
      await viewer.locator('img').evaluate(el=>el.decode());
      assert.equal(await viewer.locator('img').getAttribute('alt'),await button.locator('img').getAttribute('alt'));
      await viewer.getByRole('button',{name:'关闭大图'}).click();
      await viewer.waitFor({state:'hidden'});
      assert.ok(await button.evaluate(el=>el===document.activeElement));
    }
  }
  const assets=new Set(['play/','notices.txt',mediaFile('gameplay.mp4')]);
  for(const {name,href} of links){
    const target=new URL(href);
    if(target.origin!==base.origin)continue;
    assert.ok(target.pathname.startsWith(base.pathname),name+' links outside project: '+href);
    const file=target.pathname.slice(base.pathname.length).replace(/^index\.html$/,'');
    if(assets.has(file)&&!target.hash)continue;
    assert.ok(ids.has(file),name+' links to unknown page: '+href);
    if(target.hash)assert.ok(ids.get(file).has(decodeURIComponent(target.hash.slice(1))),name+' broken anchor: '+href);
  }
  if(width===1440)for(const asset of assets){
    const target=new URL(asset==='play/'?'play/index.html':asset,base);
    if(base.protocol==='file:')assert.ok(fs.statSync(fileURLToPath(target)).isFile());
    else assert.ok((await page.request.head(target.href)).ok(),target.href);
  }
  if(base.protocol!=='file:'){
    await page.getByRole('button',{name:'搜索指南'}).click();
    const search=page.locator('dialog.search'),input=search.getByRole('searchbox');
    await input.fill('按机型找操作');
    const result=search.locator('.results a').first();
    await result.waitFor();
    assert.equal(await result.getAttribute('href'),'./controls.html#models');
    await fit();
    await snap('search');
    await input.press('Enter');
    await page.waitForURL(new URL('controls.html#models',base).href);
    await page.locator('#models h2').waitFor();
    await page.keyboard.press('Control+k');
    await search.waitFor();
    await page.keyboard.press('Escape');
    await search.waitFor({state:'hidden'});
  }
  console.log('PASS',width,'guides',chapters.length,'links',links.length);
}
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
      const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' overflow: '+page.url());
      await fit();
      const video=page.locator('.spotlight video');
      assert.equal(await video.getAttribute('src'),mediaFile('gameplay.mp4'));
      assert.equal(await video.getAttribute('poster'),mediaFile('ready.png'));
      assert.equal(await page.locator('.shots figure:not([hidden]) img').getAttribute('src'),mediaFile('game0.png'));
      await snap('home');
      const credits=page.locator('footer #contact');
      assert.match(await credits.innerText(),/特别鸣谢/);
      assert.equal(await credits.getByRole('link',{name:'ARENA-1'}).getAttribute('href'),'https://github.com/RM-Arena/Arena-1');
      assert.equal(await credits.locator('.contact strong').innerText(),'KirinLintl');
      assert.ok(await credits.locator('.contact strong').isVisible());
      assert.equal(await page.locator('.primary').getAttribute('href'),'./play/');
      assert.equal(await page.locator('.get').count(),4);
      for(const hash of await page.locator('code').allTextContents())assert.match(hash,/^[0-9a-f]{64}$/);
      await click('下一台机体');
      assert.match(await page.locator('.bay figure:not([hidden]) figcaption').innerText(),/主动悬挂步兵/);
      await page.keyboard.press('ArrowRight');
      assert.match(await page.locator('.bay figure:not([hidden]) figcaption').innerText(),/串联腿平衡步兵/);
      const fleet=require('../player/catalog.json')['drive/models'].seasons['2027'].legal_models;
      const gallery=page.locator('.bay figure:not([hidden]) img');
      const images=new Set();
      for(let i=0;i<fleet.length;i++){
        await page.locator('.bay select').selectOption(String(i));
        await gallery.evaluate(img=>img.decode());
        images.add(await gallery.getAttribute('src'));
      }
      assert.deepEqual(images,new Set(fleet.map(id=>mediaFile(id+'.webp'))));
      await click('下一台机体');
      if(width<=800)await click('导航菜单');
      await page.getByRole('link',{name:'玩法介绍'}).click();
      for(let i=0;i<3;i++){
        await page.locator('[data-mode]').nth(i).click();
        const button=page.locator('.shots figure:visible button');
        await button.click();
        await page.locator('dialog.viewer img').evaluate(el=>el.decode());
        await page.keyboard.press('Escape');
        await page.locator('dialog.viewer').waitFor({state:'hidden'});
        assert.equal(await button.evaluate(el=>el===document.activeElement),true);
      }
      await page.locator('.secondary[href="#download"]').click();
      const downloads=await page.locator('#download .get').evaluateAll(links=>links.map(a=>a.download));
      assert.deepEqual(downloads.slice(0,3),['ARTINX-Soul.zip','ARTINX-Soul-Setup.exe','ARTINX-Soul-Online.app.zip']);
      assert.equal(downloads.length,4);
      assert.match(downloads[3],/^ARTINX-Soul-mobile\.\d+\.apk$/);
      await snap('download');
      await page.locator('article summary').first().click();
      await page.locator('.help summary').first().click();
      await fit();
      await guides(page,fit,width,snap);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS',width,height);
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
