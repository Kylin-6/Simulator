// Isolated fixture: run the opening purchase, ore and exchange from the
// production bundle. Only shorten the lesson list, never set robot positions.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {buyRounds,capturePointer}=require('./guide_smoke.cjs');
const [url,executablePath,out]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');
const full=['drive','spin','duel','rune','climb','jump','ore','exchange','command','sentry','outpost','point','fortress','fit','heavy','base'];
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(15000);
  const snap=async label=>{if(out)await page.screenshot({path:path.join(out,'ore-'+label+'.png')});};
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const manifest=await (await page.request.get(new URL('release.json',url).href)).json();
  const script=Object.keys(manifest.files).find(f=>f.startsWith('assets/GuideMatchView-')&&f.endsWith('.js'));
  assert(script);
  await page.route(new URL(script,url).href,async route=>{
    const response=await route.fetch(),body=await response.text();
    assert(body.includes(JSON.stringify(full)));
    await route.fulfill({response,body:body.replace(JSON.stringify(full),JSON.stringify(['drive','ore','exchange']))});
  });
  const live=page.locator('.guide-live');
  const at=scene=>page.locator('.guide-live[data-scene="'+scene+'"]').waitFor({state:'attached'});
  const pose=()=>page.evaluate(()=>{
    const frame=window.soulMotion?.frame;
    const r=frame?.robots.find(r=>r.id==='red-1');
    if(!r)return;
    const {x,y,aim,heading,radius,carried_units}=r;
    const wall=frame.court.obstacles.find(o=>o.id==='red_kerb_1'&&y>=o.y&&y<=o.y+o.h);
    const units=frame.teams.red.resource_units;
    const rackY=units?.reduce((sum,u)=>sum+u.bore[1],0)/units?.length;
    const clearance=wall?Math.min(wall.x-x,frame.court.height-y)-radius:null;
    return {x,y,aim,heading,carried_units,rackY,clearance};
  });
  try{
    await page.goto(url);await page.locator('.brief-next').waitFor({timeout:80000});
    await page.locator('.brief-next').click();
    await page.waitForTimeout(3100);await snap('host');
    for(let i=1;i<5;i++)await page.locator('.brief-next').click();
    await page.locator('.brief-uc').click();
    await page.locator('.guide-content').waitFor({timeout:80000});
    await buyRounds(page,page,false,async()=>{});await capturePointer(page);
    await page.keyboard.down('c');await page.keyboard.down('w');await at('transfer');
    await page.keyboard.up('w');await page.keyboard.up('c');
    await page.waitForTimeout(650);await snap('transfer');
    await at('ore');await capturePointer(page);
    const start=await pose();console.log('start',start);await snap('start');
    assert.ok(start.clearance>0,'Heavy overlaps the kerb or field boundary at handoff');
    assert.ok(Math.abs(start.y-start.rackY)<.055,'Heavy starts off the physical dispenser centreline');
    assert.ok(Math.cos(start.heading)<-.989,'Heavy starts facing away from the rack');
    await page.keyboard.down('w');
    await page.locator('.guide-live[data-arrived="true"]').waitFor({state:'attached'});
    await page.keyboard.up('w');
    await page.waitForTimeout(750);
    const parked=await pose();console.log('parked',parked);await snap('parked');
    assert.ok(parked.x<start.x&&Math.abs(parked.y-start.rackY)<.055,'Did not drive to the dispenser');
    await page.keyboard.down('w');await page.waitForTimeout(720);await page.keyboard.up('w');
    const held=await pose();
    assert.ok(Math.hypot(held.x-parked.x,held.y-parked.y)<.025,'Forward input pushed into the rack');
    await page.keyboard.down('i');await page.waitForTimeout(420);await snap('clamp');
    await at('exchange');await page.keyboard.up('i');await snap('loaded');
    assert.equal((await pose()).carried_units,1);
    await page.keyboard.down('s');await page.waitForTimeout(750);await page.keyboard.up('s');
    const exit=await pose();console.log('exit',exit);
    assert.ok(exit.x-parked.x>.1);
    assert.deepEqual(errors,[]);
  }catch(e){console.error(errors,await pose(),await live.innerText().catch(()=>''));await snap('failure');throw e;}
  finally{await browser.close();}
})();
