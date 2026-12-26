import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
const out=new URL('../../build/tunnel-trio/',import.meta.url),file=f=>new URL(f,out)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--mute-audio']})
const page=await browser.newPage({viewport:{width:1600,height:900}})
const mode=process.argv[2]
const list={
 side:[[2,'nj2-front',1.57,.105,1.25,{},'njust-195','常态　·　轮组收紧　 /　F195'],[2,'nj2-side',2.21,.13,1.44,{},'njust-0','前斜视　·　侧面长灯　 /　F0'],[2,'nj2-lamp',2.78,.22,1.31,{},'njust-945','侧面　·　LI01 全长与云台　 /　F945 局部'],[2,'nj2-low',1.57,.105,1.25,{suspension:1},'njust-226','悬挂外展　·　瞄具仍抬起　 /　F226'],[2,'nj2-top',.23,1.32,1.51,{fold:.5},'njust-1244','俯视　·　灯条与枪管平行　 /　F1244']],
 nj:[[2,'nj-rear',-.86,.2,1.49,{fold:.6,sight:0},'njust-1340','后斜视　·　头后横灯　 /　F1340'],[2,'nj-front',1.57,.105,1.25,{},'njust-195','正面　 /　F195']],
 td:[[1,'td-low',.50,.125,1.33,{fold:1},'tdt-991','低姿　 /　F991'],[1,'td-bay',-2.15,.12,1.32,{},'tdt-815','背舱与装甲　 /　F815'],[1,'td-normal',.50,.125,1.33,{},'tdt-979','横滚支座与雷达　 /　F979'],[1,'td-plan',0,1.568,1.44,{fold:1},'tdt-885','俯视　·　折叠　 /　左列为 F885 展开斜视参考']],
 ec:[[0,'ec-bay',-2.71,.25,1.12,{},'ecust-612','侧后视　·　云台尾部电气舱　 /　F612 侧视参考'],[0,'ec-plate',.08,.09,1.1,{fold:.6},'ecust-1119','侧装甲、固定结构和灯罩　 /　F1119'],[0,'ec-side',.76,.065,1.25,{},'ecust-125','侧装甲和长灯条　 /　F125'],[0,'ec-front',1.3,.165,1.13,{},'ecust-696','前装甲近景　 /　F696']]
}[mode]
for(const ver of (mode==='side'?['prior','current']:mode==='td'?['v3','current']:['current'])){
 await page.goto(file(ver==='v3'?'v3/index.html':ver==='prior'?'f1340.html':'index.html').href)
 await page.waitForFunction(()=>window.trio)
 for(const [i,name,az,el,dist,pose] of list){
  const data=await page.evaluate(args=>window.trio.capture(...args),[i,ver==='prior'&&name==='nj2-low'?{fold:1}:pose,{az,el,dist}])
  writeFileSync(file(ver+'-'+name+'.jpg'),Buffer.from(data,'base64'))
 }
}
const names={side:'南京理工大学　 /　侧灯与主动悬挂',nj:'南京理工大学　 /　F1340 右栏造型',td:'东北大学 TDT　 /　底盘与上装',ec:'华东理工大学　 /　装甲与侧灯'}
const cols=mode==='td'||mode==='side'?3:2
const html='<!doctype html><meta charset="utf-8"><style>body{background:#100d1c;color:white;font:22px Microsoft YaHei;margin:36px}h1{font-size:34px}h2{font-size:24px;color:#afff00}main{display:grid;grid-template-columns:repeat('+cols+',1fr);gap:13px}figure{margin:0;aspect-ratio:16/9;overflow:hidden;position:relative}img{position:absolute;width:100%}p{color:#e0d8f9}</style><h1>'+names[mode]+'　　　/　预审</h1><main><b>原视频</b>'+(cols===3?'<b>用户截图右栏版本</b>':'')+'<b>本次预览</b></main>'+list.map(([i,name,az,el,dist,pose,ref,caption])=>{
 const src=['details/'+ref,...(cols===3?[mode==='side'?'prior-'+name:'v3-'+name]:[]),'current-'+name]
 return '<h2>'+caption+'</h2><main>'+src.map((fn,k)=>{
  const zoom=k===0?1:mode==='side'?1:mode==='nj'?name==='nj-rear'?1.2:1:mode==='ec'?name==='ec-bay'?1.13:name==='ec-plate'?1.08:1.23:name==='td-plan'?1.04:1.18
  return '<figure><img src="'+fn+'.jpg" style="width:'+100*zoom+'%;left:'+(50-50*zoom)+'%;top:'+(50-50*zoom)+'%"></figure>'
 }).join('')+'</main>'
}).join('')+'<p>'+({side:'左右两版模型同镜头。F226 单独展悬挂，右栏保留上瞄具。旧版瞄具随降姿联动。灯条沿车侧安装。',nj:'保留右栏的侧置相机框、后舱和横灯。原片有斜坡，模型在水平展台。',td:'两版模型镜头、尺寸换算和裁切一致。原片透视与模型有差异。装甲离地高度为画面估计，尚未完成干涉及过洞复测。',ec:'本图核对标准装甲外框、紧固件与灯罩。独立侧面长灯条维持 LI01。'}[mode])+'</p>'
writeFileSync(file('review-'+mode+'.html'),html)
await page.setViewportSize({width:cols===3?2500:1950,height:900})
await page.goto(file('review-'+mode+'.html').href)
await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))})
await page.screenshot({path:fileURLToPath(file('review-'+mode+'.jpg')),fullPage:true,quality:96})
await browser.close()
