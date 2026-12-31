// node scripts/guide_command_smoke.cjs URL BROWSER [SCREENSHOT_DIRECTORY]
// Exercise the production offline lesson. The isolated page shortens the
// lesson list only. All motion, orders, projectiles and damage come from WASM.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const {buyRounds,capturePointer}=require('./guide_smoke.cjs');
const [url,executablePath,out]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');
const full=['drive','spin','duel','rune','climb','jump','ore','exchange','command','sentry','outpost','point','fortress','fit','heavy','base'];

async function run(browser){
  if(out)await fs.mkdir(out,{recursive:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('/api/drive/start'))errors.push('unexpected regular match');});
  const manifest=await (await page.request.get(new URL('release.json',url).href)).json();
  const script=Object.keys(manifest.files).find(f=>f.startsWith('assets/GuideMatchView-')&&f.endsWith('.js'));
  assert(script);
  await page.route(new URL(script,url).href,async route=>{
    const response=await route.fetch(),body=await response.text();
    assert(body.includes(JSON.stringify(full)));
    await route.fulfill({response,body:body.replace(JSON.stringify(full),JSON.stringify(['drive','command','sentry']))});
  });
  const snap=async name=>{if(out)await page.screenshot({path:path.join(out,'command-'+name+'.png')});};
  const live=page.locator('.guide-live');
  const at=scene=>page.locator('.guide-live[data-scene="'+scene+'"]').waitFor({state:'attached'});
  const title=name=>live.getByRole('heading',{name,exact:true}).waitFor();
  const pose=()=>page.evaluate(()=>{
    const f=window.soulMotion?.frame;
    if(!f)return;
    const d=f.robots.find(r=>r.id==='red-6').drones[0];
    const {state,flight_phase,x,y,z,strikes}=d;
    const {phase,remaining,hits,target}=f.darts.red;
    return {time:f.time,state,flight_phase,x,y,z,strikes,post:f.outposts.blue.hp,base:f.bases.blue.hp,
      phase,remaining,hits,target,views:window.commandProof};
  });
  try{
    await page.goto(url);
    await page.locator('.brief-next').waitFor({timeout:80000});
    for(let i=0;i<5;i++)await page.locator('.brief-next').click();
    await page.locator('.brief-uc').click();
    await live.locator('.guide-content').waitFor({timeout:80000});
    await buyRounds(page,page,false,async()=>{});await capturePointer(page);
    await page.keyboard.down('c');await page.keyboard.down('w');
    await at('transfer');
    await page.keyboard.up('w');await page.keyboard.up('c');
    await at('command');
    const start=await pose();
    // Observe exactly what was submitted to WebGL, including per-lens
    // visibility. This hook never changes the camera or game state.
    await page.evaluate(()=>{
      const scene=window.courtScene;
      const hangar=window.soulMotion.frame.robots.find(r=>r.id==='red-6');
      const body=scene.getObjectByName(hangar.drones[0].id);
      const dart=scene.getObjectByName('DartFlight0');
      const previous=scene.onAfterRender;
      const proof=window.commandProof={fpv:0,chase:0,dart:0,invalid:0,events:[]};
      const projected=body.position.clone();
      const inFrame=camera=>{
        projected.project(camera);
        return Math.max(Math.abs(projected.x),Math.abs(projected.y))<.85&&Math.abs(projected.z)<1;
      };
      const events=new Set();
      scene.onAfterRender=function(renderer,world,camera){
        previous.call(this,renderer,world,camera);
        const frame=window.soulMotion.frame;
        const p=camera.position;
        if(!Number.isFinite(p.x+p.y+p.z+camera.quaternion.w))proof.invalid++;
        const distance=p.distanceTo(body.position);
        const post=frame.outposts.blue;
        projected.set(post.x-frame.court.width/2,post.armor_plates[0].center[2],post.y-frame.court.height/2);
        if(distance<.002&&!body.visible&&inFrame(camera))proof.fpv++;
        projected.copy(body.position);
        if(distance>.8&&distance<1.35&&body.visible&&inFrame(camera)&&document.querySelector('.guide-step h2')?.textContent==='等装甲转到正面')proof.chase++;
        projected.copy(dart.position);
        if(dart.visible&&frame.darts.red.flights.length&&p.distanceTo(dart.position)<1.7&&inFrame(camera))proof.dart++;
        for(const e of frame.events){
          if(!['drone_strike','dart_launch','dart_hit','dart_miss'].includes(e.type)||e.team!=='red')continue;
          const key=e.type+e.tick;
          if(!events.has(key)){proof.events.push(e);events.add(key);}
        }
      };
    });
    await snap('01-hangar');
    await page.keyboard.down('w');
    await page.waitForFunction(()=>window.soulMotion.frame.robots.find(r=>r.id==='red-6').drones[0].flight_phase==='launch');
    await page.waitForTimeout(530);
    await snap('01-takeoff');
    await page.waitForFunction(()=>window.commandProof.fpv>=3);
    await snap('02-flight');
    await title('发起突击');await page.keyboard.up('w');
    await snap('03-approach');
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>window.commandProof.chase>=3);
    await snap('04-chase');
    await title('撞中前哨！');await snap('05-strike');
    const impact=await pose();
    console.log('Drone',impact);
    assert(impact.strikes>start.strikes&&impact.post<start.post,'No referee-confirmed drone damage');
    await title('飞镖瞄准基地固定靶');
    await page.keyboard.press('i');
    await page.getByRole('dialog',{name:'飞镖目标'}).waitFor();
    await page.keyboard.press('2');
    await page.locator('.command-darts button[aria-label="基地固定"][aria-pressed="true"]').waitFor();
    await page.keyboard.press('l');
    await page.waitForFunction(()=>window.soulMotion.frame.darts.red.phase==='open');
    await snap('06-launcher');
    await page.keyboard.press('l');
    await page.waitForFunction(()=>window.commandProof.dart>=3);
    await snap('07-launch');
    await page.waitForFunction(()=>{const f=window.soulMotion.frame,r=f.darts.red.flights[0];return r&&f.time-r.fired>1;});
    await snap('08-dart');
    await page.waitForFunction(()=>{const d=window.soulMotion.frame.darts.red;return !d.flights.length&&d.spent?.length;});
    await snap('09-impact');
    const result=await pose();
    console.log('Dart',result);
    assert.equal(result.remaining,start.remaining-1);
    assert.equal(result.target,'fixed');
    assert(result.views.dart>=3&&result.views.invalid===0);
    if(result.hits>start.hits)assert(result.base<start.base);
    await at('transfer');await page.waitForTimeout(520);await snap('10-transfer');
    await at('sentry');await snap('11-sentry');
    assert.deepEqual(errors,[]);
    console.log('Guide command passed');
  }catch(e){
    console.error(errors,await pose().catch(()=>null),await live.innerText({timeout:1500}).catch(()=>''));
    await snap('failure');throw e;
  }
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  try{await run(browser);}finally{await browser.close();}
})();
