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
  for(const [name,az,el,dist] of [['bitHeadRear',-1.43,.18,.46],['bitHeadSide',-.61,.46,.41],['bitHeadTop',-2.49,.92,.43]]){
    const src=await page.evaluate(([az,el,dist])=>window.review.run(4,0,az,el,dist,true,false,0,false,{x:-.026,y:.318,z:0}),[az,el,dist])
    writeFileSync(out(name+'.png'),Buffer.from(src.split(',')[1],'base64'))
  }
  const headPair=await page.evaluate(()=>{
    const r=window.review
    const closed=r.run(4,0,-1.23,.28,.353,true,false,0,false,{x:-.043,y:.318,z:0})
    const parts=['YawRearHatch','PitchRearHatch','HeadCover','YawGuard'].map(name=>r.car.rig.root.getObjectByName(name))
    // Only hide the sheet metal for this inspection render. Keep both electronics groups.
    const panels=parts.flatMap(part=>part.children.filter(o=>o.isMesh))
    for(const mesh of panels)mesh.visible=false
    r.draw()
    const open=document.getElementById('view').toDataURL()
    for(const mesh of panels)mesh.visible=true
    return [closed,open]
  })
  const closeups=await browser.newPage({viewport:{width:1600,height:660},offline:true})
  await closeups.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:20px 16px;color:#faf9ff;background:#130f20;font:20px "Microsoft YaHei",sans-serif}
    header,main{display:flex;gap:8px;justify-content:space-between;align-items:center}header{padding:0 10px 18px}
    b{font-size:27px}span{color:#baff52}small{font-size:19px;color:#c7bdd7}img{display:block;border-radius:9px}
    </style><header><b><span>ARTINX　/　2776</span>　北理工追梦哨兵　·　云台后舱</b><small>游戏模型　/　内部布局为示意</small></header>
    <main>${headPair.map((src,i)=>'<div><img src="'+src+'"><div style="padding:10px 8px">'+(i?'拆盖查看　·　散热片、风扇、电路板和线束':'装配状态　·　上层随俯仰转动，下层固定在偏航架上')+'</div></div>').join('')}</main>`)
  await closeups.evaluate(()=>Promise.all([...document.images].map(o=>o.decode())))
  await closeups.screenshot({path:fileURLToPath(out('bitHatches.png')),fullPage:true})
  await closeups.close()
  const pictures=[],axles=[]
  for(const p of [0,.565,1]){
    for(const [az,el] of [[0,.09],[Math.PI,.09],[2.35,.19],[Math.PI/2,.09]]){
      pictures.push(await page.evaluate(a=>window.review.run(...a),[4,p,az,el,1.34,true]))
    }
    axles.push(await page.evaluate(()=>{
      const w=window.review.car.wheels
      return +((w[2].matrixWorld.elements[12]-w[0].matrixWorld.elements[12])*1000).toFixed(1)
    }))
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
      r.run(4,p,0,.025,.7,false,false,0,false,{x:.045,y:.151,z:0})
      const root=r.car.rig.root
      root.traverse(o=>{
        if(o.isMesh)o.visible=['WheelbaseLink','FrontLinkPin','LiftScrew','RearLiftScrew','LiftNut','RearLiftNut','BridgeR','ForwardGuideRightGuide','AftGuideRightGuide','FrontRunnerBridgeR','RearRunnerBridgeR'].includes(o.parent.name)
      })
      r.draw()
      return document.getElementById('view').toDataURL()
    },p))
  }
  const board=await browser.newPage({viewport:{width:1680,height:1280},offline:true})
  await board.setContent(`<meta charset="utf-8"><style>body{background:#120f20;color:white;margin:32px;font:20px "Microsoft YaHei"}header,main,footer{display:grid;gap:10px;align-items:center;grid-template-columns:125px repeat(4,1fr);text-align:center}main{margin:10px 0}img{width:100%;border-radius:6px}span{color:#bcff57}b{font-size:22px}h2{font-size:30px;margin:0 0 18px}small{font-size:16px;color:#ccc4de}footer{grid-template-columns:125px repeat(3,1fr)}</style>
  <h2><span>ARTINX　/　2776</span>　北理工追梦　·　轮架与云台联动　<small>游戏模型　/　尺寸单位 mm</small></h2>
  <header><span>轴距</span><b>右侧</b><b>左侧灯条</b><b>左前方</b><b>正面</b></header>
  <main>${pictures.map((src,i)=>(i%4?'':'<b>'+['高位','半程','低位'][i/4]+'<br><span>'+axles[i/4]+'</span></b>')+'<img src="'+src+'">').join('')}</main>
  <footer><b>传动分解<br><small>游戏拟合<br>高 → 中 → 低</small></b>${detail.map(src=>'<img src="'+src+'">').join('')}</footer>
  <p>双丝杆带动云台下降 128 mm，170 mm 连杆推动前架。以两轴中点为基准，前后轮组各向外移动 33.9 mm。</p>`)
  await board.evaluate(()=>Promise.all([...document.images].map(o=>o.decode())))
  await board.screenshot({path:fileURLToPath(out('bitMotion.png')),fullPage:true})
  await page.setViewportSize({width:1200,height:720})
  const views=[]
  for(const [name,p] of [['bitMatch',0],['bitLow',1]]){
    const shots=await page.evaluate(t=>{
      const r=window.review
      const threeQuarter=r.run(4,t,2.35,.135,1.15,true)
      return [threeQuarter,r.profile(true),+(r.car.box.top*1000).toFixed(1)]
    },p)
    views.push(shots)
    writeFileSync(out(name+'.png'),Buffer.from(shots[0].split(',')[1],'base64'))
  }
  const twins=await browser.newPage({viewport:{width:1600,height:1120},offline:true})
  await twins.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:32px 40px 28px;background:#130f20;color:#faf9ff;font:21px "Microsoft YaHei",sans-serif}
    header,main,section,p{display:flex;align-items:center;justify-content:space-between;gap:20px}header{margin-bottom:24px}
    h1{margin:0;font-size:32px}b{font-size:24px}span{color:#baff52}small{font-size:19px;color:#c7bdd7}
    article{width:750px}section{padding:0 4px 12px}img{width:100%;display:block;border-radius:8px;margin-bottom:12px}
    footer{font-size:19px;color:#c7bdd7;margin:8px 0 0}strong{color:#ffc35f}em{color:#5fe7ff;font-style:normal}
  </style><header><h1><span>ARTINX　/　2776</span>　北理工追梦哨兵</h1><small>上图为左前视角　·　下图为同尺度右侧透视　·　单位 mm</small></header>
  <main>${views.map(([angle,drive,height],i)=>`<article><section><b>${i?'低位展开':'高位收拢'}</b><div>车高 <span>${height}</span>　　 轴距 <span>${axles[i*2]}</span></div></section><img src="${angle}"><img src="${drive}"></article>`).join('')}</main>
  <footer><strong>双丝杆与 170 mm 连杆</strong>　　<em>升降台与导轨</em>　　 云台下沉 128 mm，前后轮组各外移 33.9 mm。游戏洞口净高 250 mm，低位余量 5.6 mm。</footer>`)
  await twins.evaluate(()=>Promise.all([...document.images].map(o=>o.decode())))
  await twins.screenshot({path:fileURLToPath(out('bitCompare.png')),fullPage:true})
}finally{await browser.close()}

