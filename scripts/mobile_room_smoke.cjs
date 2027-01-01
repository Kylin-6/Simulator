// Isolated loopback LAN room. Does not start a match.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [url,executablePath]=process.argv.slice(2);
assert.equal(new URL(url).hostname,'127.0.0.1');

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio']});
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const game=page.frameLocator('#soul-landscape');
  const button=name=>game.getByRole('button',{name,exact:true});
  const snap=name=>page.screenshot({path:'.tmp-qa/mobile-room-'+name+'.png'});
  const room=game.locator('.lan');
  const size=()=>game.locator('.lan-seat').first().evaluate(el=>el.getBoundingClientRect().height);
  const resize=async name=>{
    await button('游戏设置').tap();
    await game.getByText('界面大小',{exact:true}).waitFor();
    const option=game.locator('.bay-setting').filter({hasText:'界面大小'}).getByRole('button',{name,exact:true});
    await option.tap();
    assert.equal(await option.getAttribute('aria-pressed'),'true');
    await game.locator('.menu-close').tap();
    return size();
  };
  try{
    await page.goto(url);
    await button('加入红方7 号').waitFor();
    const normal=await size();
    assert.equal(await game.locator('.lan-seat').count(),10);
    assert.ok(await room.evaluate(el=>el.scrollHeight<=el.clientHeight&&el.scrollWidth<=el.clientWidth),'all seats fit');
    await snap('normal');
    const large=await resize('大');
    assert.ok(large>normal);
    const small=await resize('紧凑');
    assert.ok(small<normal);
    await page.reload();
    assert.equal(await size(),small);
    await page.setViewportSize({width:667,height:375});
    await game.getByLabel('玩家昵称').fill('红方机手');
    await game.getByLabel('红方1 号机体').selectOption('2712');
    await button('加入红方1 号').tap();
    await game.locator('.lan-seat.mine[data-seat="red-1"]').waitFor();
    await button('准备').tap();
    await button('取消准备').waitFor();
    await snap('compact');
    assert.ok(await room.evaluate(el=>el.scrollWidth<=el.clientWidth),'no horizontal scroll');
    await page.setViewportSize({width:844,height:390});
    assert.equal(await resize('标准'),normal);
    await button('取消准备').tap();
    await button('准备').waitFor();
    await button('离开机位').tap();
    await game.locator('.lan-seat.mine').waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('PASS mobile room',{normal,small,large});
  }catch(error){await snap('error');throw error;}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
