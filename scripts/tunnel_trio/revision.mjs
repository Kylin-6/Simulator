import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const path=n=>fileURLToPath(new URL(n,out))
const refs=JSON.parse(readFileSync(path('details/index.json'),'utf8'))
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--mute-audio']})
const ec1=[.76,.065,1.25],ec2=[1.3,.165,1.13],td1=[2.57,.46,1.33],td2=[.50,.125,1.33],nj1=[1.57,.105,1.25],nj2=[2.45,.25,1.37],nj3=[.23,1.32,1.51]
const main=[
 [0,'ecust-125',ec1,{},'华东理工　侧灯条与低矮云台'],
 [0,'ecust-711',ec2,{},'华东理工　枪管前端与两侧附件'],
 [1,'tdt-885',td1,{},'东北大学 TDT　宽背舱与云台支架'],
 [1,'tdt-815',[-2.15,.12,1.32],{},'东北大学 TDT　背舱尾端与灯条'],
 [2,'njust-195',nj1,{},'南京理工　正面上装轮廓'],
 [2,'njust-1244',nj3,{fold:.5},'南京理工　俯视　独立云台与车体尺度'],
]
const roll=[979,983,985,987,989,991].map((j,k)=>[1,'tdt-'+j,td2,{fold:(j-979)/12},['起始 · 枪口下俯','支架侧翻','中间姿态','组件进入车侧','接近收纳位置','低姿 · 背舱保持水平'][k]])
const close=[
 [0,'ecust-531',[2.38,.26,1.18],{},'华东理工　银色立柱与前端光窗'],
 [0,'ecust-696',ec2,{},'华东理工　灯条与两侧附件'],
 [2,'njust-945',nj2,{},'南京理工　瞄具抬起'],
 [2,'njust-961',nj2,{sight:0},'南京理工　瞄具向侧面收下']
]
const nj=[main[4],[2,'njust-226',nj1,{fold:1},'低姿正面　轮组展开与瞄具侧收'],
  [2,'njust-0',[2.21,.13,1.44],{},'前斜视　主体、光学框与支撑'],
  main[5],[2,'njust-1340',[-.86,.20,1.49],{fold:.6,sight:0},'后斜视　灯条横装在云台头后方']]
const td=[[1,'tdt-9',[.91,.10,1.35],{},'正前斜视　前伸头部与车体比例'],main[2],main[3],roll[0],roll.at(-1),
 [1,'tdt-1029',[-.92,.49,1.48],{fold:1},'低姿后斜视　大背舱和横置云台']]
