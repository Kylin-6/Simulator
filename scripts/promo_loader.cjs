const {buildSync}=require('esbuild')
const {chromium}=require('playwright')
const path=require('node:path'),fs=require('node:fs')
const out=process.env.PROMO_STORY||'D:/ARTINXSoul-story'
async function capture(){
 const code=buildSync({stdin:{contents:`
  import {Loading} from './frontend/src/player/Identity'
  import {createRoot} from 'react-dom/client'
  const root=createRoot(document.getElementById('root'))
  window.step=n=>root.render(<Loading step={n} message={['连接模拟器','正在连接对局','正在加载比赛场地','正在加载比赛场地','场地就绪'][n]}/>)
  window.step(0)`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic'}).outputFiles[0].text
 const style=['style','launcher','player/identity'].map(x=>fs.readFileSync('frontend/src/'+x+'.css','utf8')).join('\n')
 const b=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await b.newPage({viewport:{width:1920,height:1080}})
  await p.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="root"></div>'})
   const file=path.join('frontend/public',url.pathname)
   return url.pathname.startsWith('/assets/')&&fs.existsSync(file)?r.fulfill({path:file}):r.abort()
  })
  await p.goto('http://localhost/')
  await p.addStyleTag({content:style})
  await p.addScriptTag({content:code})
  await p.locator('.soul-mascot').waitFor({timeout:5000})
  await p.evaluate(()=>Promise.all([...document.images].map(x=>x.decode())))
  console.log(await p.locator('.soul-track').boundingBox())
  for(let i=0;i<5;i++){
   await p.evaluate(n=>window.step(n),i)
   await p.waitForTimeout(190)
   await p.screenshot({path:path.join(out,'load'+i+'.png')})
  }
 }finally{await b.close()}
}
capture().catch(e=>{console.error(e);process.exitCode=1})
