import {chromium} from 'playwright'
import {build as bundle} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import * as T from 'three'
import {build} from './models.mjs'
const root=new URL('./',import.meta.url),out=new URL('../../build/tunnel-trio/',root)
const file=n=>new URL(n,out)
const old=readFileSync(file('td-first/models.mjs'),'utf8')
const bundleCode=await bundle({write:false,format:'iife',bundle:true,minify:true,stdin:{resolveDir:fileURLToPath(root),contents:`
 import {build} from './models.mjs'
 import {build as archived} from '../../build/tunnel-trio/v3/tunnel_trio/models.mjs'
 import {build as small} from 'firstReview'
 import {stage} from './scene.mjs'
 const canvas=document.querySelector('canvas'),scene=stage(canvas)
 const versions=[archived(1),small(1),build(1)]
 const rig=build(1)
 const big=()=>rig.root.getObjectByName('MainYaw')
 window.take=([idx,fold,az,el,dist])=>{
  const from=versions[idx]
  from.pose({fold})
  big().removeFromParent()
  rig.body.add(from.root.getObjectByName('MainYaw').clone())
  rig.root.updateMatrixWorld(true)
  Object.assign(scene.view,{az,el,dist})
  scene.draw({i:1,drive:false,x:0,z:0,heading:0,rig,box:{min:0}})
  return canvas.toDataURL('image/jpeg',.96).split(',')[1]
 }
`},plugins:[{name:'first',setup(b){
 b.onResolve({filter:/^firstReview$/},()=>({path:'firstReview',namespace:'first'}))
 b.onLoad({filter:/.*/,namespace:'first'},()=>({contents:old,resolveDir:fileURLToPath(root)}))
}}]})
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--mute-audio']})
const page=await browser.newPage({viewport:{width:1600,height:900}})
const views=[['plan',0,0,Math.PI/2-.00001,1.55],['fold',1,0,Math.PI/2-.00001,1.55],['open',0,.50,.125,1.33],['885',0,2.57,.46,1.33]]
try{
await page.setContent('<body style="margin:0"><canvas style="width:1600px;height:900px"></canvas></body>')
await page.addScriptTag({content:bundleCode.outputFiles[0].text})
for(let i=0;i<3;i++)for(const [s,...v] of views){
 const b=await page.evaluate(args=>window.take(args),[i,...v])
 writeFileSync(file('size-'+s+'-'+i+'.jpg'),Buffer.from(b,'base64'))
}
const shot=async(name,doc,width)=>{
 const txt='<!doctype html><meta charset=utf-8><style>body{background:#100c1d;color:white;margin:36px;font:22px Microsoft YaHei}h1{font-size:34px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:15px}figure{position:relative;overflow:hidden;margin:0;aspect-ratio:16/9}img{width:118%;position:absolute;top:-9%;left:-9%}p{line-height:1.6;color:#d4cceb}h2{color:#afff00;font-size:24px}span{color:#afff00}</style>'+doc
 writeFileSync(file(name+'.html'),txt)
 await page.setViewportSize({width,height:900})
 await page.goto(file(name+'.html').href)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))})
 await page.screenshot({path:fileURLToPath(file(name+'.jpg')),quality:97,fullPage:true})
}
await shot('td-three','<h1>东北大学 TDT　 /　同一底盘上的三版上装</h1><p>只替换大偏航座以上组件，使用同一底盘、轮组和镜头。标的是穿过圆标中心的主舱纵深，排除灯条、侧翼与支架。车头朝右。</p><main><b>截图中栏的大舱　268 mm</b><b>上一轮小舱　130 mm</b><b><span>本轮主舱　336 mm</span></b></main>'+views.map(([v],j)=>'<h2>'+['展开俯视','折叠俯视','F979 对应展开视角','F885 对应展开视角'][j]+'</h2><main>'+[0,1,2].map(i=>'<figure><img src="size-'+v+'-'+i+'.jpg"></figure>').join('')+'</main>').join(''),2440)
// Exact orthographic footprint in the model coordinates. Clip the loaded roof mesh to the chassis plate.
const r=build(1),pts=[],faces=[]
const roof=r.root.getObjectByName('Roof')
roof.traverse(o=>{
 if(!o.isMesh)return
 const g=o.geometry,a=g.attributes.position,idx=g.index.array
 for(let i=0;i<idx.length;i+=3){
  const pp=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(a,idx[i+k]).applyMatrix4(o.matrixWorld).multiplyScalar(1000))
  if(!pp.every(t=>Math.abs(t.y-240)<.01))continue
  const tri=pp.map(t=>[Math.round(t.x*1000)/1000,Math.round(t.z*1000)/1000])
  faces.push(tri);pts.push(...tri)
 }
})
const deck=[[-111.5,-198.5],[111.5,-198.5],[218.5,-91.5],[218.5,91.5],[111.5,198.5],[-111.5,198.5],[-218.5,91.5],[-218.5,-91.5]]
const area=p=>Math.abs(p.reduce((s,[x,y],i)=>{const [u,v]=p[(i+1)%p.length];return s+x*v-y*u},0))/2
const clip=tri=>{
 let poly=tri
 for(let i=0;i<deck.length;i++){
  const [a,b]=deck[i],[c,d]=deck[(i+1)%deck.length],dist=([x,y])=>(c-a)*(y-b)-(d-b)*(x-a)
  const q=[]
  poly.forEach((u,j)=>{
   const v=poly[(j+1)%poly.length],du=dist(u),dv=dist(v)
   if(du>=0)q.push(u)
   if((du<0)!==(dv<0))q.push(u.map((k,h)=>k+(v[h]-k)*du/(du-dv)))
  })
  poly=q
 }
 return poly
}
const fullArea=faces.reduce((s,p)=>s+area(p),0),overlap=faces.reduce((s,p)=>s+area(clip(p)),0)
const ratio=(overlap/area(deck)*100).toFixed(1)
const xs=pts.map(p=>p[0])
const lines=faces.flatMap(p=>p.flatMap(([x,y],i)=>{const [u,v]=p[(i+1)%3];return y*v<0?[x+(u-x)*y/(y-v)]:[]}))
const record={roofArea:fullArea,deckArea:area(deck),overlap,ratio,roofDepth:[Math.min(...xs),Math.max(...xs)],centreDepth:[Math.min(...lines),Math.max(...lines)]}
console.log(record);writeFileSync(file('td-area.json'),JSON.stringify(record,null,2))
const poly=p=>p.map(([x,y])=>x+','+y).join(' ')
const line=(x,y,u,label,c)=>'<path stroke="'+c+'" stroke-width="1.6" d="M'+x+' '+(y-7)+'v14m0 -7H'+u+'m0 -7v14"/><text x="'+(x+u)/2+'" y="'+(y-7)+'" text-anchor="middle" font-size="15" fill="'+c+'">'+label+'</text>'
const svg='<svg viewBox="-380 -383 760 786" style="width:100%;font-family:Microsoft YaHei"><rect x="-311.32" y="-298.32" width="622.64" height="596.64" stroke="#958ca9" stroke-dasharray="6 6" fill="none"/><polygon fill="#302849" points="'+poly(deck)+'"/>'+faces.map(t=>'<polygon fill="#405932" stroke="#405932" points="'+poly(t)+'"/>').join('')+faces.map(t=>'<polygon fill="#597935" stroke="#597935" points="'+poly(clip(t))+'"/>').join('')+'<polygon stroke="#53e8ff" stroke-width="1.7" fill="none" points="'+poly(deck)+'"/><path stroke="white" d="M0 -215V213" stroke-dasharray="3 4"/><circle cx="-65" cy="0" r="44" fill="#d6d7e1"/><circle cx="0" cy="174" r="24" fill="#0c9ff7"/><circle cx="0" cy="0" r="9" fill="#ffb156"/><text x="251" y="0" fill="white" font-size="16">车头 →</text>'+line(-311.32,-324,311.32,'护圈外廓 622.6 mm','#ded9ed')+line(-218.5,-243,218.5,'承载板 437 mm','#53e8ff')+line(-225,-65,111,'圆标中心剖线 336 mm','#fff')+line(-218.5,65,111,'板内覆盖 329.5 mm','#afff00')+'<path d="M-225 -72V0H111V-72 M-218.5 0V65 M111 0V65" fill="none" stroke="white" stroke-dasharray="4 4"/><text x="-285" y="344" font-size="17" fill="#afff00">纵向覆盖 75.4%　　　舱体投影与承载板重合面积 '+ratio+'%</text></svg>'
await shot('td-measure','<h1>主舱与底盘　 /　模型俯视量线</h1><section style="display:grid;grid-template-columns:1fr 1fr;align-items:center"><div><figure style="aspect-ratio:1"><img style="height:93%;width:auto;left:50%;top:3.5%;transform:translateX(-50%)" src="size-fold-2.jpg"></figure></div>'+svg+'</section><p>右图为正投影，单位为毫米。青线为底盘承载板，绿面来自主舱网格，灰框为四角护圈的最大外接框。橙点是中轴，蓝点是雷达。主舱后沿有 6.5 mm 超出承载板。两种百分比分别按中线长度和俯视投影重合面积计算。</p>',1760)
}finally{await browser.close()}
