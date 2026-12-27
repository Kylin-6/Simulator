// Run against a loopback server rooted at the unmodified assets/ of an APK.
// Exercise its own localMatch module, Web Worker and WASM without injecting
// any commands, positions, rewards or referee data.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const [base,executablePath,root='build/android/web',label='default']=process.argv.slice(2);
assert.equal(new URL(base).hostname,'127.0.0.1');
const chunks=fs.readdirSync(path.join(root,'assets')).filter(s=>s.startsWith('localMatch-')&&s.endsWith('.js'));
assert.equal(chunks.length,1);
const out='build/mobile-check';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--enable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
    page.on('pageerror',e=>console.error(e));
    await page.goto(base+'/training.html');
    await page.locator('.bay-modes').waitFor({timeout:120000});
    const report=await page.evaluate(async({chunk,label})=>{
      const {localMatch}=await import('/assets/'+chunk);
      const get=async url=>(await fetch(url)).json();
      const catalog={...await get('/api/drive/models'),...await get('/api/health'),skins:[]};
      const {slots,default_lineup}=catalog.seasons['2027'];
      const red=Object.fromEntries(slots.map(n=>[n,'ai'])),blue={...red};
      const alternate=label==='dual',slot=alternate?6:7,team='red';
      const lineup=alternate?{...default_lineup,1:2712,7:2773}:default_lineup;
      delete red[slot];
      const connection=await localMatch({season:'2027',slot,team,lineup,opponent_lineup:lineup,
        modes:{red,blue},red_skins:{},blue_skins:{}},catalog);
      const samples=[],events=[],end=label==='baseline'?40:150;
      try{
        await new Promise((resolve,reject)=>{
          const deadline=setTimeout(()=>reject(Error('training timed out')),480000);
          connection.watch(({frame,events:log,error,prematch})=>{
            if(error)return reject(Error(error));
            if(prematch||!frame.tick)return;
            for(const e of log)if(['jump','terrain_buff','unit_pickup','assembly_success','invalid_action',
              'step_climb','control_changed','launcher_installed'].includes(e.type))events.push(e);
            if(frame.tick%2===0)samples.push({time:frame.time,robots:frame.robots.filter(r=>r.role!=='aerial')
              .map(({id,x,y,alive,transform_progress,last_raw_zones})=>({id,x,y,alive,transform_progress,last_raw_zones}))});
            if(frame.time>=end||frame.status==='finished'){clearTimeout(deadline);resolve();}
          },()=>{});
          for(const command of ['ready','skip_prematch','confirm_profile'])connection.control(command);
        });
        return {lineup,samples,events};
      }finally{connection.dispose();}
    },{chunk:chunks[0],label});
    fs.writeFileSync(out+'/'+label+'-routes.json',JSON.stringify(report));
    const {samples,events}=report;
    console.log(chunks[0],samples.at(-1).time,'s, invalid actions',events.filter(e=>e.type==='invalid_action').length);
    for(const team of ['red','blue']){
      const rival=team==='red'?'blue':'red';
      const positions=slot=>samples.map(s=>({t:s.time,...s.robots.find(r=>r.id===team+'-'+slot)}));
      const action=(slot,type,kind)=>events.find(e=>e.robot===team+'-'+slot&&e.type===type&&(!kind||e.kind===kind))?.time;
      if(label==='baseline'){
        for(const slot of [1,3,4]){
          const rows=positions(slot).filter(r=>r.t>=15),{x,y}=rows[0];
          const drift=Math.max(...rows.map(r=>Math.hypot(r.x-x,r.y-y)));
          console.log(team,slot,x.toFixed(2),y.toFixed(2),'max displacement after 15 s',drift.toFixed(3));
          assert.ok(drift<.25);
        }
        continue;
      }
      const jump=action(4,'jump'),high=action(4,'terrain_buff','highland');
      const through=action(3,'terrain_buff','tunnel_through');
      const reached=positions(3).find(r=>r.t>through&&r.alive&&r.transform_progress===0&&r.last_raw_zones.includes(rival+'_central'));
      const delivery=events.filter(e=>e.team===team&&e.type==='assembly_success');
      const pickup=action(1,'unit_pickup');
      console.log(team,{pickup,delivery:delivery.map(e=>e.time),jump,high,tunnel:through,central:reached?.t});
      assert.ok(jump<high&&high<15&&positions(4).some(r=>r.t>high&&r.t<30&&r.alive&&Math.abs(r.x-14)<2.5));
      assert.ok(positions(3).some(r=>r.t<through&&r.transform_progress===1)&&through<15&&reached?.t<30);
      assert.ok(pickup<delivery[0]?.time);
      assert.deepEqual(delivery.map(e=>e.difficulty),[1,2,3]);
      if(label==='dual')assert.ok(action(7,'terrain_buff','tunnel_through')<15);
    }
    if(label!=='baseline')assert.equal(events.filter(e=>e.type==='invalid_action').length,0);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
