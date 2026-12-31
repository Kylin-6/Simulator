// Count actual rendered court frames over live input. Do not use simulator ticks
// as a proxy for render rate. Run alone on the isolated loopback build.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {buyRounds,capturePointer,aimAtInfantry}=require('./guide_smoke.cjs');
const [url,executablePath]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(24000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const begin=()=>page.evaluate(()=>{
    const samples=[],live=document.querySelector('.guide-live');
    let prev=-1,done=false;
    const watch=t=>{
      const m=window.soulMotion,n=m.frameNo;
      if(prev!==n){
        prev=n;
        const r=m.frame.robots.find(r=>r.id==='red-3');
        samples.push([t,n,Math.hypot(r.vx,r.vy),live.dataset.follow,live.dataset.scene,r.ammo]);
      }
      if(!done)requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    window.finishSample=()=>{done=true;return samples;};
  });
  const end=async name=>{
    const records=await page.evaluate(()=>window.finishSample());
    const samples=records.filter(r=>name==='drive'?r[2]>.15&&r[3]==='false':name==='projectile'?r[3]==='true':true);
    assert.ok(samples.length>3,name+' missing frames');
    const first=samples[0],last=samples.at(-1),intervals=samples.slice(1).map((p,i)=>p[0]-samples[i][0]).sort((a,b)=>a-b);
    console.log(JSON.stringify({name,frames:last[1]-first[1],ms:Math.round(last[0]-first[0]),fps:+(1000*(last[1]-first[1])/(last[0]-first[0])).toFixed(1),
      p95ms:+intervals[Math.floor(intervals.length*.95)].toFixed(1),maxMs:+intervals.at(-1).toFixed(1),ammo:[first[5],last[5]]}));
  };
  const hold=async (key,test)=>{
    await page.keyboard.down(key);
    try{await test();}finally{await page.keyboard.up(key);}
  };
  const stage=(s,flag,value=true)=>page.waitForFunction(([s,flag,value])=>{
    const el=document.querySelector('.guide-live');
    return el.dataset.scene===s&&el.dataset[flag]===String(value);
  },[s,flag,value]);
  const drive=async s=>{
    const held=new Set();
    try{
      const start=Date.now();
      while(true){
        const hint=await page.locator('.guide-live').evaluate((el,scene)=>el.dataset.scene!==scene||el.dataset.arrived==='true'?null:el.querySelector('.guide-bind kbd')?.textContent,s);
        if(hint==null)break;
        assert.ok(Date.now()-start<14000,'missed '+s);
        const key=hint.match(/[WASD]/g)??[];
        for(const k of held)if(!key.includes(k)){held.delete(k);await page.keyboard.up(k.toLowerCase());}
        for(const k of key)if(!held.has(k)){held.add(k);await page.keyboard.down(k.toLowerCase());}
        await page.waitForTimeout(60);
      }
    }finally{for(const k of held)await page.keyboard.up(k.toLowerCase());}
    if(s!=='drive')await stage(s,'arrived');
  };
  try{
    await page.goto(url);console.log('Game build',await page.evaluate(async()=>(await (await fetch('/release.json')).json()).build));
    await page.locator('.brief-next').waitFor({timeout:90000});
    for(let i=0;i<5;i++)await page.locator('.brief-next').click();
    await page.locator('.brief-uc').click();
    console.log('Loading first person');
    await page.locator('.guide-content').waitFor({timeout:45000});
    await buyRounds(page,page,false,async()=>{});await capturePointer(page);
    await page.waitForTimeout(2000);
    console.log(await page.evaluate(()=>{
      const {refreshHz,targetHz,effectiveDpr,triangles}=window.soulRender;
      return {refreshHz,targetHz,effectiveDpr,triangles,canvas:document.querySelectorAll('canvas').length};
    }));
    await begin();
    // Drive, lift the throttle and accelerate through a live checkpoint.
    await hold('c',()=>hold('w',()=>page.locator('.guide-live[data-scene="spin"]').waitFor({state:'attached'})));
    await page.waitForTimeout(200);
    await page.locator('.guide-live[data-scene="spin"]').waitFor({state:'attached'});await drive('spin');
    await end('drive');
    await hold('Shift',()=>page.locator('.guide-live[data-scene="duel"]').waitFor({state:'attached'}));
    await drive('duel');
    await page.waitForTimeout(420);
    await hold('ArrowDown',()=>page.waitForTimeout(65));
    await begin();
    await aimAtInfantry(page,3);
    await page.waitForTimeout(1400);await page.mouse.down();
    await stage('duel','follow');
    await end('aim-and-fire');
    await page.mouse.up();await page.mouse.up({button:'right'});
    await begin();
    await stage('transfer','transfer');
    await end('projectile');
    await begin();
    await stage('rune','arrived',false);
    await end('transfer');
    assert.deepEqual(errors,[]);
  }catch(e){
    console.error(errors,await page.evaluate(()=>({driving:document.querySelector('.guide-copy')?.innerText,robots:window.soulMotion?.frame?.robots.filter(r=>r.slot===3).map(({x,y,aim,pitch})=>[x,y,aim,pitch])})));
    throw e;
  }finally{await browser.close();}
})()
