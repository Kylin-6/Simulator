// node scripts/web_play_smoke.cjs <URL ending in /play/> [browser executable] [screenshots directory] [--current]
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const [url, executablePath, screenshots] = process.argv.slice(2);
const current=process.argv.includes('--current');
const base = new URL('./', url);
const site = new URL('../', base);

async function check(browser, mobile, portrait=false) {
  const mode = portrait ? 'portrait' : mobile ? 'touch' : 'desktop';
  const viewport = portrait ? {width:390,height:678} : mobile ? {width:844,height:390} : {width:1440,height:900};
  const page = await browser.newPage({viewport, hasTouch:mobile, isMobile:mobile, locale:'zh-CN'});
  page.setDefaultTimeout(base.protocol==='https:'?240000:90000);
  const errors = [], loaded = new Set();
  const report = message => {errors.push(message); console.error(mode, message);};
  page.on('pageerror', error=>report(error.message));
  page.on('websocket', socket=>report('Unexpected WebSocket: ' + socket.url()));
  function response(r) {
    if (new URL(r.url()).protocol === 'blob:') return; // Locally decoded model textures.
    const request = r.request();
    if (!r.url().startsWith(base.href) || request.method() !== 'GET' || r.status() >= 400) {
      report(request.method() + ' ' + r.status() + ' ' + r.url());
    }
    loaded.add(new URL(r.url()).pathname);
  }
  page.context().on('response', response);
  const snap = name => screenshots && page.screenshot({path:path.join(screenshots, mode+'-'+name+'.png')});
  let game = page.mainFrame();
  try {
    await page.goto(url);
    await page.waitForSelector('#soul-landscape, .bay-modes');
    const landscape = await page.$('#soul-landscape');
    if (landscape) game = await landscape.contentFrame();
    const center=async element=>{
      const box=await element.evaluate(el=>{
        const rect=el.getBoundingClientRect();
        return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
      });
      if(!landscape)return box;
      return landscape.evaluate((el,point)=>{
        const root=el.parentElement.getBoundingClientRect();
        const offset=new DOMMatrix(getComputedStyle(el).transform).transformPoint(point);
        return {x:root.x+offset.x,y:root.y+offset.y};
      },box);
    };
    const use = async element => {
      if(!mobile)return element.click();
      await element.waitFor();
      const {x,y}=await center(element);
      return page.touchscreen.tap(x,y);
    };
    const press = name => use(game.getByRole('button',{name}).first());
    const ready = async () => {
      await game.locator('.bay-modes').waitFor();
      await game.locator('.soul-arrival').waitFor({state:'hidden'});
      await game.locator('.bay-loading').waitFor({state:'hidden'});
    };
    await ready();
    if(await game.locator('.pilot-guide').count())await press('跳过教程');
    assert.equal(await game.evaluate(()=>window.soulDiagnostics().mode), 'training');
    assert.doesNotMatch(await game.locator('.bay-modes').innerText(), /多人联机|比赛回放/);
    assert.ok(await game.getByRole('button',{name:'线上房间'}).isVisible());
    console.log(mode, 'training menu loaded');
    if(portrait){
      assert.ok(landscape,'Portrait touch screens must use landscape game coordinates');
      const fit=async()=>{
        await game.waitForFunction(()=>innerWidth>innerHeight);
        assert.equal(await page.locator('#soul-landscape').count(),1);
        const box=await landscape.boundingBox();
        const view=page.viewportSize();
        assert.ok(Math.abs(view.width-box.width)<2&&Math.abs(view.height-box.height)<2);
        console.log(mode,view,await game.evaluate(()=>[innerWidth,innerHeight]));
      };
      await fit();
      const identity=await game.evaluate(()=>performance.timeOrigin);
      await page.setViewportSize({width:678,height:390});
      await page.waitForFunction(()=>getComputedStyle(document.getElementById('soul-landscape')).transform==='none');
      await fit();
      await page.setViewportSize(viewport);
      await page.waitForFunction(()=>getComputedStyle(document.getElementById('soul-landscape')).transform!=='none');
      await fit();
      assert.equal(await game.evaluate(()=>performance.timeOrigin),identity);
    }
    await snap('menu');
    const start=game.getByRole('button',{name:'开始游戏',exact:true});
    if(await start.isVisible()){
      await use(start);
      await press('RMUC · 5V5');
    }else await press('单人训练');
    if(current){
      for(const team of ['red','blue']){
        const rail=game.locator('[data-team="'+team+'"]');
        assert.ok(await rail.isVisible());
        assert.equal(await rail.locator('[data-slot]').count(),5);
      }
      await game.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('/assets/audio/pick-bgm.mp3')));
    }
    const side = mobile ? '蓝方' : '红方';
    const team = mobile ? 'blue' : 'red';
    await use(game.locator('[aria-label="驾驶阵营"]').getByRole('button',{name:side,exact:true}));
    const seat = game.locator('[aria-label="'+side+'机位"] [data-slot="7"]');
    await use(seat);
    assert.equal(await seat.getAttribute('data-control'), 'player');
    await game.locator('[data-model-picker]').selectOption('2773');
    await snap('seat');
    await press('开始比赛');
    const pick=async()=>{
      await game.waitForFunction(()=>window.soulDiagnostics?.().audio?.cue==='pick',null,{timeout:20000});
      const audio=await game.evaluate(()=>window.soulDiagnostics().audio);
      assert.equal(audio.file,'/assets/audio/pick-bgm.mp3');
      return audio;
    };
    // The match diagnostics become available after the engine and scene have loaded.
    await game.getByRole('button',{name:'跳过展示'}).first().waitFor();
    const intro=current?await pick():null;
    await press('跳过展示');
    if(current){
      await game.locator('.drive-inspection').waitFor();
      const check=await pick();
      assert.equal(check.starts,intro.starts);
      assert.ok(check.position>=intro.position);
      console.log(mode,'selection, intro, inspection',intro.position,check.position,check.file);
    }
    await press('进入倒计时');
    await game.waitForFunction(()=>window.soulMotion?.frame?.tick >= 10);
    const me = () => game.evaluate(team=>window.soulMotion.frame.robots.find(r=>r.team===team && r.slot===7), team);
    const initial = await me();
    assert.equal(initial.model_slot, 2773);
    const stats = await game.evaluate(()=>window.soulDiagnostics());
    if(current){
      await game.waitForFunction(()=>window.soulDiagnostics().audio.cue==='match',null,{timeout:20000});
      assert.equal(await game.evaluate(()=>window.soulDiagnostics().audio.file),'/assets/audio/match-bgm.mp3');
    }
    assert.equal(stats.team,team);
    assert.equal(stats.slot,7);
    assert.equal(stats.robots,10);
    console.log(mode, 'match started', stats.robots, 'robots');
    await snap('drive');
    const verify = () => game.waitForFunction(({id,x,y,ammo})=>{
      const r = window.soulMotion.frame.robots.find(robot=>robot.id===id);
      return Math.hypot(r.x-x,r.y-y)>.1 && r.ammo<ammo;
    }, initial, {timeout:15000});
    if (mobile) {
      const client = await page.context().newCDPSession(page);
      const send = (type,touchPoints) => client.send('Input.dispatchTouchEvent',{type,touchPoints});
      const centre = async (selector,id)=>{
        return {...await center(game.locator(selector)),id};
      };
      const stick = await centre('.touch-stick',1), fire = await centre('.touch-shoot',2);
      await send('touchStart',[stick]);
      await send('touchStart',[stick,fire]);
      const rotated=landscape&&await landscape.evaluate(el=>getComputedStyle(el).transform!=='none');
      await send('touchMove',[rotated?{...stick,x:stick.x+43}:{...stick,y:stick.y-43},fire]);
      await verify();
      await send('touchEnd',[]);
      await press('暂停');
    } else {
      assert.equal(await game.locator('.touch-stick').count(),0);
      await page.mouse.click(viewport.width/2, viewport.height/2);
      await game.waitForFunction(()=>!!document.pointerLockElement);
      await page.keyboard.down('w');
      await page.mouse.down();
      await verify();
      await page.mouse.up();
      await page.keyboard.up('w');
      await page.keyboard.press('p');
    }
    await game.locator('.drive-menu').waitFor();
    const final = await me();
    await press('退出驾驶');
    await press('确认结束比赛');
    await game.locator('.drive-recap').waitFor();
    await snap('result');
    await press('返回首页');
    await ready();
    for (const file of ['api/health','api/drive/models','api/custom-models','profiles.json','soul_mobile.wasm',
      'assets/map-rmuc2027-terrain.glb']) {
      assert.ok(loaded.has(new URL(file,base).pathname), 'Missing request for '+file);
    }
    page.context().off('response',response);
    const [home] = await Promise.all([page.waitForResponse(site.href),press('返回官网')]);
    assert.equal(home.status(),200, site.href);
    await page.waitForURL(site.href);
    assert.deepEqual(errors,[]);
    console.log('PASS',mode,team,initial.model_slot,loaded.size,'paths',
      Math.hypot(initial.x-final.x,initial.y-final.y).toFixed(2),'m',initial.ammo-final.ammo,'shots');
  } catch (error) {
    console.error((await game.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(-600));
    await snap('error');
    throw error;
  } finally {await page.context().close();}
}

(async()=>{
  const browser = await chromium.launch({headless:true, executablePath,
    channel:!executablePath && process.platform==='win32' ? 'msedge' : undefined,
    args:['--mute-audio','--enable-gpu']});
  try {
    await check(browser,true,true);
    if(!process.argv.includes('--portrait-only')){
      await check(browser,false);
      await check(browser,true);
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
