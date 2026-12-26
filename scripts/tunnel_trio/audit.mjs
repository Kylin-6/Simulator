import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
const out=new URL('../../build/tunnel-trio/',import.meta.url)
const pagepath=n=>new URL(n,out)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
const page=await browser.newPage({viewport:{width:1940,height:980}})
function shot(name,crop,lines){
 const [a,b,w,h]=crop
 return '<svg viewBox="'+crop.join(' ')+'"><image width="960" height="540" href="'+name+'.jpg"/>'+lines.map(([x,y,X,Y,c=0])=>'<path stroke="'+['#afff00','#00e3ff','#ffb85e','#ff83be'][c]+'" d="M'+x+' '+y+'L'+X+' '+Y+' M'+(x-3)+' '+(y-3)+'l6 6m0 -6l-6 6 M'+(X-3)+' '+(Y-3)+'l6 6m0 -6l-6 6"/>').join('')+'</svg>'
}
const rows=[
 ['01　F815  /  27.167 s　背舱、灯条与装甲','背舱外轮廓投影宽约 374 / 护圈 545 ≈ 0.69。灯条两端约 219。','背舱投影宽约 378 / 护圈 477 ≈ 0.79。灯条约 212。四块装甲中心同为 78 mm。',shot('details/tdt-815',[190,180,650,320],[[317,235,691,235],[478,265,697,265,1],[244,368,789,368,2],[631,318,631,442,3],[300,290,300,406,3]]),shot('v3/details/new-tdt-815',[165,150,650,320],[[325,199,703,199],[493,247,705,247,1],[241,365,718,365,2],[626,311,626,434,3],[291,287,291,391,3]])],
 ['01　同侧轮组接地投影　 /　两组邻帧复核','F793　左侧板下沿至轮子连线约 17 px，灯下板约 6 px。','F831　灯下板下沿距轮子连线约 10 px。板面比轮心更靠外，仍需校正透视。',shot('details/ref-793',[160,185,660,320],[[273,410,468,480,2],[468,480,700,419,2],[309,406,309,423,1],[651,426,651,432,3],[320,240,653,240]]),shot('details/ref-831',[185,185,660,320],[[408,484,730,443,2],[620,448,620,457,3],[462,273,702,273,1],[325,242,701,242]])],
 ['02　F991  /  33.033 s　背舱、侧装甲、前装甲与前后外伸','尾端至护圈 121 / 670 ≈ 18%。侧装甲上沿至舱底约 29 / 板高 154 ≈ 0.19。','尾端至护圈 12 / 470 ≈ 3%。侧装甲上沿至舱底约 48 / 板高 115 ≈ 0.42。',shot('details/tdt-991',[62,170,730,360],[[97,300,218,300,2],[218,238,218,284],[290,290,290,319,1],[288,319,269,473,3],[690,320,713,457,3],[97,410,766,410,2],[219,253,359,253],[744,333,766,333,1]]),shot('v3/details/new-tdt-991',[114,137,730,360],[[242,279,254,279,2],[254,215,254,265],[376,266,376,314,1],[380,314,363,429,3],[665,310,679,402,3],[241,375,711,375,2],[255,240,396,240],[711,279,735,279,1]])],
 ['03–04　蓝色穹顶与横滚支座　 /　视线与转轴不能混用','F979　穹顶位于后舱前，独立支架可见。斜视横向像素差无法直接当作纵向偏心。','上版大偏航轴已在中心。横滚支座 X 为 132 mm，穹顶 X 为 56 mm。两者前后错开 76 mm。',shot('details/tdt-979',[60,20,760,476],[[462,250,462,329,1],[586,279,586,338,3],[218,242,413,242]]),shot('v3/details/new-tdt-979',[100,14,760,476],[[450,239,450,294,1],[605,240,605,292,3],[257,215,393,215]])]]
const doc='<!doctype html><meta charset=utf-8><title>TDT 原片核验</title><style>body{background:#100c1e;color:white;font:21px Microsoft YaHei;margin:42px}h1{font-size:34px}h2{font-size:26px;color:#bbff47}main{display:grid;grid-template-columns:1fr 1fr;gap:18px}svg{display:block;width:100%}path{stroke-width:1.8;filter:drop-shadow(0 0 1px #000)}p{color:#dfdcf1;margin-top:10px;font-size:20px}b{color:#00e3ff}</style><h1>东北大学 TDT　 /　原片与用户截图中的版本</h1><p>读点均按 960 × 540 的完整帧记录，图中只裁出重点。绿色为舱体，橙色为轮组与护圈，青色为灯条或间隙，粉色为装甲或支座。像素是投影值，受透视影响。</p><main><b>视频原帧</b><b>用户所见版　 /　第二行右侧为另一帧实拍</b></main>'+rows.map(([t,l,r,a,b])=>'<h2>'+t+'</h2><main><div>'+a+'<p>'+l+'</p></div><div>'+b+'<p>'+r+'</p></div></main>').join('')+'<p>侧、前为当前视图中的相对称呼。背舱会随大偏航轴旋转，不能把某一时刻灯条下方的装甲永久标为底盘后装甲。F991 前装甲正上方没有背舱，不能将延伸线解释成垂直净空。</p>'
writeFileSync(pagepath('tdt-audit.html'),doc)
await page.goto(pagepath('tdt-audit.html').href)
await page.screenshot({path:fileURLToPath(pagepath('tdt-audit.jpg')),fullPage:true,quality:96})
await browser.close()
