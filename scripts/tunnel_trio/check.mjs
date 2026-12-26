import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const out=new URL('../../build/tunnel-trio/',import.meta.url),path=name=>fileURLToPath(new URL(name,out))
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--mute-audio']})
const page=await browser.newPage({viewport:{width:1366,height:822}})
const errors=[]
page.on('pageerror',e=>{console.error(e);errors.push(e)})
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,280))})
const step=n=>page.evaluate(n=>window.trio.step(n),n)
const snap=async name=>page.screenshot({path:path('views/'+name+'.jpg'),quality:94})
try{
 const url=process.argv.includes('--offline')?new URL('index.html',out).href:readFileSync(path('url.txt'),'utf8')
 await page.goto(url)
 await page.waitForFunction(()=>window.trio!==undefined,null,{timeout:12000})
 console.log(url,await step(0))
 await snap('main')
 for(let i=0;i<3;i++){
  await page.keyboard.press(String(i+1))
  await step(0);await snap('model-'+i)
  await page.keyboard.press('f')
  const moving=await step(27);assert(moving.pose>0)
  if(!i)assert(moving.h>.55)
  await page.click('#reset')
  if(i===2){
   await page.click('#sight')
   assert((await step(62)).h<.35)
   await page.click('#reset')
  }
  await page.click('#fold')
  const low=await step(92);assert(low.h<=.25)
  await snap('low-'+i)
  await page.click('#refs')
  await page.waitForFunction(()=>document.querySelector('#frame').naturalWidth>0)
  await page.click('#match')
  for(let j=0;j<[3,7,4][i];j++){
   if(j)await page.click('#next')
   await page.waitForFunction(()=>document.querySelector('#frame').naturalWidth>0)
   const live=await step(1)
   if(i===1)assert(Math.abs(live.fold-j/6)<1e-6)
   if(j===[0,3,1][i])await snap('compare-'+i)
  }
  await page.click('#close')
  await page.click('#drive')
  await page.keyboard.down('w')
  const high=await step(118);console.log('high',i,high.x,high.blocked);assert.equal(high.blocked,'height')
  await page.keyboard.press('e')
  const inside=await step(120);assert(inside.inside&&!inside.collision)
  await page.keyboard.press('e');const hold=await step(3);assert.equal(hold.fold,1)
  if(i===1)await snap('tunnel')
  const end=await step(149);assert(end.complete)
  await page.keyboard.up('w')
  await page.click('#play')
  const auto=await step(360)
  assert(auto.complete&&auto.fold===0)
  await page.click('#reset')
  await page.keyboard.down('d')
  const steering=await step(20)
  assert(i?steering.z>0:steering.heading<0)
  await page.keyboard.up('d')
  console.log('passed',i,low.h,low.width,end.clock)
  await page.click('#drive')
 }
 assert.equal(errors.length,0)
}finally{await browser.close()}
