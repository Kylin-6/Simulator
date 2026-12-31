// Use a loopback-only server rooted at build/android/web. No desktop backend is used.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [base,executablePath]=process.argv.slice(2);
const fs=require('node:fs');
assert.equal(new URL(base).hostname,'127.0.0.1');
const out='build/mobile-check';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1.5});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
  page.on('response',r=>{if(!r.ok()&&!r.url().includes('-custom.'))console.log(r.status(),r.url());});
  page.setDefaultTimeout(120000);
  const tap=label=>page.getByRole('button',{name:label}).first().tap();
  const snap=async name=>{await page.waitForTimeout(650);await page.screenshot({path:out+'/'+name+'.png'});};
  const cdp=await page.context().newCDPSession(page);
  const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const centre=async(selector,id)=>{
    const b=await page.locator(selector).boundingBox();
    return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),id};
  };
  try{
    await page.addInitScript(()=>{
      // Observe commands and Rust snapshots without editing either.
      const Native=window.Worker;
      window.Worker=class extends Native {
        constructor(...args){
          super(...args);
          this.addEventListener('message',({data})=>{
            if(data.robots)window.lastFrame=data;
            if(data.error)console.error(data.error);
          });
        }
        postMessage(message,...extra){
          if(message.op==='step')window.lastStep=message.commands;
          super.postMessage(message,...extra);
        }
      };
    });
    await page.goto(base+'/training.html');
    await page.locator('.bay-modes').waitFor();
    await tap('跳过教程');
    await page.locator('.soul-arrival').waitFor({state:'hidden'});
    await page.locator('.bay-loading').waitFor({state:'hidden'});
    await snap('menu');
    await tap('开始游戏');
    await tap('RMUC · 5V5');
    await page.setViewportSize({width:640,height:320});
    await snap('compact-seat');
    for(const team of await page.locator('.bay-rail').all()){
      const rail=await team.boundingBox();
      for(const button of await team.locator('.bay-members button').all()){
        const box=await button.boundingBox();
        assert.ok(box.y>=rail.y-.5&&box.y+box.height<=rail.y+rail.height+1);
      }
    }
    await page.setViewportSize({width:844,height:390});
    await tap('蓝方');
    await page.locator('[data-team="blue"] [data-slot="4"]').tap();
    await snap('blue');
    await tap('红方');
    await page.locator('[data-team="red"] [data-slot="7"]').tap();
    await page.locator('[data-model-picker]').selectOption('2773');
    await snap('seat');
    await tap('开始比赛');
    await page.locator('.cer-skip').waitFor();
    await snap('intro');
    await tap('跳过展示');
    await snap('check');
    await tap('进入倒计时');
    await page.waitForFunction(()=>window.lastFrame?.tick>8);
    const self=()=>page.evaluate(()=>window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===7));
    const initial=await self();
    assert.equal(initial.model_slot,2773);
    await snap('drive');
    assert.doesNotMatch(await page.locator('body').innerText(),/Tab 战况|WASD|鼠标|右键|左键/);
    assert.equal(await page.locator('#viewport kbd:visible').count(),0);
    const stick=await centre('.touch-stick',1),fire=await centre('.touch-shoot',2);
    const aim={x:480,y:170,id:3},move={...stick,y:stick.y-43};
    await send('touchStart',[stick]);
    await send('touchStart',[stick,fire]);
    await send('touchStart',[stick,fire,aim]);
    for(let i=1;i<=6;i++)await send('touchMove',[move,fire,{...aim,x:aim.x+10*i}]);
    await page.waitForFunction(()=>window.lastStep.red[7].fire&&Math.hypot(...window.lastStep.red[7].move)>.7);
    await page.waitForTimeout(1050);
    await send('touchEnd',[]);
    await page.waitForFunction(()=>!window.lastStep.red[7].fire&&Math.hypot(...window.lastStep.red[7].move)===0);
    const final=await self();
    console.log('pilot',initial.x,final.x,initial.aim,final.aim,initial.ammo,final.ammo);
    assert.ok(Math.hypot(initial.x-final.x,initial.y-final.y)>.05);
    assert.ok(Math.abs(initial.aim-final.aim)>.05);
    assert.ok(initial.ammo>final.ammo);
    await send('touchStart',[await centre('.touch-top [aria-label="战况"]',5)]);
    await page.locator('.battle-report').waitFor();
    await snap('report');
    assert.doesNotMatch(await page.locator('.battle-report').innerText(),/Tab/);
    await send('touchEnd',[]);
    await page.locator('.battle-report').waitFor({state:'hidden'});
    await tap('折展');
    await page.waitForFunction(()=>window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===7).transform_progress>.5);
    await tap('暂停');
    await page.locator('.drive-menu').waitFor();
    await snap('pause');
    await tap('继续比赛');
    await page.locator('.touch-stick').waitFor();
    assert.equal(await page.evaluate(()=>document.pointerLockElement===null),true);
    await send('touchStart',[move]);
    await page.waitForFunction(()=>Math.hypot(...window.lastStep.red[7].move)>.5);
    await send('touchCancel',[]);
    await page.waitForFunction(()=>Math.hypot(...window.lastStep.red[7].move)===0);
    await tap('暂停');
    await tap('退出驾驶');await tap('确认结束比赛');
    await page.locator('.drive-recap').waitFor();
    await snap('result');
    await tap('再来一局');
    await tap('跳过展示');
    await tap('进入倒计时');
    await page.locator('.touch-shoot').waitFor();
    await send('touchStart',[move]);
    await page.waitForFunction(()=>Math.hypot(...window.lastStep.red[7].move)>.5);
    await send('touchEnd',[]);
    await page.waitForFunction(()=>Math.hypot(...window.lastStep.red[7].move)===0);
    await tap('暂停');await tap('退出驾驶');await tap('确认结束比赛');
    await tap('调整阵容');
    await page.locator('[data-team="red"] [data-slot="6"]').tap();
    await tap('开始比赛');
    await tap('跳过展示');
    await tap('进入倒计时');
    await page.locator('.command-toggle').waitFor();
    await tap('换侧');
    await snap('commander');
    const commandBox=await page.locator('.command-toggle').boundingBox();
    assert.ok(commandBox.width<160&&commandBox.height<80);
    await page.locator('.command-toggle').tap();
    await snap('orders');
    await page.locator('.command-fleet button[aria-label="侦察"]').tap();
    await page.waitForFunction(()=>window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===6).drones.some(d=>d.assignment==='scout'));
    await tap('暂停');await tap('退出驾驶');await tap('确认结束比赛');
    await tap('返回首页');
    await page.locator('.bay-modes').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS offline touch');
  }catch(e){console.log((await page.locator('body').innerText()).slice(-900));await snap('error');throw e;}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
