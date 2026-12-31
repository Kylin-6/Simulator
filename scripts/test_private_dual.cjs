const {spawn}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const dir=require('./test_directory.cjs')('private-dual-'),out='build/TDT-2774-Drive/';
const rigs=['NJUST-2734-Optics-K','TDT-2774-Modules-V'].map((file,i)=>{
 const path=out+file+'.soulrig',r=JSON.parse(fs.readFileSync(path));
 const axes=(i?['Roll']:['Turret','GunPitch']).map(name=>{
  const a=[];
  for(let k=r.links.findIndex(l=>l.joint.name===name);k>0;){
   const parent=r.links[k].joint.parent;
   a.unshift(r.links.slice(0,k).filter(l=>l.joint.parent===parent).length);k=parent;
  }
  assert(a.length);return a;
 });
 return {path,name:'URDF '+r.name,model:String(r.baseModel),seat:i?'blue-7':'red-3',axes};
});
const server=spawn('player/target/release/artinx-player.exe',['--port','0','--no-open','--lan'],{windowsHide:true,env:{...process.env,RMUC_USER_DATA:dir},stdio:['ignore','pipe','inherit']});
const pages=[],clients=[],errors=[],sleep=n=>new Promise(r=>setTimeout(r,n));
const button=(p,name)=>p.getByRole('button',{name,exact:true});
async function connect(url,r){
 const client=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--enable-gpu']});clients.push(client);
 const p=await client.newPage({viewport:{width:1344,height:840}});pages.push(p);
 p.setDefaultTimeout(25000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(url,{waitUntil:'domcontentloaded'});
 const seat=p.locator('[data-seat="'+r.seat+'"]'),picker=seat.locator('select');
 await seat.locator('button').click();
 if(await picker.inputValue()!==r.model)await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/lan/join')),picker.selectOption(r.model)]);
 const chooser=p.waitForEvent('filechooser');await picker.selectOption('file');await(await chooser).setFiles(r.path);
 await p.waitForFunction(()=>document.querySelector('.mine select')?.value==='shared');
 console.log('uploaded',r.seat,r.name);
}
async function measure(p){
 return p.evaluate(rs=>rs.map(({name,axes},i)=>{
 const root=window.courtScene.getObjectByName(name);
 const pose=axes.map((path,j)=>path.reduce((o,k)=>o.children.filter(x=>x.isGroup)[k].children[0],root.children[0].children[0]).parent.rotation[i?'x':j?'z':'y']);
 const lamps=[];root.traverse(o=>{if(o.userData.rigArmor)lamps.push(o.material.emissive.getHexString())});
 return {seat:root.parent.name,pose,lamps,bar:root.getObjectByName('LightBarMain')?.material.emissiveIntensity};
 }),rigs)
}
async function until(check){
 for(let n=0;n<65;n++){
  const states=await Promise.all(pages.map(measure));
  if(states.every(check)){console.log(JSON.stringify(states));return states}
  await sleep(160);
 }
 throw Error(JSON.stringify(await Promise.all(pages.map(measure))));
}
async function shots(s){if(process.argv.includes('--shots'))await Promise.all(pages.map((p,i)=>p.screenshot({path:out+'duo-'+s+i+'.png'})))}
(async()=>{
 const url=await new Promise((res,rej)=>{server.once('exit',n=>rej(Error('exit '+n)));server.stdout.once('data',b=>res(String(b).trim().split(' ').pop()))});
 for(const rig of rigs)await connect(url,rig);
 await Promise.all(pages.map(async p=>{
  await p.getByText('机体已全部同步',{exact:false}).waitFor();
  console.log(await p.getByText('机体已全部同步',{exact:false}).innerText());
 }));
 await shots('room');
 for(const p of [...pages].reverse())await button(p,'准备').click();
 await button(pages[0],'开始比赛').click();
 await Promise.all(pages.map(async p=>{
  await p.waitForFunction(rs=>rs.every(r=>window.courtScene?.getObjectByName(r.name)),rigs,{timeout:90000});
  const skip=button(p,'跳过展示'),go=p.locator('.pilot-act-resume').first();
  await Promise.race([skip.waitFor(),go.waitFor(),p.waitForFunction(()=>window.soulDiagnostics?.()?.tick>2)]);
  if(await skip.isVisible())await skip.click();
  if(await go.isVisible())await go.click();
  await p.waitForFunction(()=>window.soulDiagnostics?.()?.tick>2);
  if(await button(p,'第三人称').isVisible())await button(p,'第三人称').click();
 }));
 await until(a=>a.every((x,i)=>x.seat==='robot:'+rigs[i].seat)&&a[0].bar>0&&a[0].lamps.join()==='ff3b30,ff3b30,ff3b30,ff3b30');
 await shots('start');
 await pages[0].keyboard.press('k');await pages[1].keyboard.press('v');
 await until(a=>Math.abs(a[0].pose[0]-.75)<.08&&Math.abs(a[0].pose[1]-.45)<.08&&Math.abs(a[1].pose[0]+Math.PI/2)<.02);
 await shots('action');
 await pages[0].keyboard.press('k');await pages[1].keyboard.press('v');
 await until(a=>a.every(x=>x.pose.every(v=>Math.abs(v)<.1)));
 assert.deepEqual(errors,[]);console.log('PASS private clients');
})().catch(async e=>{console.error(e,errors);for(const p of pages)console.log((await p.locator('body').innerText()).slice(-390));process.exitCode=1}).finally(async()=>{await Promise.all(clients.map(c=>c.close()));server.kill()});
