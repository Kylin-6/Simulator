import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {writeFileSync,existsSync} from 'node:fs'
const out=new URL('../../build/tunnel-trio/',import.meta.url),file=f=>new URL(f,out)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--mute-audio']})
const page=await browser.newPage({viewport:{width:1600,height:900}})
const views=[
 ['979',.50,.125,1.33,0,'展开　 /　横滚支座与雷达'],
 ['885',2.57,.46,1.33,0,'展开　 /　背舱与偏航座'],
 ['991',.50,.125,1.33,1,'收纳　 /　横滚 90°'],
 ['815',-2.15,.12,1.32,0,'后斜视　 /　灯条与装甲'],
 ['plan',0,Math.PI/2-.00001,1.55,0,'展开俯视'],
 ['fold',0,Math.PI/2-.00001,1.55,1,'收纳俯视'],
 ['985',.5,.125,1.33,.5,'横滚中段　 /　背舱保持水平']
]
try{
for(const ver of ['td-first/','']){
 await page.goto(file(ver+'index.html').href)
 await page.waitForFunction(()=>window.trio)
 for(const [name,az,el,dist,fold] of views){
  const target=file(ver+'shot-'+name+'.jpg')
  if(ver&&existsSync(target))continue
  const data=await page.evaluate(args=>window.trio.capture(...args),[1,{fold},{az,el,dist}])
  writeFileSync(target,Buffer.from(data,'base64'))
 }
}
async function show(name,title,body,note,w=2340){
 const doc='<!doctype html><meta charset=utf-8><style>body{background:#100d1c;color:white;font:22px Microsoft YaHei;margin:36px}h1{font-size:34px}h2{font-size:24px;color:#afff00}main{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}main.two{grid-template-columns:repeat(2,1fr)}figure{margin:0;aspect-ratio:16/9;overflow:hidden;position:relative}img,svg{position:absolute;display:block}p{color:#e0d8f9;line-height:1.65}b{font-size:22px;color:#dbd5ed}</style><h1>东北大学 TDT　　 /　'+title+'</h1>'+body+'<p>'+note+'</p>'
 writeFileSync(file(name+'.html'),doc)
 await page.setViewportSize({width:w,height:850});await page.goto(file(name+'.html').href)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))})
 await page.screenshot({path:fileURLToPath(file(name+'.jpg')),fullPage:true,quality:96})
}
const img=(n,s=1)=>'<figure><img src="'+n+'.jpg" style="width:'+s*100+'%;left:'+(50-50*s)+'%;top:'+(50-50*s)+'%"></figure>'
const cols='<main><b>实拍原帧</b><b>上一轮预审</b><b>这次修订</b></main>'
const row=([n,,,,,label])=>'<h2>F'+n+'　'+label+'</h2><main>'+img('details/tdt-'+n)+img('td-first/shot-'+n,1.15)+img('shot-'+n,1.15)+'</main>'
await show('td-open','展开斜视',cols+row(views[0])+row(views[1]),'两版模型锁定同一虚拟镜头、同一裁切。底盘和装甲尺寸不变。原片机位按画面近似匹配。')
await show('td-low','收纳与后舱',cols+row(views[6])+row(views[2])+row(views[3]),'F985 和 F991 的背舱随大偏航座保持水平。F815 按背舱尾端和装甲位置对照。')
const grid='<main class="two"><b>上一轮预审</b><b>这次修订</b></main>'+['plan','fold'].map((n,k)=>'<h2>'+(k?'收纳':'展开')+'　 /　右侧为车头方向 →</h2><main class="two">'+img('td-first/shot-'+n,1.1)+img('shot-'+n,1.1)+'</main>').join('')
await show('td-plan','俯视',grid,'灯条在后侧。蓝色雷达与横滚座处于同一横向位置。两行分别为模型展开和折叠，不与实拍斜视混排。',1880)
}finally{await browser.close()}
