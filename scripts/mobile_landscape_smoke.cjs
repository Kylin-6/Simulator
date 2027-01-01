// Run against an isolated local player. Creates a short single-player record.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [url,executablePath]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  const portrait={width:390,height:844},landscape={width:844,height:390};
  const page=await browser.newPage({viewport:portrait,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(120000);
  const errors=[],actions=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',socket=>{
    if(!socket.url().endsWith('/api/drive/input'))return;
    socket.on('framesent',({payload})=>{
      const packet=JSON.parse(payload);
      actions.push(Array.isArray(packet)?packet[2]:packet.action);
    });
  });
  // A browser without native locking must be playable from the first tap.
  await page.addInitScript(()=>Object.defineProperty(screen.orientation,'lock',{value:undefined}));
  const client=await page.context().newCDPSession(page);
  const send=(type,touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
  const snap=name=>page.screenshot({path:'.tmp-qa/mobile-landscape-'+name+'.png'});
  try{
    await page.goto(url);
    const view=await page.locator('#soul-landscape').elementHandle();
    const game=await view.contentFrame();
    const horizontal=()=>game.waitForFunction(()=>innerWidth===844&&innerHeight===390);
    await horizontal();
    // The tutorial owns its own view until dismissed. The menu is remounted afterwards.
    await game.getByRole('button',{name:'跳过教程',exact:true}).waitFor();
    assert.equal(await game.locator('.soul-arrival').count(),0);
    // Address the physical touchscreen, independent of the frame's hit testing.
    const point=(x,y,id)=>({x:portrait.width-y,y:x,id});
    const centre=async(locator,id)=>{
      const [x,y]=await locator.evaluate(el=>{
        const box=el.getBoundingClientRect();
        return [box.left+box.width/2,box.top+box.height/2];
      });
      return point(x,y,id);
    };
    const tap=async name=>{
      const button=game.getByRole('button',{name,exact:true}).first();
      await button.scrollIntoViewIfNeeded();
      const {x,y}=await centre(button);
      await page.touchscreen.tap(x,y);
    };
    await tap('跳过教程');
    await game.locator('.bay-modes').waitFor();
    await game.locator('.bay-loading').waitFor({state:'hidden'});
    await game.locator('.soul-mascot').evaluate(image=>image.decode());
    await snap('home');
    const menuHeight=()=>game.locator('.bay-modes button').first().evaluate(el=>el.getBoundingClientRect().height);
    const standard=await menuHeight();
    await tap('游戏设置');
    await tap('紧凑');
    await tap('关闭');
    assert.ok(await menuHeight()<standard);
    await tap('开始游戏');
    await tap('RMUC · 5V5');
    await game.locator('.bay-prepare').waitFor();
    assert.equal(new URL(page.url()).hash,'#drive');
    await tap('游戏设置');
    assert.equal(await game.getByRole('button',{name:'紧凑'}).getAttribute('aria-pressed'),'true');
    await tap('关闭');
    await tap('开始比赛');
    await game.getByRole('button',{name:'跳过展示',exact:true}).waitFor();
    await tap('跳过展示');
    await tap('进入倒计时');
    await game.waitForFunction(()=>window.soulDiagnostics?.().tick>=10);
    const match=await game.evaluate(()=>window.soulDiagnostics().matchId);
    const stick=await centre(game.locator('.touch-stick'),1),fire=await centre(game.locator('.touch-shoot'),2);
    const aim=point(440,172,3),move={...stick,x:stick.x+43};
    await snap('drive');
    const spin=game.getByRole('button',{name:'自旋',exact:true});
    for(const on of [true,false]){
      await tap('自旋');
      await page.waitForTimeout(500);
      assert.equal(await spin.getAttribute('aria-pressed'),String(on));
      assert.equal(!!actions.at(-1).yaw_rate,on,'spin command after finger release');
    }
    const start=actions.length;
    await send('touchStart',[stick]);
    await send('touchStart',[stick,fire]);
    await send('touchStart',[stick,fire,aim]);
    for(let i=1;i<=6;i++)await send('touchMove',[move,fire,{...aim,y:aim.y+10*i}]);
    await page.waitForTimeout(700);
    await send('touchEnd',[]);
    const active=actions.slice(start).filter(a=>a.fire&&Math.hypot(...a.move)>.7);
    assert.ok(active.length,'simultaneous stick and fire');
    const last=active.at(-1);
    assert.ok(last.move[0]*Math.cos(last.aim)+last.move[1]*Math.sin(last.aim)>.7,'forward movement');
    assert.ok(Math.abs(last.aim-actions[start].aim)>.05,'horizontal look');
    await page.waitForTimeout(450);
    assert.ok(!actions.at(-1).fire&&Math.hypot(...actions.at(-1).move)===0,'released');
    await page.setViewportSize(landscape);
    await page.waitForFunction(()=>document.querySelector('#soul-landscape').style.transform==='none');
    await horizontal();
    assert.equal(await game.evaluate(()=>window.soulDiagnostics().matchId),match);
    await snap('rotated');
    await page.setViewportSize(portrait);
    await page.waitForFunction(()=>document.querySelector('#soul-landscape').style.transform!=='none');
    await tap('暂停');
    await tap('退出驾驶');
    await tap('确认结束比赛');
    await game.locator('.drive-recap').waitFor();
    await tap('返回首页');
    await game.locator('.bay-modes').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS mobile web landscape',match);
  }catch(error){await snap('error');console.error(errors);throw error;}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
