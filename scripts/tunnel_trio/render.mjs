import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {build,data,smooth} from './models.mjs'
import {Trial,clipPose,specials} from './trial.mjs'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const path=n=>fileURLToPath(new URL(n,out))
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--mute-audio']})
const page=await browser.newPage({viewport:{width:1280,height:720}})
page.on('pageerror',console.error)
let label=''
async function render(i,pose,view,drive=false){
 const b=await page.evaluate(([args,label,title])=>{
  const result=window.trio.capture(...args)
  if(!label)return result
  const c=window.videoCanvas??=document.createElement('canvas')
  c.width=1280;c.height=720
  const g=c.getContext('2d')
  g.drawImage(document.getElementById('view'),0,0,1280,720)
  const tint=g.createLinearGradient(0,595,0,720)
  tint.addColorStop(0,'rgba(10,5,24,0)');tint.addColorStop(1,'rgba(10,5,24,.9)')
  g.fillStyle=tint;g.fillRect(0,595,1280,125)
  g.fillStyle='#afff00';g.fillRect(38,649,5,39)
  g.fillStyle='white';g.font='bold 24px Microsoft YaHei';g.fillText(title,62,678)
  g.textAlign='right';g.fillStyle='#e3dbfc';g.font='bold 21px Microsoft YaHei';g.fillText(label,1240,678)
  return c.toDataURL('image/jpeg',.95).split(',')[1]
 },[[i,pose,view,drive],label,data[i].school+'   /   '+data[i].name])
 return Buffer.from(b,'base64')
}
const cam=[
 {az:.62,el:.21,dist:1.16},
 {az:2.48,el:.395,dist:1.39},
 {az:1.3,el:.19,dist:1.3}
]
try{
 await page.goto(new URL('index.html',out).href)
 await page.waitForFunction(()=>window.trio)
 for(const {index:i,key} of data){
  for(const [name,fold] of [['high',0],['low',1]]){
   const config={...cam[i],el:cam[i].el+fold*.09,dist:cam[i].dist+fold*.07}
   const jpg=await render(i,{fold},config)
   writeFileSync(path('views/'+key+'-'+name+'.jpg'),jpg)
  }
  writeFileSync(path('views/'+key+'-action.jpg'),await render(i,{special:[.54,.6,.85][i]},
   {az:[.26,2.57,.65][i],el:[.16,.26,.81][i],dist:[1.78,1.38,1.66][i]}))
  writeFileSync(path('views/'+key+'-gate.jpg'),await render(i,{x:2,fold:1},{az:.12,el:.14,dist:1.96},true))
 }
 if(process.argv.includes('--movie')){
  const ff=execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim()
  const fps=24
  const encoder=spawn(ff,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-','-an','-c:v','libx264','-threads','4','-preset','fast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',path('motion.mp4')],{stdio:['pipe','ignore','inherit']})
  const exited=once(encoder,'exit')
  async function put(jpg){if(!encoder.stdin.write(jpg))await once(encoder.stdin,'drain')}
  for(const {index:i,key,duration:d} of data){
   const base=cam[i]
   label=data[i].axis
   const count=Math.round((d+1.6)*fps)
   for(let j=0;j<count;j++){
    const time=j/fps,f=i===1?Math.max(0,Math.min(1,(time-.75)/d)):smooth((time-.75)/d)
    await put(await render(i,{fold:f},{...base,az:i===1?.48:base.az-.48+j/count*.85,el:i===1?.14:base.el+.11*f,dist:base.dist+.19}))
   }
   label='250 mm　越隧试驾　×2'
   const t=new Trial(build(i),true);t.auto=true
   let frame=0
   while(!t.complete){
    for(let k=0;k<5;k++)t.tick(1/60)
    if(t.x<.58)continue
    const {x,fold,spin}=t
    await put(await render(i,{x,fold,spin},{az:.15-.3*x/4,el:.13+.12*Math.cos(x*1.55)**2,dist:2.22},true))
    frame++
   }
   label=data[i].feature
   const seconds=specials[i]
   for(let j=0;j<Math.ceil(seconds*fps);j++){
    const time=j/fps,z=i===0?smooth(time/.25)-smooth((time-.75)/.3):0
    await put(await render(i,{special:time},{az:base.az+.2-.5*time/seconds,el:i===2?.74:.23,dist:(i===2?1.72:1.53)+.57*z}))
   }
   console.log('Rendered',key,frame)
  }
  encoder.stdin.end();const [code]=await exited;if(code)throw Error('encoder '+code)
 }
}finally{await browser.close()}
