import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {data} from './models.mjs'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const json=name=>JSON.parse(readFileSync(new URL(name+'.json',out),'utf8'))
const results=json('checks')
const browser=await chromium.launch({channel:'msedge',headless:true})
const page=await browser.newPage({viewport:{width:1824,height:800}})
async function sheet(name,title,rows,legend){
 const target=new URL(name+'.html',out)
 writeFileSync(target,`<!doctype html><meta charset="utf-8"><title>${title}</title>
 <style>
 *{box-sizing:border-box}body{margin:0;padding:40px 44px;background:#100c20;color:#faf8ff;font:20px "Microsoft YaHei",sans-serif}
 header,section,footer{display:flex;justify-content:space-between;align-items:center}header{padding-bottom:23px;border-bottom:1px solid #6d6389}header b{font:bold italic 32px Arial;letter-spacing:1px}
 h1{margin:0;font-size:34px}span{color:#afff00}section{margin-top:21px;margin-bottom:12px}section b{font-size:24px}em{font:600 20px Consolas;color:#b7a3ff;margin-right:18px}
 main{display:grid;gap:14px;grid-template-columns:repeat(4,minmax(0,1fr))}figure{margin:0;background:#231c36;overflow:hidden;border-radius:9px}
 img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:black}figcaption{padding:11px 16px 13px;font-size:18px;color:#e3dbfc}
 footer{padding-top:25px;font-size:17px;color:#c6bbdf;line-height:1.5}section div{color:#c6bbdf}small{font-size:17px;color:#cec6df}
 </style><header><b>ARTINX <span>/</span> <small>越隧试车场</small></b><h1>${title}</h1></header>${rows}
 <footer>${legend}</footer>`)
 await page.goto(target.href)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))})
 await page.screenshot({path:fileURLToPath(new URL(name+'.jpg',out)),type:'jpeg',quality:96,fullPage:true})
}
const photo=(url,cap)=>'<figure><img src="'+url+'"><figcaption>'+cap+'</figcaption></figure>'
try{
 const rows=data.map(({name,school,index,key,ref})=>{
  const list=json('source/'+key).frames
  const r=results[key]
  const src=i=>photo('source/'+list[i].file,'原帧　'+list[i].time.toFixed(2)+' s　'+list[i].label)
  const render=(st,state,h)=>photo('views/'+key+'-'+st+'.jpg','模型　'+state+'　'+h.toFixed(1)+' mm')
  return '<section><b><em>0'+(index+1)+'</em>'+school+'　'+name+'</b><div>模型低姿余量　<span>'+r.autoMarginMm.toFixed(1)+' mm</span></div></section><main>'+
   src(ref[0])+render('high','常态',r.standing.top)+src(ref[1])+render('low','低姿',r.lowered.top)+'</main>'
 }).join('')
 await sheet('comparison','原帧与三维模型　 /　常态和低姿',rows,'左侧原帧按视频时间定位，右侧为关节模型。尺寸按画面比例拟合，统一按 250 mm 净高试车。数值仅描述演示模型。')
 const tests=data.map(({name,school,index,key,feature,axis})=>{
  const r=results[key]
  return '<section><b><em>0'+(index+1)+'</em>'+school+'　'+name+'</b><div>模型宽度　'+r.standing.width.toFixed(1)+' → '+r.lowered.width.toFixed(1)+' mm</div></section><main>'+
   ['high','low','gate','action'].map((v,k)=>photo('views/'+key+'-'+v+'.jpg',['常态',axis,'越隧试驾',feature][k])).join('')+'</main>'
 }).join('')
 await sheet('motions','三台样车　 /　动作分解',tests,'试车场中按数字键切换机器人，E 切换高低姿，F 在常态触发专项动作。')
}finally{await browser.close()}
