const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path');
const url=process.argv[2];
assert.equal(new URL(url).hostname,'127.0.0.1');
const {aimAtInfantry,capturePointer,buyRounds}=require('./guide_smoke.cjs');
(async()=>{
  const browser = await chromium.launch({headless:true,executablePath:process.argv[3]??'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--mute-audio','--enable-gpu']});
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  const snap=async(label)=>process.argv[4]&&p.screenshot({path:path.join(process.argv[4],'uc-quick-'+label+'.png')});
  const errors=[];
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  p.on('response',r=>{if(r.url().includes('GuideMatchView'))console.log(r.status(),r.url())});
  const info=()=>p.evaluate(()=>{
    const f=window.soulMotion?.frame;
    return {duration:f?.duration,time:f?.time,tick:f?.tick,status:f?.status,winner:f?.winner,scene:document.querySelector('.guide-live')?.dataset.scene,hud:document.querySelector('.guide-loading')?.innerText,locked:!!document.pointerLockElement};
  });
  try{
    // Set the duration only in this isolated browser. The regular rune
    // checkpoint starts at 25 seconds. Real damage and winner calculation
    // run without overrides through the remaining 5 seconds.
    await p.addInitScript(()=>{
      const post=Worker.prototype.postMessage;
      Worker.prototype.postMessage=function(data,...args){
        if(data?.op==='init'&&data.guide===true&&data.map==='rmuc2027')data={...data,duration:30};
        return post.call(this,data,...args)
      };
    });
    await p.goto(url);
    for(const pg of ['intro','simulator','match','field','victory'])
      await p.locator('.guide-briefing[data-page="'+pg+'"] .brief-next').click();
    await p.locator('.brief-uc').click();
    await p.waitForFunction(()=>window.soulMotion?.mode==='fpv'&&window.soulMotion.frame?.court.name==='rmuc2027');
    const scene=async(name,arrived)=>p.locator('.guide-live[data-scene="'+name+'"]'+(arrived===true?'[data-arrived="true"]':'')).waitFor({state:'attached',timeout:18000});
    await scene('drive');
    await p.locator('.guide-content').waitFor();
    await buyRounds(p,p,false,async()=>{});
    await capturePointer(p);
    await p.keyboard.down('c');await p.keyboard.down('w');
    await scene('spin');await p.keyboard.up('c');
    await scene('spin',true);await p.keyboard.up('w');await p.keyboard.down('Shift');
    await scene('duel');await p.keyboard.up('Shift');
    await p.keyboard.down('w');await scene('duel',true);await p.keyboard.up('w');
    await aimAtInfantry(p,3);await p.waitForTimeout(400);await p.mouse.down();
    await p.locator('.guide-trace').waitFor({timeout:8000});
    await p.mouse.up();await p.mouse.up({button:'right'});
    await scene('rune');await capturePointer(p);
    await p.waitForTimeout(850);
    console.log('UC before report',await info());
    await snap('before');
    const victory=p.locator('.cer-victory');
    await victory.waitFor({timeout:20000});await p.waitForFunction(()=>!document.pointerLockElement);
    const result=await info();assert.equal(result.duration,30);assert.equal(result.time,30);
    assert.equal(result.status,'finished');
    assert.equal(await p.locator('.guide-copy,.guide-crossing,.guide-loading').count(),0);
    assert.equal(await victory.locator('.vic-title').innerText(),result.winner==='red'?'红方胜利':result.winner==='blue'?'蓝方胜利':'双方平局');
    await p.waitForTimeout(2300);await snap('victory');
    await victory.locator('.vic-next').click();
    const recap=p.locator('.cer-results');
    await recap.waitFor();
    await p.waitForTimeout(1300);
    assert.match(await recap.innerText(),/累计控制度/);
    const hp=await p.evaluate(()=>['red','blue'].map(id=>Math.ceil(window.soulMotion.frame.bases[id].hp)));
    assert.deepEqual((await recap.locator('.res-base b').allInnerTexts()).map(Number),hp);
    await snap('result');
    await p.setViewportSize({width:844,height:390});await p.waitForTimeout(500);await snap('compact');
    await recap.getByRole('button',{name:'返回个人结算'}).click();
    await p.setViewportSize({width:1280,height:800});await p.waitForTimeout(500);
    await snap('personal');
    await p.locator('.drive-recap').getByRole('button',{name:'再来一局'}).click();
    await scene('drive');await p.locator('.guide-content').waitFor();
    console.log('retry',await info());await snap('retry');assert.deepEqual(errors,[]);
  }catch(e){ console.error('failed',await info());await snap('diagnostic');throw e}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
