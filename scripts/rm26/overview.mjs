// Summarise the same offline frames and dimensions that the trial uses.
import {writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const out=name=>new URL('../../build/rm26-track/'+name,import.meta.url)

function taurusSheet(fleet,designs){
  const compare=fleet.filter(car=>car.slot===2736||car.slot===2775)
  const observations=[
    ['pipe','供弹管侧','侧板在杆身处加宽，板厚保持 7 mm。供弹管沿一侧连接上下关节。'],
    ['loom','线束侧','XT30 和 CAN 线共用黑色护线管，线夹随连杆转动。'],
    ['drive','双 Pitch 透视 · 展开','下方橙色为大 Pitch，展开时摇臂与连杆共线。上方青色为小 Pitch，图中云台上仰 30°。'],
    ['fold-drive','双 Pitch 透视 · 后折','大 Pitch 带动主臂向后折叠，小 Pitch 回正。半透明部分是两侧主臂。'],
    ['pitch','小 Pitch · 上仰','对照透视图查看俯仰时的外形和插头位置。'],
    ['half','大 Pitch · 后折','查看支架、供弹管与大 Yaw 两侧舱盖之间的位置。']
  ]
  const frames=observations.map(([key,name,note])=>'<section><div><h2>'+name+'</h2><p>'+note+'</p></div>'+
    compare.map(({slot,short})=>'<figure><a href="'+slot+'-'+key+'.png"><img alt="'+short+' '+name+'" src="'+slot+'-'+key+'.png"></a><figcaption>'+short+'</figcaption></figure>').join('')+'</section>').join('')
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>华农步哨 · 双 Pitch</title><style>'+
    '*{box-sizing:border-box}body{margin:0;background:#130f20;color:#f6f4fa;font:16px/1.58 "Segoe UI","Microsoft YaHei",sans-serif}main{max-width:1600px;margin:auto;padding:28px}header,nav{display:flex;align-items:center;gap:20px;flex-wrap:wrap}header{justify-content:space-between}h1{font-size:27px;margin:0}h2{font-size:20px;line-height:1.38;margin:0}p{margin:7px 0;color:#c7bdd7}a{color:inherit;text-underline-offset:5px}a:hover{color:#c3fd56}'+
    'section{display:grid;grid-template-columns:216px 1fr 1fr;align-items:center;gap:18px;border-top:1px solid #403553;padding:16px 0}figure{margin:0;position:relative}img{width:100%;display:block;border-radius:7px}figcaption{position:absolute;left:12px;top:10px;font-size:14px;border-radius:5px;background:#130f20da;padding:2px 9px}strong{color:#ffc35f}b{color:#5fe7ff}small{color:#c7bdd7}'+
    '@media(max-width:960px){section{grid-template-columns:1fr 1fr;gap:10px}section div{grid-column:1/-1}main{padding:16px}nav{gap:14px}figcaption{left:4px;top:4px;font-size:12px}}@media(max-width:600px){section{grid-template-columns:1fr}h1{font-size:23px}nav{font-size:14px}}</style>'+
    '<main><header><h1>华农步哨　/　双 Pitch</h1><nav><a href="overview.html">五车对照</a>'+compare.map(({slot,short})=>'<a href="'+slot+'.html">'+short+' ↗</a>').join('')+'</nav></header>'+
    '<p><strong>大 Pitch 负责收折</strong>　<b>小 Pitch 调节俯仰</b>　透视图将被遮挡的传动件叠在原位。点击图片查看大图。</p>'+
    frames+'<small>画面取自试车场模型。'+compare.map(({slot,short})=>short+'收拢高 '+Number((designs[slot].folded_height_m*1000).toFixed(2))+' mm').join('，')+'。杆长与安装位置按资料拟合。</small></main></html>'
}

export async function overview(browser,fleet,designs){
  const page=await browser.newPage({viewport:{width:1512,height:820},offline:true})
  const mm=n=>Number((n*1000).toFixed(2))
  const rows=[
    [2736,'rear','top','后置灯条 · 单大 Yaw'],
    [2775,'left','top','左置灯条 · 前置小 Yaw'],
    [2737,'low','side','转台与侧装甲上沿'],
    [2738,'low','side','双侧碳板 · 中置悬挂'],
    [2776,'low','mid','轴距展开 · 云台下沉']
  ]
  const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RM26 · 五车试车记录</title><style>'+
    '*{box-sizing:border-box}body{margin:0;background:#130f20;color:#f6f4fa;font:16px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}'+
    'main{max-width:1680px;margin:auto;padding:32px 36px 22px}header,nav,.title{display:flex;align-items:center;gap:18px}header{justify-content:space-between;margin-bottom:20px}strong{font-size:29px;font-weight:650}em{font-style:normal;font-weight:650;color:#c3fd56;letter-spacing:.09em}a{color:inherit;text-decoration:none}nav a{border-bottom:1px solid #9b81ce;padding:5px 0}nav a:hover,.link:hover{color:#c3fd56}'+
    '.row{display:grid;grid-template-columns:225px repeat(3,1fr);align-items:center;gap:16px;border-top:1px solid #403553;padding:14px 0}h2{margin:5px 0 12px;font-size:23px;font-weight:600}span,small{color:#c7bdd7}small{font-size:15px}b{font-weight:600;color:white}figure{margin:0;position:relative}img{width:100%;height:auto;display:block;border-radius:7px}figcaption{position:absolute;top:10px;left:13px;color:#ebe4f4;font-size:15px}'+
    '.cols{color:#d1c4e9;font-size:16px;padding:10px 0}.delta{color:#c3fd56}footer{border-top:1px solid #5e4d78;padding:18px 0 2px;color:#c7bdd7}p{margin:3px 0}::selection{background:#5e427d}'+
    '@media(max-width:960px){main{padding:18px}header,.title{flex-wrap:wrap;gap:9px}.row{grid-template-columns:1fr 1fr}.cols{display:none}h2{font-size:18px}figcaption{font-size:12px;top:3px;left:7px}small,p{font-size:13px}}@media(max-width:540px){.row{grid-template-columns:1fr}strong{font-size:22px}.row img{max-height:none}}</style>'+
    '<main><header><div class="title"><em>ARTINX / RM26</em><strong>过洞试车记录</strong><span>洞口净高 250 mm</span></div><nav><a href="taurus.html">华农双 Pitch</a><a href="ranges.html">原图标注</a><a href="index.html">进入试车场 ↗</a></nav></header>'+
    '<div class="row cols"><span>车型与高度</span><span>展开</span><span>完全收拢</span><span>结构复核</span></div>'+
    rows.map(([id,low,detail,note])=>{
      const car=fleet.find(m=>m.slot===id),d=designs[id]
      const frame=(key,caption='')=>'<figure><a href="'+id+'-'+key+'.png"><img src="'+id+'-'+key+'.png" alt="'+car.short+caption+'"></a><figcaption>'+caption+'</figcaption></figure>'
      return '<section class="row"><div><small>'+id+'　/　'+(d.role==='sentry'?'哨兵':'步兵')+'</small><h2><a class="link" href="'+id+'.html">'+car.short+' ↗</a></h2>'+
        '<p><span>展开　</span>'+mm(d.stowed_m[2])+' mm</p><p><span>收拢　</span><b>'+mm(d.folded_height_m)+' mm</b></p>'+
        '<p><span>余量　</span><span class="delta">'+mm(.25-d.folded_height_m)+' mm</span></p></div>'+
        frame('open','展开')+frame(low,'收拢')+frame(detail,note)+'</section>'
    }).join('')+'<footer>高度取自游戏模型。余量按平地、车身水平、完全收拢计算。点击车型进入对应试车位，点击图片查看大图。</footer></main></html>'
  try{
    writeFileSync(out('overview.html'),html)
    writeFileSync(out('taurus.html'),taurusSheet(fleet,designs))
    await page.goto(out('overview.html').href)
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())))
    await page.screenshot({path:fileURLToPath(out('overview.png')),fullPage:true})
    await page.locator('a[href="taurus.html"]').click()
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())))
    await page.screenshot({path:fileURLToPath(out('taurus.png')),fullPage:true})
    for(const width of [390,820]){
      await page.setViewportSize({width,height:840})
      for(const name of ['taurus.html','overview.html']){
        await page.goto(out(name).href)
        if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(name+' exceeds '+width)
      }
    }
  }finally{await page.close()}
}
