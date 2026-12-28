// Local review of the source frames. Video and PDF originals remain outside the game.
import {references,annotated} from './references.mjs'
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const file=n=>new URL('../../build/rm26-track/'+n,import.meta.url)
mkdirSync(file(''),{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
 const page=await browser.newPage({viewport:{width:1600,height:948},offline:true})
 const imgs={}
 for(const r of Object.values(references).flat()){
  const name=new URL('../../build/rm26-study/refs/'+r.file,import.meta.url)
  const src='data:image/'+(r.file.endsWith('.png')?'png':'jpeg')+';base64,'+readFileSync(name).toString('base64')
  imgs[r.file]=r.src=await page.evaluate(async({src,crop})=>{
    const img=new Image();img.src=src;await img.decode()
    const c=document.createElement('canvas'),[x,y,w,h]=crop.map(x=>x*img.width/960)
    c.width=Math.round(w);c.height=Math.round(h)
    c.getContext('2d').drawImage(img,x,y,w,h,0,0,c.width,c.height)
    return c.toDataURL('image/jpeg',.95)
  },{src,crop:r.crop})
 }
 writeFileSync(file('frames.json'),JSON.stringify(imgs))
 const template=(title,shots)=>'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+title+'</title>'+ 
 '<style>*{box-sizing:border-box}body{margin:0;background:#110e1c;color:#f7f6ff;font:18px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;padding:32px 40px}header,figure div{display:flex;align-items:center;justify-content:space-between}header{gap:12px;flex-wrap:wrap;border-bottom:1px solid #443b58;padding-bottom:20px;margin-bottom:24px}h1{margin:0;font-size:28px;font-weight:650}em{font-size:16px;letter-spacing:.12em;color:#c6ff52;margin-right:18px}b{font-weight:600}nav{display:flex;gap:21px;font-weight:600;font-size:17px}main{display:grid;grid-template-columns:1fr 1fr;gap:28px}figure{margin:0;overflow:hidden}figure div{justify-content:center;height:415px;background:#211a30;border-radius:12px;overflow:hidden}svg{display:block;height:100%;width:100%}figcaption{font-size:19px;margin:12px 0 5px;font-weight:600}p{margin:0;color:#ccc5df;font-size:16px}button{background:#332352;color:#fff;border:1px solid #aa8dea;border-radius:8px;padding:8px 14px;cursor:pointer;font-size:16px}.plain g{display:none}.bit div{height:590px} @media(max-width:950px){main{grid-template-columns:1fr}body{padding:15px}nav{flex-wrap:wrap;gap:8px}figure div,.bit div{height:auto}}</style>'+
 '<header><h1><em>ARTINX / RM26</em>'+title+'</h1><nav><span style="color:#5fe7ff">上俯仰与附件</span><span style="color:#ffc35f">支承与折臂</span><span style="color:#b69aff">偏航座及随动舱</span><span style="color:#b9ff45">虚线 · 供弹示意</span><span>白虚线 · 底盘</span></nav><button onclick="document.body.classList.toggle(&quot;plain&quot;)">切换原图</button></header>'+
 '<main>'+shots.map(r=>'<figure class="'+(r.file.startsWith('bit')?'bit':'')+'"><div>'+annotated(r)+'</div><figcaption>'+r.caption+'</figcaption><p>'+r.note+'</p></figure>').join('')+'</main></html>'
 for(const [name,title,shots] of [
 ['bit','北理哨兵 · 中央升降台与枪管槽',[references[2776][0],references[2776][1]]],
 ['heads','华农与嘉庚 · 云台范围',[references[2736][0],references[2775][0],references[2738][0],references[2737][0]]],
 ['ranges','五车云台范围',[2736,2775,2737,2738,2776].flatMap(slot=>references[slot])]
 ]){
  const html=template(title,shots)
  if(name==='ranges'){writeFileSync(file(name+'.html'),html);continue}
  await page.setContent(html);await page.setViewportSize({width:1600,height:700})
  await page.screenshot({path:fileURLToPath(file(name+'.png')),fullPage:true})
 }
}finally{await browser.close()}
