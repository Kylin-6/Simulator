import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {data} from './models.mjs'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const ref=JSON.parse(readFileSync(new URL('../../config/rules.json',import.meta.url),'utf8')).robot_designs
const arr=[
 ['ecust-1104.jpg',305,106,[[169,149],[135,217],[144,262],[211,262]]],
 ['tdt-0009.jpg',2773,140,[[373,175],[381,242],[241,185],[241,267]]],
 ['njust-0195.jpg',2733,130,[[285,180],[285,249],[143,222],[143,302]]]
].map(([file,slot,wheel,pts],i)=>{
 const {school,key}=data[i],v=ref[slot]
 const frame=JSON.parse(readFileSync(new URL('source/'+key+'.json',out),'utf8')).frames.find(f=>f.file===file)
 return {school,slot,wheel,pts,file,time:frame.time,armor:1000*v.armor_height_m}
})
const html=`<!doctype html><meta charset="utf-8"><title>越隧试车场 · 画面比例复核</title><style>
*{box-sizing:border-box}body{background:#110e20;color:#f3f3ff;font:17px/1.6 "Microsoft YaHei",sans-serif;margin:0;padding:30px 3.5%}
h1{font-size:31px;margin:0 0 7px}p{margin:6px 0;color:#d5cee6}section,header{display:flex;align-items:center;justify-content:space-between}
section{background:#211a34;padding:16px 22px;gap:30px;margin:14px 0;border-radius:10px}article{flex:1}
figure{width:48%;position:relative;flex:none;margin:0}img{display:block;width:100%;border-radius:5px}svg{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
h2{font-size:22px;margin:0 0 4px}strong{color:#afff00;font-weight:600}b{color:#63ddff}span{color:#ffde77}
circle{cursor:move;stroke:#140f2b;stroke-width:1}line{stroke-width:2.3;pointer-events:none}
button{border:1px solid #8069bb;background:#412b70;padding:10px 15px;border-radius:6px;color:white;cursor:pointer}small{color:#beb4d4;font-size:15px}
@media(max-width:970px){section{display:block}figure{width:100%}h2{margin-top:12px}}
</style>
<header><h1>原帧读数　/　用装甲高度估算轮径</h1><button onclick="location.reload()">重置量线</button></header>
<p>拖动照片上的端点复核。读数统一换算至 560 × 316 的显示坐标，量线由人工按可见轮廓选取。</p>
<p><b>青线为装甲高度</b>　<span>黄线为车轮外径</span>　模型参考直径 ≈ 项目装甲高度 × 黄线长度 ÷ 青线长度</p>
<div id="items"></div><p>投影会受装甲倾斜、相机视角和前后距离影响。三台车的原视频均未提供完整尺寸，画面比例只用于复核外形。</p>
<p>常态和低姿高度来自三维网格。华东理工 31.50 秒及东北大学 35.40 秒出现 250 毫米相关字幕。南京理工沿用这一试驾净高。</p>
<script>
const items=${JSON.stringify(arr)}
items.forEach(({pts,file,time,school,slot,wheel,armor})=>{
 const row=document.createElement('section')
 row.innerHTML='<figure><img src="source/'+file+'"><svg viewBox="0 0 560 316" preserveAspectRatio="none"></svg></figure>'+
  '<article><h2>'+school+'　<small>'+time.toFixed(2)+' 秒</small></h2>'+
  '<small>'+file+'　·　项目车型 '+slot+'</small><p>项目装甲高度　'+armor+' mm</p><div></div>'+
  '<p>本版模型轮径　<strong>'+wheel+' mm</strong></p><small>量线只更新读数，不改动模型。</small></article>'
 document.getElementById('items').append(row)
 const svg=row.querySelector('svg'),text=row.querySelector('article div')
 const shape=(kind,color)=>{const o=document.createElementNS('http://www.w3.org/2000/svg',kind);o.setAttribute(kind==='line'?'stroke':'fill',color);svg.append(o);return o}
 const lines=[shape('line','#63ddff'),shape('line','#ffde77')]
 const dots=pts.map((p,i)=>{
  const o=shape('circle',i<2?'#63ddff':'#ffde77')
  o.setAttribute('r',4.3)
  o.onpointerdown=e=>o.setPointerCapture(e.pointerId)
  o.onpointermove=e=>{
   if(!o.hasPointerCapture(e.pointerId))return
   const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse())
   p[0]=Math.max(0,Math.min(560,q.x));p[1]=Math.max(0,Math.min(316,q.y));draw()
  }
  return o
 })
 function draw(){
  dots.forEach((o,i)=>{
   for(const [j,k] of ['x','y'].entries()){
    o.setAttribute('c'+k,pts[i][j]);lines[Math.floor(i/2)].setAttribute(k+(1+i%2),pts[i][j])
   }
  })
  const d=i=>Math.hypot(pts[i][0]-pts[i+1][0],pts[i][1]-pts[i+1][1])
  text.innerHTML='<p><b>装甲　'+d(0).toFixed(1)+' px</b>　<span>车轮　'+d(2).toFixed(1)+' px</span></p><p>单帧粗估轮径　'+(d(0)>1?Math.round(armor*d(2)/d(0))+' mm':'请拉开青线端点')+'</p>'
 }
 draw()
})
</script>`
const file=new URL('evidence.html',out)
writeFileSync(file,html)
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
 const page=await browser.newPage({viewport:{width:1310,height:860}})
 await page.goto(file.href)
 await page.screenshot({path:fileURLToPath(new URL('evidence.jpg',out)),fullPage:true,quality:96})
 const target=page.locator('circle').first(),r=await target.boundingBox()
 const values=await page.locator('article div').allTextContents()
 console.log(values)
 await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x,r.y-30);await page.mouse.up()
 if(values[0]===await page.locator('article div').first().textContent())throw Error('drag')
}finally{await browser.close()}
