// Run after pack.mjs. Render the actual rig, including its exported fold tracks.
import {writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
const out=name=>new URL('../../build/rm26-track/'+name,import.meta.url)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:780,height:540},offline:true})
  await page.goto(out('index.html#review').href)
  await page.waitForFunction(()=>window.review)
  const pictures=[]
  for(const p of [0,.565,1]){
    for(const [az,el] of [[0,.09],[Math.PI/6,.22],[Math.PI/3,.22],[Math.PI/2,.09]]){
      pictures.push(await page.evaluate(a=>window.review.run(...a),[4,p,az,el,1.24,true]))
    }
  }
  for(const [name,p] of [['bitWell',0],['bitWellHalf',.565],['bitWellLow',1]]){
    const src=await page.evaluate(t=>window.review.run(4,t,1.34,.89,1.16,true),p)
    writeFileSync(out(name+'.png'),Buffer.from(src.split(',')[1],'base64'))
  }
  for(const [name,az,el,dist] of [['bitCover',1.57,.54,1.05],['bitAmmo',1.01,.61,1.15],['bitRear',-1.06,.38,1.34],['bitSide',0,.09,1.23],['bitPlatform',-.52,1.02,1.44],['bitLens',Math.PI/2,.08,1.1]]){
    const src=await page.evaluate(([name,...args])=>{
      const r=window.review,src=r.run(...args)
      if(name!=='bitLens')return src
      r.frontal();r.draw()
      return document.getElementById('view').toDataURL()
    },[name,4,0,az,el,dist,true])
    writeFileSync(out(name+'.png'),Buffer.from(src.split(',')[1],'base64'))
  }
  for(const [name,az,el,dist] of [['bitTop',0,1.56,1.43],['bitOpen',-1.12,1.03,1.19]]){
    const src=await page.evaluate(([name,...args])=>{
      const r=window.review,src=r.run(...args)
      if(name==='bitTop')return src
      const grille=r.car.rig.root.getObjectByName('RearGrille')
      grille.visible=false;r.draw()
      const open=document.getElementById('view').toDataURL()
      grille.visible=true
      return open
    },[name,4,0,az,el,dist,true])
    writeFileSync(out(name+'.png'),Buffer.from(src.split(',')[1],'base64'))
  }
  const yawDetail=await page.evaluate(()=>{
    const r=window.review
    r.run(4,0,-.35,1.37,.46,false)
    const root=r.car.rig.root
    root.traverse(o=>{
      if(o.isMesh)o.visible=['LiftPan','MotorDeck','Yaw4310','YawPulley','YawMotorPulley','LiftTable','BridgeR','BridgeL'].includes(o.parent.name)
    })
    r.draw()
    return document.getElementById('view').toDataURL()
  })
  writeFileSync(out('bitYaw.png'),Buffer.from(yawDetail.split(',')[1],'base64'))
  const detail=[]
  for(const p of [0,.565,1]){
    detail.push(await page.evaluate(p=>{
      const r=window.review
      r.run(4,p,0,.025,.66,false)
      const root=r.car.rig.root
      root.traverse(o=>{
        if(o.isMesh)o.visible=['CamFrontR','CamRearR','FollowerFrontR','FollowerRearR','LiftScrew','LiftNut','BridgeR','FrontRunnerBridgeR','RearRunnerBridgeR'].includes(o.parent.name)
      })
      r.draw()
      return document.getElementById('view').toDataURL()
    },p))
  }
  const board=await browser.newPage({viewport:{width:1680,height:1280},offline:true})
  await board.setContent(`<meta charset="utf-8"><style>body{background:#120f20;color:white;margin:32px;font:20px "Microsoft YaHei"}header,main,footer{display:grid;gap:10px;align-items:center;grid-template-columns:125px repeat(4,1fr);text-align:center}main{margin:10px 0}img{width:100%;border-radius:6px}span{color:#bcff57}b{font-size:22px}h2{font-size:30px;margin:0 0 18px}small{font-size:16px;color:#ccc4de}footer{grid-template-columns:125px repeat(3,1fr)}</style>
  <h2><span>ARTINX　/　2776</span>　北理工追梦　·　轮架与云台联动　<small>游戏模型　/　尺寸单位 mm</small></h2>
  <header><span>轴距</span><b>侧面</b><b>转向正面 30°</b><b>转向正面 60°</b><b>正面</b></header>
  <main>${pictures.map((src,i)=>(i%4?'':'<b>'+['高位','半程','低位'][i/4]+'<br><span>'+[342,373.2,390][i/4]+'</span></b>')+'<img src="'+src+'">').join('')}</main>
  <footer><b>传动分解<br><small>游戏拟合<br>高 → 中 → 低</small></b>${detail.map(src=>'<img src="'+src+'">').join('')}</footer>
  <p>丝杆带动水平托架，滚子沿两条曲槽滑动。降台 119 mm，前架向前 32 mm，后架向后 16 mm。升台时两端同步回收。</p>`)
  await board.evaluate(()=>Promise.all([...document.images].map(o=>o.decode())))
  await board.screenshot({path:fileURLToPath(out('bitMotion.png')),fullPage:true})
}finally{await browser.close()}

