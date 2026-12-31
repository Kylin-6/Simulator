// Run against a dedicated, isolated Play-ARTINX-Soul loopback server.
// node scripts/guide_league_smoke.cjs URL BROWSER [SCREENSHOT_DIRECTORY]
// All driving and handoffs use the visible HUD, keyboard, and mouse.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {cockpit,buyRounds,capturePointer,turnMouse,aimAtInfantry,infantryPose,assertContinuous}=require('./guide_smoke.cjs');
const [url,executablePath,out]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');

async function run(browser){
  if(out)await fs.mkdir(out,{recursive:true});
  const viewport={width:1280,height:720};
  const page=await browser.newPage({viewport});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('/api/drive/start'))errors.push('unexpected regular match');});
  const live=page.locator('.guide-live');
  const snap=async label=>{
    if(out)await page.screenshot({path:path.join(out,'league-'+label+'.png'),timeout:8000});
  };
  const stage=(name,arrived)=>page.locator('.guide-live[data-scene="'+name+'"]'+
    (arrived===undefined?'':'[data-arrived="'+arrived+'"]')).waitFor({state:'attached',timeout:16000});
  const robot=id=>page.evaluate(id=>window.soulMotion.frame.robots.find(r=>r.id===id),id);
  const blue=()=>page.evaluate(()=>window.soulMotion.frame.teams.blue.control);
  const state=()=>page.evaluate(()=>{
    const live=document.querySelector('.guide-live');
    const f=window.soulMotion?.frame;
    return {
      scene:live?.dataset.scene,arrived:live?.dataset.arrived==='true',
      keys:live?.querySelector('.guide-bind kbd')?.textContent,
      route:live?.querySelector('.guide-direction')?.textContent,
      robots:f?.robots.filter(r=>['red-3','red-1','blue-3'].includes(r.id)).map(r=>
        [r.id,+r.x.toFixed(3),+r.y.toFixed(3),+r.aim.toFixed(2),r.hp,r.ammo,r.launcher]),
      control:f?.teams.blue.control,clock:f?.remaining,point:f?.zones.central.owner
    };
  });
  const down=new Set();
  const keys=async wanted=>{
    for(const key of down)if(!wanted.includes(key)){await page.keyboard.up(key);down.delete(key);}
    for(const key of wanted)if(!down.has(key)){await page.keyboard.down(key);down.add(key);}
  };
  const drive=async scene=>{
    await stage(scene,false);
    const start=Date.now();
    let last=0;
    try{
      while(true){
        const s=await state();
        if(s.scene!==scene||s.arrived)break;
        if(Date.now()-last>2300){console.log('driving',JSON.stringify(s));last=Date.now();}
        assert.ok(Date.now()-start<24000,'Unable to reach '+scene);
        assert.ok(s.route,'Missing route to '+scene);
        const steering=s.keys.match(/[WASD]/g);
        assert.ok(steering,'Missing movement keys '+s.keys);
        await keys([...(scene==='drive'?['c']:[]),...steering.map(k=>k.toLowerCase())]);
        await page.waitForTimeout(55);
      }
    }finally{await keys([]);}
    if(scene!=='drive')await stage(scene,true);
    console.log('arrived',JSON.stringify(await state()));
  };
  const fire=async (size,slot)=>{
    const before=await robot('blue-3');
    const rounds=(await robot('red-'+slot)).ammo;
    await aimAtInfantry(page,slot);
    try{
      await page.waitForTimeout(450);
      await snap('aim-'+size);
      await page.mouse.down();
      const trace=live.locator('.guide-trace');
      await trace.waitFor({timeout:12000});
      assert.match(await trace.innerText(),new RegExp('^'+size+' mm'));
      assert.equal(await live.getAttribute('data-follow'),'true');
      await page.mouse.up();
      await page.waitForTimeout(440);
      await snap('flight-'+size);
    }finally{
      await page.mouse.up();await page.mouse.up({button:'right'});
    }
    await stage('transfer');
    const after=await robot('blue-3');
    assert.ok(after.hp<before.hp);
    assert.ok((await robot('red-'+slot)).ammo<rounds);
    assert.equal(after.alive,size===17);
    console.log('shot',size,before.hp,'->',after.hp,'HP');
    await page.waitForTimeout(480);
    await snap('flyover-'+size);
  };
  try{
    await page.goto(url);
    await page.locator('.guide-briefing').waitFor({timeout:80000});
    for(let n=0;n<5;n++)await page.locator('.brief-next').click();
    await page.locator('.brief-ul').click();
    await page.waitForFunction(()=>window.soulMotion?.mode==='fpv'&&window.soulMotion.frame?.court.name==='rmul2027',null,{timeout:80000});
    await live.locator('.guide-content').waitFor();
    await cockpit(page,true,false);
    const origin=await robot('red-3');
    await buyRounds(page,page,false,snap);
    await capturePointer(page);
    await snap('depart');
    await drive('drive');
    await stage('spin');
    const first=await infantryPose(page);
    assert.ok(Math.hypot(first.x-origin.x,first.y-origin.y)>.4);
    await stage('spin',false);
    assertContinuous(first,await infantryPose(page));
    // Locked mouse movement turns the lens without firing.
    await capturePointer(page);
    const yaw=(await robot('red-3')).aim;
    await turnMouse(page,.28);
    await page.waitForFunction(yaw=>Math.abs(window.soulMotion.frame.robots.find(r=>r.id==='red-3').aim-yaw)>.1,yaw,{timeout:5500});
    assert.equal((await robot('red-3')).ammo,50);
    await drive('spin');
    await keys(['Shift']);await stage('duel');await keys([]);
    await drive('duel');
    await fire(17,3);
    const infantry=await robot('red-3');
    await stage('fit');
    await drive('fit');
    await capturePointer(page);
    await keys(['j']);
    await page.waitForFunction(()=>window.soulMotion.frame.robots.find(r=>r.id==='red-1').launcher==='fitted',null,{timeout:11000});
    await keys([]);
    await snap('fit');
    await page.mouse.down();await page.waitForTimeout(100);await page.mouse.up();
    await stage('heavy');
    assert.equal((await robot('red-1')).launcher,'installed');
    assert.equal((await state()).point,null,'Central control point captured before training');
    await drive('heavy');
    const control=await blue();
    await fire(42,1);
    assert.equal(control,600);
    await stage('league',false);
    const returned=await robot('red-3');
    assert.ok(Math.hypot(returned.x-infantry.x,returned.y-infantry.y)<.3,'Infantry moved during handoff');
    assert.equal(await blue(),3);
    assert.equal((await state()).point,null);
    await drive('league');
    await keys(['Tab']);
    await page.locator('.battle-report').waitFor({timeout:4000});
    await snap('point');
    await keys([]);
    await live.locator('.cer-victory.red').waitFor({timeout:16000});
    const result=await page.evaluate(()=>{
      const f=window.soulMotion.frame;
      return [f.status,f.winner,f.zones.central.owner,f.teams.blue.control,f.reason];
    });
    assert.deepEqual(result,['finished','red','red',0,'control_zero']);
    await page.waitForTimeout(2300);await snap('victory');
    await page.waitForFunction(()=>!document.pointerLockElement,null,{timeout:5000});
    await live.locator('.vic-next').click();
    const recap=live.locator('.cer-results');
    await recap.waitFor();await page.waitForTimeout(1200);
    assert.match(await recap.innerText(),/剩余控制度/);
    assert.equal((await recap.locator('.res-base b').allInnerTexts()).at(-1),'0');
    await snap('control');
    await recap.getByRole('button',{name:'返回个人结算'}).click();
    await live.locator('.drive-recap').getByRole('button',{name:'调整阵容'}).click();
    await page.locator('.bay-prepare .competition-picker').waitFor();
    assert.equal(await page.locator('.pilot-guide').count(),0);
    await snap('deploy');
    assert.deepEqual(errors,[]);
    console.log('RMUL OK',result);
  }catch(err){
    console.error('Failure',errors,JSON.stringify(await state().catch(()=>null)),await live.innerText({timeout:1000}).catch(()=>''));
    await snap('failure');throw err;
  }finally{await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  try{await run(browser);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