const lights=[main[0],nj.at(-1),main[3]]
const all=[...new Set([...main,...roll,...close,...nj,...td])]
function shot(prefix,stem){return 'details/'+prefix+'-'+stem+'.jpg'}
try{
 if(!process.argv.includes('--layout'))for(const prefix of ['old','new']){
  const page=await browser.newPage({viewport:{width:1600,height:900}})
  page.on('pageerror',console.error)
  await page.goto(new URL((prefix==='old'?'v2/':'')+'index.html',out).href)
  await page.waitForFunction(()=>window.trio)
  for(const [i,stem,[az,el,dist],pose] of all){
   const dst=path(shot(prefix,stem))
   if(prefix==='old'&&process.argv.includes('--reuse')&&existsSync(dst))continue
   const base=await page.evaluate(args=>window.trio.capture(...args),[i,pose,{az,el,dist}])
   writeFileSync(dst,Buffer.from(base,'base64'))
  }
  await page.close()
 }
 const page=await browser.newPage({viewport:{width:2180,height:840}})
 async function sheet(file,title,list,note){
  const rows=list.map(([i,stem,view,pose,label])=>{
   const ref=refs[stem]
   const n=+stem.split('-')[1]
   const opts={
    'ecust-711':[[1.96,44,55],[2.2,49,32]],'ecust-696':[[1.73,63,50],[2.2,49,32]],
    'ecust-531':[[1,50,50],[2.2,37,32]],'njust-945':[[1,50,50],[2.35,40,35]],'njust-961':[[1,50,50],[2.35,40,35]],
    'tdt-815':[[1.02,52,51],[1.16,50,50]],'ecust-125':[[1,50,50],[1.24,50,45]],
    'njust-195':[[1.12,48,60],[1,50,50]],'njust-1244':[[1,50,50],[1.28,50,50]],
    'tdt-885':[[1,50,50],[1.24,50,49]],'tdt-9':[[1,50,50],[1.13,50,50]],
    'njust-226':[[1,50,50],[1.10,50,50]],'njust-0':[[1,50,50],[1.13,50,50]],
    'njust-1340':[[1,50,50],[1.20,50,50]],'tdt-1029':[[1,50,50],[1.18,50,50]]
   }
   const [original,model]=opts[stem]??[[1,50,50],[1.34,51,49]]
   const figure=(url,[s,x,y])=>'<figure><img src="'+url+'" style="width:'+s*100+'%;left:'+(50-s*x)+'%;top:'+(50-s*y)+'%"></figure>'
   return '<section><b>'+label+'</b><small>'+ref.seconds.toFixed(3)+' s　 /　F'+n+'</small></section><main>'+figure('details/'+stem+'.jpg',original)+figure(shot('old',stem),model)+figure(shot('new',stem),model)+'</main>'
  }).join('')
  const html=`<!DOCTYPE html><meta charset="utf-8"><title>${title}</title><style>
  *{box-sizing:border-box}body{margin:0;padding:2vw 2.3vw;background:#110e20;color:white;font:1.23vw "Microsoft YaHei",sans-serif}
  h1{font-size:2vw;margin:0}header,section{display:flex;justify-content:space-between;align-items:center}
  header{padding-bottom:1vw;border-bottom:1px solid #524571}header i{font:italic 900 1.5vw Arial}
  main{display:grid;grid-template-columns:repeat(3,1fr);gap:.6vw}figure{margin:0;position:relative;aspect-ratio:16/9;overflow:hidden;border-radius:.38vw}
  img{position:absolute;display:block}section{margin:1.02vw 0 .55vw}small,p{font-size:1vw;line-height:1.6;color:#d9cfee}
  strong{font-size:1.16vw;letter-spacing:.05em;color:#d1c2f4}span{color:#afff00}#head{margin-top:1.15vw}
  </style><header><h1>${title}</h1><i>ARTINX　<span>/</span>　TUNNEL</i></header>
  <main id="head"><strong>01　视频原帧</strong><strong>02　上一修订版</strong><strong><span>03　本次新版</span></strong></main>
  ${rows}<p>${note}　原片按画面选取近似视角，上一版与本次新版使用同一虚拟镜头与裁切。尺寸为外观拟合，时间来自原视频。</p>`
  writeFileSync(path(file+'.html'),html)
  await page.goto(new URL(file+'.html',out).href)
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))})
  await page.screenshot({path:path(file+'.jpg'),type:'jpeg',quality:95,fullPage:true})
 }
 await sheet('njust-v3','南京理工　 /　云台与整车比例',nj,'原片透视、车身倾角和底盘朝向随镜头变化。模型长灯条横装在头后，悬挂和装甲尺寸沿用上一版。')
 await sheet('tdt-v3','东北大学 TDT　 /　前伸与背舱',td,'模型转轴前伸 89 → 132 mm。上盖长宽 214 × 366 → 268 × 416 mm。')
 await sheet('li01-v3','LI01　 /　同一模块，三种安装位置',lights,'三车使用同一份 LI01 模型。两端盖外沿距离 285 mm。')
 await sheet('revision','三车上装　 /　原帧与两版模型',main,'三台车的部件分别按各自视频建模。')
 await sheet('fold-path','东北大学 TDT　 /　横滚收纳过程',roll,'上一版与本次新版按同一帧段的进度排列。视频没有给出编码器数值，关节角由外形轨迹拟合。')
 await sheet('closeups','步兵云台　 /　附件与瞄具细节',close,'近景重点对照枪管两侧、灯条和瞄具的运动方向。')
}finally{await browser.close()}
