// Use a loopback-only server rooted at build/android/web. No desktop backend is used.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [base,executablePath,model='2734']=process.argv.slice(2);
const fs=require('node:fs');
assert.equal(new URL(base).hostname,'127.0.0.1');
// Seat and touch labels are independent. The two new sentries also use
// different controls, so checking only the seat can miss a wrong mechanism.
const cases={
  2733:[3,'折展','折展'],2734:[3,'降姿','复位'],2735:[4,'降姿','复位'],
  2736:[3,'折叠','展开'],2737:[4,'折叠','展开'],2738:[4,'降姿','复位'],
  2773:[7,'折展','折展'],2774:[7,'折展','折展'],
  2775:[7,'折叠','展开'],2776:[7,'降台','升台'],
};
assert.ok(Object.hasOwn(cases,model),'No mobile folding test for '+model);
const [slot,foldLabel,restoreLabel]=cases[model];
const out='build/mobile-models';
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
            if(data.events?.some(e=>e.type==='jump'&&e.robot==='red-4'))window.jumped=true;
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
    await page.locator('.soul-arrival').waitFor({state:'hidden'});
    await page.locator('.bay-loading').waitFor({state:'hidden'});
    const {models,seasons}=await page.evaluate(async()=>(await fetch('/api/drive/models')).json());
    assert.ok(seasons['2027'].legal_models.includes(+model));
    assert.equal(models[model].role,seasons['2027'].roles[slot]);
    await tap('单人训练');
    await page.locator('[data-slot="'+slot+'"]').tap();
    await tap('编辑阵容与外观');
    await page.locator('[data-slot="'+slot+'"]').tap();
    const pick=page.locator('[data-model="'+model+'"]');
    await pick.tap();
    assert.equal(await pick.getAttribute('aria-pressed'),'true');
    await page.waitForTimeout(2400);
    await snap(model+'-selection');
    await tap('完成编成');
    await tap('开始比赛');
    await tap('跳过展示');
    await page.locator('.drive-check').waitFor();
    await snap(model+'-check');
    if(slot!==7){
      await tap('血量优先');
      await tap('冷却优先');
    }
    await tap('进入倒计时');
    await page.waitForFunction(()=>window.lastFrame?.tick>5);
    const robot=()=>page.evaluate(slot=>window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===slot),slot);
    assert.equal((await robot()).model_slot,+model);
    assert.equal((await robot()).model_asset,models[model].asset);
    await snap(model+'-drive');
    console.log(await page.locator('#viewport canvas').first().evaluate(c=>[c.width,c.height,c.clientWidth,c.clientHeight]));
    for(const selector of ['.touch-assist','.touch-boost']){
    const assist=page.locator(selector);
    for(const enabled of ['true','false']){
      await assist.tap();
      await page.waitForFunction(([s,on])=>document.querySelector(s).getAttribute('aria-pressed')===on,[selector,enabled],{timeout:3000});
    }
    }
    assert.equal(await page.locator('.touch-motion [aria-label="跳跃"]').count(),Number(model==='2735'));
    if(model==='2735'){
      for(const label of ['登阶','大跳'])assert.equal(await page.locator('.touch-motion [aria-label="'+label+'"]').count(),1);
      await tap('更多操作');await tap('起跳线');await tap('更多操作');
      await tap('大跳');
      await page.waitForFunction(()=>window.jumped,undefined,{timeout:7000});
    }
    const stick=await centre('.touch-stick',1),fire=await centre('.touch-shoot',2);
    const move={...stick,y:stick.y-40},turn={...fire,x:fire.x-38};
    const fold=await centre('.touch-tools [aria-label="'+foldLabel+'"]',3);
    const boost=await centre('.touch-motion [aria-label="加速"]',4);
    const arm=page.locator('.touch-assist');
    await arm.tap();
    const aim=()=>page.evaluate(slot=>window.lastStep.red[slot].aim,slot);
    for(let i=0;i<2;i++){
      const yaw=await aim();
      await send('touchStart',[{x:430,y:185,id:1}]);
      await send('touchMove',[{x:i?390:470,y:185,id:1}]);
      await send('touchEnd',[]);
      await page.waitForFunction(([slot,yaw])=>Math.abs(window.lastStep.red[slot].aim-yaw)>.04,[slot,yaw],{timeout:5000});
      await send('touchStart',[fire]);
      await page.waitForFunction(slot=>window.lastStep.red[slot].fire,slot,{timeout:5000});
      await send('touchEnd',[]);
      await page.waitForFunction(slot=>!window.lastStep.red[slot].fire,slot,{timeout:5000});
      assert.equal(await arm.getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.pilot-lock').count(),0);
      console.log('manual slew and fire release',i,await aim());
    }
    await arm.tap();
    const before=await robot();
    await send('touchStart',[move]);
    await send('touchStart',[move,fire]);
    await send('touchStart',[move,fire,boost]);
    await send('touchStart',[move,fire,boost,fold]);
    await send('touchMove',[move,turn,boost,fold]);
    await page.waitForFunction(slot=>{
      const c=window.lastStep.red[slot];return c.fire&&Math.hypot(...c.move)>.7;
    },slot,{timeout:5000});
    await page.waitForTimeout(300);
    await page.waitForFunction(([slot,x,y])=>{
      const r=window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===slot);
      return Math.hypot(r.x-x,r.y-y)>.08;
    },[slot,before.x,before.y],{timeout:8000});
    const held=await page.evaluate(slot=>window.lastStep.red[slot],slot);
    await send('touchEnd',[]);
    await page.waitForFunction(slot=>window.lastStep.red[slot].power===200,slot,{timeout:5000});
    await page.locator('.touch-boost').tap();
    await page.waitForFunction(slot=>window.lastStep.red[slot].power!==200,slot,{timeout:5000});
    assert.ok(Math.abs(held.aim-before.aim)>.035,'drag to aim on the trigger');
    await page.waitForFunction(slot=>window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===slot).transform_progress>.99,slot,{timeout:15000});
    const after=await robot();
    console.log(model,'folded',after.transform_progress,'moving',held.move,'fire',held.fire,'aim change',held.aim-before.aim);
    assert.ok(Math.hypot(after.x-before.x,after.y-before.y)>.05);
    await snap(model+'-fold');
    await page.locator('.touch-tools [aria-label="'+restoreLabel+'"]').tap();
    await page.waitForFunction(slot=>window.lastFrame.robots.find(r=>r.team==='red'&&r.slot===slot).transform_progress<.01,slot,{timeout:15000});
    await page.locator('.touch-tools [aria-label="'+foldLabel+'"]').waitFor();
    await send('touchStart',[move,fire,boost,fold]);
    await send('touchCancel',[]);
    await page.waitForFunction(slot=>!window.lastStep.red[slot].fire&&Math.hypot(...window.lastStep.red[slot].move)===0,slot,{timeout:5000});
    await page.waitForTimeout(300);
    assert.ok((await robot()).transform_progress<.01);
    await tap('更多操作');
    await tap('切换自瞄');
    await page.locator('.pilot-aim-mode.rune').waitFor({timeout:5000});
    await tap('暂停');
    await page.locator('.drive-menu').waitFor();
    assert.equal(await page.getByLabel('云台灵敏度（滑动）').count(),1);
    assert.deepEqual(errors,[]);
    console.log('PASS',model);
  }catch(e){console.log((await page.locator('body').innerText()).slice(-900));await snap(model+'-error');throw e;}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
