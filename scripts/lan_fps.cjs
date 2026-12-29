// node scripts/lan_fps.cjs <browser executable> desktop|touch [seconds]
// One high-quality driver and nine AI in a private Rust match. The touch
// profile exercises browser touch input, not Android WebView or its compositor.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:sleep}=require('node:timers/promises');
const {chromium}=require('playwright');
const [executablePath,mode,seconds='60']=process.argv.slice(2);
assert.ok(executablePath&&['desktop','touch'].includes(mode));
assert.ok(Number.isInteger(+seconds)&&+seconds>=10&&+seconds%5===0);
const touch=mode==='touch',duration=+seconds*1000;

function summarize({times,elapsed,...data}){
  assert.ok(times.length>1&&elapsed>=duration);
  const windows=Array(duration/5000).fill(0);
  for(const t of times)if(t<duration)windows[Math.floor(t/5000)]++;
  // Include the silence before the first and after the last submission.
  // Keep a long stalled frame in the distribution even if a timer ran late.
  const gaps=times.map((t,i)=>t-(times[i-1]??0));
  gaps.push(elapsed-times.at(-1));
  gaps.sort((a,b)=>a-b);
  const round=n=>+n.toFixed(2);
  return {...data,elapsedMs:round(elapsed),frames:times.length,fps:round(times.length*1000/elapsed),
    fiveSecondFps:windows.map(n=>n/5),minWindowFps:Math.min(...windows)/5,
    windowsBelow45:windows.filter(n=>n<225).length,p95Ms:round(gaps[Math.ceil(.95*gaps.length)-1]),
    maxMs:round(gaps.at(-1)),over100ms:gaps.filter(t=>t>100).length};
}

// Measure completed main draws. A skipped animation callback, a UI repaint
// or an extra render target for a sight must not increase the count.
async function measure(ms){
  const {gl,scene,camera}=window.soulDebug,render=gl.render;
  const read=()=>window.soulDiagnostics();
  const a=read(),times=[],sizes=[];
  const antialias=gl.getContext().getContextAttributes().antialias;
  const start=performance.now();
  gl.render=function(s,c){
    const main=s===scene&&c===camera&&!this.getRenderTarget();
    const result=render.apply(this,arguments);
    if(main){
      times.push(performance.now()-start);
      const {width,height}=this.domElement,prev=sizes.at(-1);
      if(!prev||prev.width!==width||prev.height!==height)sizes.push({width,height});
    }
    return result;
  };
  try{
    for(let remaining=ms;remaining>0;remaining=ms-(performance.now()-start)){
      await new Promise(resolve=>setTimeout(resolve,Math.ceil(remaining)));
    }
  }finally{gl.render=render;}
  const elapsed=performance.now()-start,b=read();
  const change=k=>b.network[k]-a.network[k];
  return {times,elapsed,sizes,antialias,robots:a.robots,slot:a.slot,connected:b.connected,
    ticks:b.tick-a.tick,snapshots:change('snapshots'),inputs:change('inputCount'),
    staleInputs:change('staleInputs'),inputTimeouts:change('inputTimeouts'),reconnects:change('reconnects')};
}

async function steer(page,game){
  const session=touch?await page.context().newCDPSession(page):null;
  const stick=touch?await game.locator('.touch-stick').boundingBox():null;
  const look=touch?await game.locator('.touch-look').first().boundingBox():null;
  async function hold(key,ms){
    if(!session){
      await page.keyboard.down(key);
      try{await sleep(ms);}finally{await page.keyboard.up(key);}
      return;
    }
    const move=key==='w',box=move?stick:look;
    const dx=move?0:key==='ArrowRight'?40:-40,dy=move?-box.width*.35:0;
    const event=(type,t)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:
      [{x:box.x+box.width/2+t*dx,y:box.y+box.height/2+t*dy}]});
    const start=performance.now();
    await event('touchStart',0);
    try{
      for(let i=1;i<=24;i++){
        await sleep(Math.max(0,ms*i/24+start-performance.now()));
        await event('touchMove',i/24);
      }
    }finally{await event('touchEnd',1);}
  }
  for(let i=0;i<duration/10000;i++){
    await hold('w',800);await sleep(1800);
    await hold('ArrowRight',900);await sleep(1800);
    await hold('ArrowLeft',900);
    if((i+1)*10000<duration)await sleep(3000);
  }
}

async function run(){
  const cwd=require('./test_directory.cjs')('test-lan-fps-');
  const exe=path.resolve('player/target/release',process.platform==='win32'?'artinx-player.exe':'artinx-player');
  const host=spawn(exe,['--dist',path.resolve('frontend/dist'),'--port','0','--lan'],{
    cwd,env:{...process.env,RMUC_USER_DATA:cwd},windowsHide:true,stdio:['ignore','pipe','inherit']});
  let browser;
  try{
    const url=await new Promise((resolve,reject)=>{
      host.once('error',reject);
      host.once('exit',code=>reject(Error('player exit '+code)));
      host.stdout.once('data',d=>resolve(String(d).trim().split(' ').pop()));
    });
    assert.equal(new URL(url).hostname,'127.0.0.1');
    assert.ok((await (await fetch(new URL('api/health',url))).json()).lan);
    const build=(await (await fetch(new URL('build.txt',url))).text()).trim();
    browser=await chromium.launch({executablePath,headless:true,args:['--enable-gpu','--mute-audio']});
    const viewport=touch?{width:854,height:480}:{width:1600,height:900};
    const page=await browser.newPage({viewport,locale:'zh-CN',hasTouch:touch,deviceScaleFactor:touch?1.5:1});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(180000);
    await page.addInitScript(()=>localStorage.setItem('soul.player.options.v1',
      JSON.stringify({quality:'high',robotDetail:'high',effects:'high'})));
    await page.goto(url);
    const game=touch?await (await page.locator('#soul-landscape').elementHandle()).contentFrame():page;
    const click=name=>game.getByRole('button',{name,exact:true}).click();
    await game.locator('.lan-seat[data-seat=red-3] button:enabled').click();
    await game.locator('.lan-seat.mine[data-seat=red-3]').waitFor();
    await click('准备');await click('开始比赛');
    await game.locator('.cer-skip:enabled').click();
    await game.locator('.drive-check .pilot-act-resume:enabled').click();
    await game.waitForFunction(()=>window.soulDiagnostics?.()?.tick>=10&&window.soulDebug?.gl);
    assert.equal(await game.evaluate(()=>document.documentElement.classList.contains('handset')),touch);
    const [d]=await Promise.all([game.evaluate(measure,duration),steer(page,game)]);
    assert.deepEqual(errors,[]);
    assert.ok(d.connected&&d.ticks>0&&d.inputs>0&&d.snapshots>0&&d.antialias&&d.robots===10&&d.slot===3);
    console.log(JSON.stringify({build,mode,viewport,...summarize(d)},null,2));
  }finally{
    try{await browser?.close();}
    finally{if(host.kill())await once(host,'exit');}
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
