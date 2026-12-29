// node scripts/drive_fps.cjs <browser executable> [balanced|performance|high] [seconds]
// Use a production build, an isolated match and the browser's normal refresh limit.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {chromium}=require('playwright');
const [executablePath,quality='balanced',duration='60']=process.argv.slice(2);
assert.ok(executablePath&&['balanced','performance','high'].includes(quality));
assert.ok(Number.isInteger(+duration)&&+duration>=10);

function summary(samples){
  const sorted=samples.slice().sort((a,b)=>a-b);
  const percentile=p=>+sorted[Math.ceil(p*sorted.length)-1].toFixed(2);
  return {frames:samples.length,fps:+(1000*samples.length/samples.reduce((a,b)=>a+b,0)).toFixed(1),
    medianMs:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),maxMs:percentile(1),
    over20ms:samples.filter(t=>t>20).length};
}
async function test(){
  const cwd=require('./test_directory.cjs')('test-drive-fps-');
  const exe=path.resolve('player/target/release',process.platform==='win32'?'artinx-player.exe':'artinx-player');
  const child=spawn(exe,['--dist',path.resolve('frontend/dist'),'--port','0'],{
    cwd,env:{...process.env,RMUC_USER_DATA:cwd},windowsHide:true,stdio:['ignore','pipe','inherit']});
  let browser;
  try{
    const url=await new Promise((resolve,reject)=>{
      child.once('error',reject);
      child.once('exit',code=>reject(Error('player exit '+code)));
      child.stdout.once('data',data=>resolve(String(data).trim().split(' ').pop()));
    });
    assert.equal(new URL(url).hostname,'127.0.0.1');
    browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--enable-gpu']});
    const viewport={width:2560,height:1440},page=await browser.newPage({viewport});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(50000);
    await page.addInitScript(quality=>localStorage.setItem('soul.player.options.v1',JSON.stringify({quality})),quality);
    await page.goto(url);
    const press=name=>page.getByRole('button',{name}).first().click();
    await page.waitForSelector('.bay-modes');
    await page.locator('.bay-loading').waitFor({state:'hidden'});
    await press('开始游戏');
    await press('RMUC · 5V5');
    await page.locator('[data-team="red"] [data-slot="4"]').click();
    await press('开始比赛');
    await press('跳过展示');
    await press('进入倒计时');
    await page.waitForFunction(()=>window.soulDiagnostics?.().tick>=1);
    await page.evaluate(()=>{
      const samples=[],motion=window.soulMotion;
      let last=performance.now(),frame=motion.frameNo;
      function sample(){
        const now=performance.now();
        if(frame!==motion.frameNo){
          samples.push(now-last);
          last=now;frame=motion.frameNo;
        }
        requestAnimationFrame(sample);
      }
      window.driveSamples=samples;
      requestAnimationFrame(sample);
    });
    await page.waitForFunction(()=>window.soulDiagnostics().tick>=24);
    await page.keyboard.press('o');
    await page.locator('.pilot-ammo-stepper button:enabled').last().click();
    await page.locator('.pilot-ammo-confirm').click();
    await page.waitForFunction(()=>soulMotion.frame.robots.find(r=>r.id==='red-4').ammo>0);
    await page.mouse.click(viewport.width/2,viewport.height/2);
    await page.waitForFunction(()=>!!document.pointerLockElement);
    const start=await page.evaluate(()=>({ammo:soulMotion.frame.robots.find(r=>r.id==='red-4').ammo,
      robots:soulDiagnostics().robots,tick:soulDiagnostics().tick,at:driveSamples.length}));
    assert.equal(start.robots,10);
    await page.keyboard.down('w');
    for(let i=0;i<+duration;i++){
      if(i===3)await page.keyboard.up('w');
      if(i%6===1){await page.keyboard.down('ArrowRight');await page.mouse.down();}
      if(i%6===2){await page.keyboard.up('ArrowRight');await page.mouse.up();}
      if(i%6===4)await page.keyboard.down('ArrowLeft');
      if(i%6===5)await page.keyboard.up('ArrowLeft');
      await page.waitForTimeout(1000);
    }
    const {samples,shot,tick,dpr}=await page.evaluate(()=>({samples:driveSamples,
      shot:soulMotion.frame.robots.find(r=>r.id==='red-4').last_shot_time,
      tick:soulDiagnostics().tick,dpr:soulDebug.gl.getPixelRatio()}));
    assert.ok(shot>0&&tick>start.tick);
    assert.deepEqual(errors,[]);
    const build=(await (await fetch(new URL('build.txt',url))).text()).trim();
    console.log({build,quality,viewport,dpr,robots:start.robots,tick,shot,
      openingAndPurchase:summary(samples.slice(0,start.at)),driving:summary(samples.slice(start.at)),all:summary(samples)});
  }finally{
    await browser?.close();
    if(child.kill())await new Promise(resolve=>child.once('exit',resolve));
  }
}
test().catch(e=>{console.error(e);process.exitCode=1;});
