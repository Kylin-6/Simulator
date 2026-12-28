// node scripts/rm26/pack.mjs [--check] [--shots]
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import rules from '../../config/rules.json' with {type:'json'}
const local=file=>new URL(file,import.meta.url)
const out=file=>local('../../build/rm26-track/'+file)
const labels=[[2736,'华农步兵','3'],[2737,'嘉庚全向','4'],[2738,'嘉庚四腿','4'],[2775,'华农哨兵','7'],[2776,'北理哨兵','7']]
const fleet=labels.map(([id,short,number])=>{
  const {slot,asset,name,focus,speed_reference_mps,pitch_limits_rad,transform_time_s,wheelbase_m,track_m,wheel_radius_m,chassis_type}=rules.robot_designs[id]
  const data=fs.readFileSync(local('../../frontend/public'+asset)).toString('base64')
  return {slot,asset,name,focus,speed_reference_mps,pitch_limits_rad,transform_time_s,wheelbase_m,track_m,wheel_radius_m,chassis_type,data,short,number}
})
fs.mkdirSync(out(''),{recursive:true})
const js=await build({entryPoints:[fileURLToPath(local('track.mjs'))],bundle:true,format:'esm',minify:true,write:false})
const frames=fs.existsSync(out('frames.json'))?fs.readFileSync(out('frames.json'),'utf8'):'{}'
const html=fs.readFileSync(local('track.html'),'utf8').replace('__FRAMES__',()=>frames).replace('__FLEET__',()=>JSON.stringify(fleet)).replace('__JS__',()=>js.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
const file=out('index.html')
fs.writeFileSync(file,html)
for(const {slot,short} of fleet){
  fs.writeFileSync(out(slot+'.html'),'<!doctype html><meta charset="utf-8"><title>'+short+'</title><script>location.replace("index.html#'+slot+'")</script><a href="index.html#'+slot+'">'+short+'</a>')
}
console.log(file.href,html.length)
if(process.argv.includes('--check')||process.argv.includes('--shots')){
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--enable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},offline:true})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,440))}})
    await page.goto(file.href+'#review')
    await page.waitForFunction(()=>window.review||document.getElementById('loading').textContent.includes('失败'),null,{timeout:20000})
    assert.deepEqual(errors,[])
    const shot=async name=>page.screenshot({path:fileURLToPath(out(name+'.png'))})
    await shot('start')
    if(process.argv.includes('--shots')){
      await page.setViewportSize({width:980,height:670})
      for(const [i,m] of fleet.entries()){
        for(const [key,p,az,el,dist] of [['open',0,.91,.34,1.36],['low',1,.74,.24,1.34],['rear',1,-2.3,.33,1.35],['side',0,.035,.065,1.27],['front',1,Math.PI/2,.06,1.22],['top',1,0,1.55,1.57],['left',1,2.68,.36,1.43],['mid',.5,.78,.41,1.4],['profile',1,0,.04,1.33]]){
          const src=await page.evaluate(a=>window.review.run(...a),[i,p,az,el,dist,i>=3])
          fs.writeFileSync(out(m.slot+'-'+key+'.png'),Buffer.from(src.split(',')[1],'base64'))
        }
      }
      // Render the two faces of the Taurus linkages from the embedded game assets.
      await page.setViewportSize({width:1280,height:816})
      for(const [i,m] of fleet.entries()){
        if(m.slot!==2736&&m.slot!==2775)continue
        for(const [key,p,az,el,dist,pitch,cutaway] of [
          ['pipe',0,2.85,.096,.52,0],['loom',0,.42,.19,.53,0],
          ['pitch',0,.15,.16,.69,m.pitch_limits_rad[1]*.5],['half',.6,2.63,.33,.60,0],
          ['drive',0,-.23,.14,.47,m.pitch_limits_rad[1]*.5,true],['fold-drive',.68,-.23,.16,.47,0,true]
        ]){
          const src=await page.evaluate(a=>window.review.run(...a),[i,p,az,el,dist,false,true,pitch,cutaway])
          fs.writeFileSync(out(m.slot+'-'+key+'.png'),Buffer.from(src.split(',')[1],'base64'))
        }
      }
      const {overview}=await import('./overview.mjs')
      await overview(browser,fleet,rules.robot_designs)
      await page.setViewportSize({width:1440,height:900})
      await page.reload();await page.waitForFunction(()=>window.review!==undefined)
    }
    if(process.argv.includes('--check')){
      const press=key=>page.keyboard.press(key)
      await press('KeyE');await page.waitForFunction(()=>window.review.car.fold===1)
      await press('KeyV');await shot('low')
      await press('Tab')
      await page.keyboard.down('w')
      await page.waitForFunction(()=>window.review.car.block==='height',null,{timeout:15000})
      await page.keyboard.up('w')
      await press('KeyE')
      await page.waitForFunction(()=>window.review.car.fold===1)
      await page.keyboard.down('w')
      await page.waitForFunction(()=>window.review.car.x>=1.62)
      await page.keyboard.up('w')
      await press('KeyE');await press('KeyV')
      assert.equal(await page.evaluate(()=>window.review.car.target),1)
      await page.waitForFunction(()=>window.review.car.speed===0)
      await shot('pass')
      await page.keyboard.down('w');await page.waitForFunction(()=>window.review.car.x>=3.22)
      await page.keyboard.up('w');await press('KeyE')
      await page.waitForFunction(()=>window.review.car.fold===0)
      await press('Space');await press('Tab')
      await page.locator('#team').click()
      await page.locator('#inspect').click()
      await page.locator('#list button').nth(3).click()
      await page.waitForFunction(()=>document.querySelector('#list button[aria-pressed=true]').textContent.includes('华农哨兵'))
      await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)))
      await shot('inspect')
      await press('KeyG')
      await page.waitForFunction(()=>!document.getElementById('legend').hidden)
      await shot('zones')
      await page.locator('#frames').click()
      await page.locator('#referenceDialog[open] svg').first().waitFor()
      await page.waitForFunction(()=>document.querySelectorAll('#referenceGrid figure').length>0)
      await page.locator('#raw').click()
      assert.equal(await page.locator('#referenceGrid').getAttribute('class'),'plain')
      await page.locator('#raw').click()
      await shot('reference')
      await press('Escape')
      await page.locator('#referenceDialog').waitFor({state:'hidden'})
      await press('KeyG')
      await press('KeyJ')
      await page.waitForFunction(()=>document.getElementById('front').getAttribute('aria-pressed')==='true')
      await shot('optics')
      await press('KeyJ')
      await press('KeyK')
      await page.waitForFunction(()=>!document.getElementById('driveLegend').hidden)
      await page.keyboard.down('ArrowUp')
      await page.waitForFunction(()=>window.review.car.pitch>.35)
      await page.keyboard.up('ArrowUp')
      assert.ok(await page.evaluate(()=>window.review.car.rig.root.getObjectByName('TaurusPitchCrank').rotation.z>.35))
      await shot('taurus-pitch')
      await press('KeyE')
      await page.waitForFunction(()=>window.review.car.fold===1)
      await shot('taurus-fold')
      await page.locator('#motion').click()
      await page.waitForFunction(()=>document.getElementById('driveLegend').hidden)
      await press('Digit5')
      assert.equal(await page.locator('#motion').isVisible(),true)
      assert.match(await page.locator('#driveLegend').textContent(),/双丝杆与 170 mm 连杆/)
      await press('KeyG')
      await page.waitForFunction(()=>!document.getElementById('legend').hidden)
      await shot('lift')
      await press('KeyG')
      await page.locator('#inspect').click()
      for(const [i,m] of fleet.entries()){
        await press('Digit'+(i+1))
        assert.equal(await page.locator('#name').innerText(),m.name)
        const result=await page.evaluate(()=>{
          const c=window.review.car
          c.auto=true
          let min=1,folded=false
          for(let j=0;j<1600&&!c.done;j++){
            c.step(1/120)
            if(c.inside){min=Math.min(min,.25-c.box.top);folded=true}
          }
          return {done:c.done,min,folded,fold:c.fold,time:c.elapsed}
        })
        console.log(m.name,result)
        assert.ok(result.done&&result.min>0&&result.folded&&result.fold===0)
      }
      await press('Tab');await page.setViewportSize({width:1280,height:720});await shot('laptop')
      await page.setViewportSize({width:390,height:844});await shot('phone')
      await page.goto(out('2738.html').href)
      await page.waitForFunction(()=>document.querySelector('#name')?.textContent.includes('四腿'))
      assert.equal(await page.locator('#inspect').innerText(),'返回试车场')
      await press('KeyJ')
      await page.waitForFunction(()=>!document.getElementById('annotations').hidden)
      await shot('mobile-optics')
      assert.deepEqual(errors,[])
      console.log('Offline driving, controls and five traversals passed')
    }
  }finally{await browser.close()}
}
