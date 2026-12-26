import * as T from 'three'
import {build as previous} from '../../build/tunnel-trio/v2/tunnel_trio/models.mjs'
import {build} from './models.mjs'
import {writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const details=JSON.parse(readFileSync(new URL('details/index.json',out)))
const rnd=x=>Math.round(x*1000)/1000
const size=node=>{
 const {x,y,z}=new T.Box3().setFromObject(node,true).getSize(new T.Vector3()).multiplyScalar(1000)
 return {length:rnd(x),width:rnd(z),height:rnd(y)}
}
const results={}
for(const [key,make] of [['v2',previous],['v3',build]]){
 const nj=make(2),td=make(1)
 const n=name=>nj.root.getObjectByName(name)
 const t=name=>td.root.getObjectByName(name)
 const record={pitchAssembly:size(n('Pitch')),sight:size(n('Sight')),full:size(nj.root)}
 if(key==='v3')Object.assign(record,{frameWithOpticsAndPitch:size(n('HeadFrame')),opticCage:size(n('OpticFrame'))})
 nj.pose({fold:1});record.low=size(nj.root)
 const dist=[]
 const A=new T.Vector3(),B=new T.Vector3()
 for(let i=-180;i<=180;i+=2){
  td.pose({yaw:i*Math.PI/180})
  t('MainYaw').getWorldPosition(A);t('Roll').getWorldPosition(B)
  dist.push(Math.hypot(A.x-B.x,A.z-B.z)*1000)
 }
 assert(Math.max(...dist)-Math.min(...dist)<1e-6)
 td.pose()
 const pivot=t('Roll').position.clone()
 const fold=[]
 for(let i=0;i<=100;i++){
  td.pose({fold:i/100})
  assert(t('Roll').position.equals(pivot))
  if(i%25===0)fold.push({percent:i,rollDeg:rnd(t('Roll').rotation.x*180/Math.PI),pitchCenter:t('Pitch').getWorldPosition(A).multiplyScalar(1000).toArray().map(rnd)})
 }
 td.pose()
 assert(t('Roll').position.equals(pivot)&&Math.abs(t('Roll').rotation.x)<1e-9)
 results[key]={njust:record,tdt:{yawSweepSamples:dist.length,minOffset:rnd(Math.min(...dist)),maxOffset:rnd(Math.max(...dist)),fold}}
}
for(const state of ['low','full'])assert.equal(results.v2.njust[state].width,results.v3.njust[state].width)
const marks=[
 ['njust-195','支承外宽 / 前轮中心距',[[324,269,565,269],[244,447,637,447]],[[386,207,569,207],[286,388,675,388]],[[357,189,603,189],[286,388,675,388]]],
 ['njust-195','上装高度 / 正面装甲高度',[[445,150,445,300],[428,302,428,427]],[[483,95,483,223],[480,228,480,349]],[[482,49,482,223],[480,228,480,349]]],
 ['njust-195','相机外框宽 / 装甲灯距',[[344,216,405,216],[365,370,489,370]],[[386,191,435,191],[412,286,548,286]],[[370,161,439,161],[412,286,548,286]]],
 ['njust-1244','黄板后缘至枪口 / 前后装甲中心距',[[422,190,620,244],[252,203,648,260]],[[468,252,595,281],[345,244,615,299]],[[453,242,628,281],[345,244,615,299]]],
 ['tdt-979','底盘投影中点至小偏航座 / 至前装甲中心',[[432,256,531,256],[432,399,693,399]],[[476,232,534,232],[476,357,670,357]],[[476,232,567,232],[476,357,670,357]]],
 ['tdt-815','背盖投影跨度 / 护圈外宽',[[318,242,690,242],[244,365,789,365]],[[354,226,678,226],[241,364,718,364]],[[325,219,702,219],[241,364,718,364]]]
]
const len=([x,y,X,Y])=>Math.hypot(x-X,y-Y)
const reads=marks.map(([id,label,...trio])=>({id,label,seconds:details[id].seconds,measurements:trio.map(([a,b])=>({a,b,pixels:[rnd(len(a)),rnd(len(b))],ratio:rnd(len(a)/len(b))}))}))
writeFileSync(new URL('proportions.json',out),JSON.stringify({unit:'mm',results,projection:{canvas:[960,540],order:['video','v2','v3'],method:'manual image-space landmarks',reads}},null,2))
const cells=reads.map(({id,label,seconds,measurements})=>'<h2>'+label+'　'+seconds.toFixed(3)+' s</h2><section>'+measurements.map(({a,b,pixels,ratio},i)=>{
 const src='details/'+['','old-','new-'][i]+id+'.jpg'
 return '<article><div><img src="'+src+'"><svg viewBox="0 0 960 540">'+[a,b].map(([x,y,X,Y],k)=>'<path stroke="'+(k?'#70e7ff':'#afff00')+'" d="M'+x+' '+y+'L'+X+' '+Y+' M'+(x-5)+' '+(y-5)+'l10 10m0 -10l-10 10 M'+(X-5)+' '+(Y-5)+'l10 10m0 -10l-10 10"/>').join('')+'</svg></div><p>'+['视频原帧','上一版','第三版'][i]+'　'+pixels.map(x=>x.toFixed(1)).join(' / ')+' px　≈ '+ratio.toFixed(2)+'</p></article>'
}).join('')+'</section>').join('')
writeFileSync(new URL('proportions.html',out),'<!doctype html><html lang="zh"><meta charset="utf-8"><title>云台外形量线</title><style>body{background:#0f0b1d;color:white;font:16px system-ui;padding:1vw}section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1vw}div{position:relative}img,svg{display:block;width:100%}svg{position:absolute;inset:0;stroke-width:3;filter:drop-shadow(0 0 2px black)}h2{font-size:19px;margin-top:32px}p{color:#dfdbef}button{padding:10px 22px;font:inherit;background:#afff00;border:none;cursor:pointer}body.hide svg{display:none}</style><h1>云台外形量线</h1><button onclick="document.body.classList.toggle(\'hide\')">切换量线</button><p>绿色分子，青色分母。三列均换算至 960 × 540，按图像投影手动读点。两版渲染机位相同，原片透视未标定。只对照比例，无法直接换算实车尺寸。</p><p>正面量取上装支承外缘，排除后灯、底盘及后舱。俯视只量黄板后缘至枪口。TDT 座心受遮挡，以可见小偏航座和底盘投影中点近似。后盖跨度包含透视缩短。背盖按反馈进一步加大，投影宽度大于这张原帧。</p>'+cells+'</html>')
console.log(JSON.stringify(results))
console.log(reads.map(r=>r.measurements.map(m=>m.ratio)))
