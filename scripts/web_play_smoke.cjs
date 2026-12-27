// node scripts/web_play_smoke.cjs <URL ending in /play/> [browser executable] [screenshots directory]
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const [url, executablePath, screenshots] = process.argv.slice(2);
const base = new URL('./', url);
const site = new URL('../', base);

async function check(browser, mobile) {
  const mode = mobile ? 'touch' : 'desktop';
  const viewport = mobile ? {width:844,height:390} : {width:1440,height:900};
  const page = await browser.newPage({viewport, hasTouch:mobile, isMobile:mobile, locale:'zh-CN'});
  page.setDefaultTimeout(90000);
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
    const use = element => mobile ? element.tap() : element.click();
    const press = name => use(game.getByRole('button',{name}).first());
    const ready = async () => {
      await game.locator('.bay-modes').waitFor();
      await game.locator('.soul-arrival').waitFor({state:'hidden'});
      await game.locator('.bay-loading').waitFor({state:'hidden'});
    };
    await ready();
    assert.equal(await game.evaluate(()=>window.soulDiagnostics().mode), 'training');
    assert.doesNotMatch(await game.locator('.bay-modes').innerText(), /多人联机|比赛回放/);
    console.log(mode, 'training menu loaded');
    await snap('menu');
    await press('单人训练');
    const side = mobile ? '蓝方' : '红方';
    const team = mobile ? 'blue' : 'red';
    await use(game.locator('[aria-label="驾驶阵营"]').getByRole('button',{name:side,exact:true}));
    const seat = game.locator('[aria-label="'+side+'机位"] [data-slot="7"]');
    await use(seat);
    assert.equal(await seat.getAttribute('data-control'), 'player');
    await game.locator('[data-model-picker]').selectOption('2773');
    await snap('seat');
    await press('开始比赛');
    await press('跳过展示');
    await press('进入倒计时');
    await game.waitForFunction(()=>window.soulMotion?.frame?.tick >= 10);
    const me = () => game.evaluate(team=>window.soulMotion.frame.robots.find(r=>r.team===team && r.slot===7), team);
    const initial = await me();
    assert.equal(initial.model_slot, 2773);
    const stats = await game.evaluate(()=>window.soulDiagnostics());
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
        const b = await game.locator(selector).boundingBox();
        return {x:b.x+b.width/2,y:b.y+b.height/2,id};
      };
      const stick = await centre('.touch-stick',1), fire = await centre('.touch-shoot',2);
      await send('touchStart',[stick]);
      await send('touchStart',[stick,fire]);
      await send('touchMove',[{...stick,y:stick.y-43},fire]);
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
    await check(browser,false);
    await check(browser,true);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
