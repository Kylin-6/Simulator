// Run against an isolated local player. The spectator match saves a short replay.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [url,executablePath]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(60000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('websocket',ws=>{
    if(ws.url().endsWith('/api/drive/input'))ws.on('framesent',()=>errors.push('spectator sent driving input'));
  });
  page.on('request',request=>{
    const path=new URL(request.url()).pathname;
    if(path==='/api/drive/input'||path==='/api/commander')errors.push(path);
  });
  const press=name=>page.getByRole('button',{name}).first().click();
  const wheel=page.getByRole('dialog',{name:'观战轮盘'});
  async function checkHud(){
    for(const team of ['red','blue'])await page.locator('.bc-top .bc-side.'+team).waitFor({timeout:4000});
    await page.keyboard.down('Tab');
    const report=page.getByRole('region',{name:'双方战况'});
    await report.waitFor({timeout:3000});
    assert.equal(await report.locator('.br-side').count(),2);
    assert.equal(await report.locator('.br-team em').count(),0);
    await page.keyboard.up('Tab');
    await report.waitFor({state:'hidden',timeout:3000});
  }
  async function choose(label){
    await checkHud();
    await page.mouse.move(720,450);
    await page.mouse.down();
    await wheel.waitFor({timeout:3000});
    if(label){
      const option=wheel.getByRole('option',{name:label,exact:true});
      const box=await option.locator('.name').boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      assert.equal(await option.getAttribute('aria-selected'),'true',label);
    }
    await page.mouse.up();
    await wheel.waitFor({state:'hidden'});
  }
  try{
    await page.goto(url);
    await press('跳过教程');
    await page.locator('.bay-loading').waitFor({state:'hidden'});
    await press('开始游戏');
    await press('RMUC · 5V5');
    await press('纯观战');
    await press('开始比赛');
    await page.getByRole('button',{name:'跳过展示'}).click();
    await page.locator('.watch-hint').waitFor();
    await choose('环绕');
    await page.waitForFunction(()=>window.soulDiagnostics().camera==='orbit');
    await choose('俯视');
    await page.waitForFunction(()=>window.soulDiagnostics().camera==='top');
    await choose('第一视角');
    await page.locator('.watch-active.pilot-active.operator-ground').waitFor();
    await choose();
    assert.equal(await page.evaluate(()=>window.soulDiagnostics().camera),'fpv');
    await choose('观战目标');
    await press('红方 6 号指挥手');
    await page.locator('.watch-active.pilot-active .command-gimbal').waitFor();
    await choose('观战目标');
    await press('蓝方 4 号步兵');
    await page.locator('.watch-active.pilot-team-blue.operator-ground').waitFor();
    await choose('跟随');
    await page.waitForFunction(()=>window.soulDiagnostics().camera==='follow');
    await choose('结束观战');
    await press('确认结束观战');
    await page.locator('.drive-recap').waitFor();
    assert.deepEqual(errors,[]);
    console.log('Spectator HUD, Tab, all five cameras, cancel, hangar, blue infantry and exit passed');
  }catch(error){
    console.error(await page.evaluate(()=>({
      camera:window.soulDiagnostics?.().camera,viewport:document.getElementById('viewport')?.className,
      center:document.elementFromPoint(720,450)?.outerHTML.slice(0,150),
      locked:!!document.pointerLockElement
    })),errors);
    throw error;
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
