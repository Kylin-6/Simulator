import {OrthographicCamera} from 'three'
import {installUW01} from '../../frontend/src/uw01.ts'
import {wireUW01} from '../../frontend/src/uw01Cable.ts'
import {splitHeadRollers,install3508} from '../../frontend/src/balancePitch.ts'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {highlight,labels,frontFocus,referenceSheet,showDrives,driveFocus} from './inspection.mjs'
import {stage} from '../tunnel_trio/scene.mjs'
import {Drive,course,clamp} from './trial.mjs'
import {prepareLightBar} from '../../frontend/src/refereeLightBar.ts'
import {finishCadRobot} from '../../frontend/src/robotFinish.ts'
import {cloneForTeam,chassisLighting} from '../../frontend/src/teamMaterials.ts'
import {applyArmorNumber} from '../../frontend/src/robotRig.ts'

const $=id=>document.getElementById(id)
function text(id,value){const o=$(id);if(o.textContent!==value)o.textContent=value}
function showError(e){$('loading').hidden=false;text('loading','试车场加载失败，请在启用了 WebGL 2 的 Edge 中打开。 '+e.message);console.error(e)}
const hints={height:'车身超高，按 E 收车后再前进',lower:'车身正在收低',retreat:'洞口挡住了机构，倒车后再收车',wall:'已碰到侧墙，横移回到白线内',edge:'已到场地边缘',roof:'车尾还在洞内，驶出后再展开'}
async function init(){
  const canvas=$('view'),world=stage(canvas),keys={},loader=new GLTFLoader()
  const fleet=JSON.parse($('fleet').textContent)
  $('fleet').remove()
  const frames=JSON.parse($('framesData').textContent)
  $('framesData').remove()
  $('frames').hidden=!Object.keys(frames).length
  let marked=false,front=false,cut=false
  let selected=0,team='blue',car,view=0,drive=true,dirty=true,drag,sliding=false
  const presets=[[-.72,.395,2.07],[.01,.065,1.62],[-Math.PI/2,.42,2.02],[0,1.53,2.57]]
  const scenes=new Map()
  function clear(){for(const key of Object.keys(keys))delete keys[key]}
  function camera(n=0){
    view=n;front=false;cut=false;world.view.focus=null
    const [az,el,dist]=drive?presets[n]:[[.83,.38,1.69],[0,.075,1.54],[-2.26,.38,1.56],[0,1.53,1.73]][n]
    Object.assign(world.view,{az,el,dist})
    text('camera',['跟随','侧视','后视','俯视'][n]+'  V')
    if(!drive&&!n)text('camera','前视  V')
    dirty=true
  }
  function select(i,keep=false){
    clear()
    const model=fleet[i],key=i+team
    if(!scenes.has(key)){
      const root=cloneForTeam(model.template,team)
      applyArmorNumber(root,model.number)
      chassisLighting(root).power(true,100,100)
      root.traverse(o=>{if(o.isMesh&&o.geometry.boundingSphere?.radius>.054)o.castShadow=true})
      scenes.set(key,root)
    }
    selected=i
    const next=new Drive(scenes.get(key),model,drive)
    next.i=team==='red'?2:1
    if(keep&&car){
      for(const k of ['fold','target','x','z','heading','yaw','pitch','elapsed','started','done','paused','auto','speed','omega','slide'])next[k]=car[k]
      next.wheels.forEach((w,j)=>w.rotation.z=car.wheels[j].rotation.z)
      next.apply()
    }else camera()
    car=next
    const bit=model.slot===2776
    $('motion').hidden=!bit&&!car.rig.root.getObjectByName('TaurusPitchMotor')
    const legend=$('driveLegend').children
    legend[0].textContent=bit?'双丝杆与 170 mm 连杆':'大 Pitch · 收折'
    legend[1].textContent=bit?'升降台与导轨':'小 Pitch · 俯仰'
    highlight(car.rig.root,marked)
    for(const [j,b] of [...$('list').children].entries())b.setAttribute('aria-pressed',String(j===i))
    text('team',team==='red'?'红方':'蓝方')
    text('mode','RM26　/　'+(drive?'过洞试车场':'模型查看')+'　/　'+model.slot)
    text('name',model.name);text('description',model.focus)
    text('inspect',drive?'查看模型':'返回试车场')
    $('meter').hidden=!drive
    dirty=true
  }
  function switchMode(to){
    const fold=car.fold
    drive=to;marked=false;front=false;select(selected)
    car.setFold(fold)
  }
  function structural(){
    if(drive)switchMode(false)
    if(cut)camera()
    marked=!marked
    highlight(car.rig.root,marked)
    if(marked&&!front)Object.assign(world.view,{az:2.55,el:.56,dist:1.76})
    dirty=true
  }
  function frontal(){
    if(drive)switchMode(false)
    if(cut)camera()
    if(front){camera();return}
    front=true;world.view.dist=.69;dirty=true
  }
  function motion(){
    if($('motion').hidden)return
    if(drive)switchMode(false)
    if(cut){camera();return}
    if(marked){marked=false;highlight(car.rig.root,false)}
    front=false;cut=true
    Object.assign(world.view,car.model.slot===2776?{az:.17,el:.09,dist:.84}:{az:-.23,el:.14,dist:.69})
    dirty=true
  }
  function openFrames(){
    clear()
    text('referenceTitle',car.model.short+' · 云台范围')
    $('referenceGrid').innerHTML=referenceSheet(car.model.slot,frames)
    $('referenceGrid').classList.remove('plain')
    text('raw','查看原图')
    $('referenceDialog').showModal()
    $('referenceDialog').scrollTop=0
  }
  $('raw').onclick=()=>text('raw',$('referenceGrid').classList.toggle('plain')?'恢复标注':'查看原图')
  $('close').onclick=()=>$('referenceDialog').close()
  $('referenceDialog').onclose=()=>{stamp=performance.now();dirty=true}
  function start(){
    if(drive&&car.auto){car.auto=false;car.paused=false;return}
    if(!drive)switchMode(true)
    clear();car.reset();car.auto=true;camera()
  }
  function pause(){car.paused=!car.paused;clear()}
  function reset(){clear();car.reset();camera()}
  function hud(){
    const t=car,mm=t.box.top*1000,high=mm>250,gap=Math.abs(250-mm)
    const fmt=n=>String(+n.toFixed(2))
    text('length','车长 '+fmt(t.length*1000)+' mm')
    $('mark').setAttribute('aria-pressed',String(marked));$('front').setAttribute('aria-pressed',String(front))
    $('legend').hidden=!marked
    $('motion').setAttribute('aria-pressed',String(cut))
    $('driveLegend').hidden=!cut
    $('pad').hidden=!drive
    text('height',fmt(mm));text('margin',(high?'超高 ':'余量 ')+fmt(gap)+' mm')
    $('margin').className=high?'':'clear'
    if(!sliding)$('progress').value=Math.round(t.fold*1000)
    text('percent',Math.round(t.fold*100)+'%')
    text('fold',t.model.slot===2776?(t.target>.5?'升起 E':'下沉 E'):(t.target>.5?'展开 E':'收车 E'))
    text('pause',t.paused?'继续':'暂停')
    text('demo',t.auto?'接管驾驶':'自动过洞')
    text('speed',Math.hypot(t.speed,t.slide).toFixed(2)+' m/s');text('clock',t.elapsed.toFixed(2)+' s')
    $('car').style.left=clamp(t.x/course.finish*100,0,100)+'%'
    text('message',t.paused?'已暂停 · 按空格继续':t.block?hints[t.block]:front?'正视云台 · 按 J 返回 · 拖动滑块查看收车过程':!drive?'拖动旋转 · 滚轮缩放 · 拖动滑块检查收车姿态':t.done?'已通过 · 按 Tab 重新试车':t.auto?'自动过洞中 · 按方向控制键接管':t.inside?'保持低姿，继续前进':t.x>course.end?t.fold>.001?'已出洞，按 E 展开':'驶过终点线':high?'按 W 前进，在洞口前按 E 收车':'高度合格，按 W 通过隧道')
    if(cut&&!t.paused)text('message',t.model.slot===2776?'拖动滑块看轮架与云台联动 · K 返回':'拖动滑块看收折 · 展开后用 ↑ ↓ 调俯仰 · K 返回')
    $('message').className=t.block?'warn':t.done?'success':''
  }
  $('tunnel').style.left=course.start/course.finish*100+'%'
  $('tunnel').style.width=(course.end-course.start)/course.finish*100+'%'
  for(const [i,m] of fleet.entries()){
    const bytes=Uint8Array.from(atob(m.data),c=>c.charCodeAt(0))
    delete m.data
    const {scene}=await loader.parseAsync(bytes.buffer,'')
    m.template=prepareLightBar(scene,m.asset,rig=>{
      if(m.slot===2736||m.slot===2775){splitHeadRollers(rig);install3508(rig)}
      if(m.slot===2776)install3508(rig)
      rig.userData.whiteArmorDigits=true
      return finishCadRobot(rig)
    })
    if(m.slot===2736||m.slot===2775)wireUW01(installUW01(m.template,m.asset),m.asset)
    const b=document.createElement('button'),k=document.createElement('kbd')
    k.textContent=i+1;b.append(k,m.short);b.title=m.name;b.onclick=()=>select(i)
    $('list').append(b)
  }
  function snapshot(){
    const link=document.createElement('a')
    link.download=car.model.name+'-'+Math.round(car.fold*100)+'.png'
    const sheet=document.createElement('canvas')
    sheet.width=canvas.width;sheet.height=canvas.height
    const ctx=sheet.getContext('2d');ctx.drawImage(canvas,0,0)
    if(!$('annotations').hidden)ctx.drawImage($('annotations'),0,0,sheet.width,sheet.height)
    link.href=sheet.toDataURL('image/png');link.click()
  }
  const actions={mark:structural,front:frontal,motion,frames:openFrames,fold:()=>car.toggle(),pause,reset,demo:start,team:()=>{team=team==='blue'?'red':'blue';select(selected,true)},
    camera:()=>camera((view+1)%4),inspect:()=>switchMode(!drive),photo:snapshot}
  for(const [id,fn] of Object.entries(actions))$(id).onclick=()=>{fn();dirty=true}
  $('progress').oninput=()=>{car.setFold(Number($('progress').value)/1000);dirty=true}
  $('progress').onpointerdown=()=>{sliding=true}
  addEventListener('pointerup',()=>{sliding=false})
  const events={KeyG:structural,KeyJ:frontal,KeyK:motion,KeyE:actions.fold,KeyV:actions.camera,KeyH:()=>{$('hud').hidden=!$('hud').hidden},Space:pause,Tab:reset,KeyF:actions.inspect,KeyP:start}
  const move=new Set(['KeyA','KeyW','KeyS','KeyD','KeyQ','KeyR','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'])
  function press(k){
    if(!drive&&['KeyW','KeyS','KeyA','KeyD'].includes(k))switchMode(true)
    car.auto=false;keys[k]=true;dirty=true
  }
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||$('referenceDialog').open)return
    const k=e.code
    if(move.has(k)){e.preventDefault();press(k);return}
    if(!events[k]&&!/^Digit[1-5]$/.test(k))return
    e.preventDefault();if(e.repeat)return
    if(events[k])events[k]();else select(Number(k.slice(-1))-1)
    dirty=true
  })
  addEventListener('keyup',e=>{delete keys[e.code]})
  addEventListener('blur',()=>{clear();drag=null;sliding=false})
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);press(b.dataset.key);b.classList.add('active')}
    b.onlostpointercapture=()=>{delete keys[b.dataset.key];b.classList.remove('active')}
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]}
  canvas.onlostpointercapture=()=>{drag=null}
  canvas.onpointermove=e=>{
    if(!drag)return
    front=false
    world.view.az-=(e.clientX-drag[0])*.007
    world.view.el=clamp(world.view.el+(e.clientY-drag[1])*.007,.025,1.56)
    drag=[e.clientX,e.clientY];dirty=true
  }
  canvas.ondblclick=()=>camera()
  canvas.onwheel=e=>{e.preventDefault();world.view.dist=clamp(world.view.dist*Math.exp(e.deltaY*.001),.43,5);dirty=true}
  addEventListener('resize',()=>{world.resize();dirty=true})
  function draw(){
    if(front)frontFocus(car,world.view)
    if(cut)driveFocus(car,world.view)
    world.draw(car)
    if(cut)showDrives(car.rig.root,world)
    labels($('annotations'),world.cam,car,front,marked)
    hud();dirty=false
  }
  const initial=fleet.findIndex(m=>'#'+m.slot===location.hash)
  if(initial>=0)drive=false
  select(Math.max(0,initial));draw()
  $('loading').hidden=true
  let stamp=performance.now(),carry=0
  function animate(now){
    if($('referenceDialog').open){stamp=now;requestAnimationFrame(animate);return}
    carry+=clamp((now-stamp)/1000,0,.12);stamp=now
    let step=false
    while(carry>=1/120){
      if(!car.paused&&(car.auto||car.speed||car.slide||car.omega||car.fold!==car.target||car.flash>0||Object.keys(keys).length||car.started&&!car.done)){
        car.step(1/120,keys);step=true
      }
      carry-=1/120
    }
    if(step||dirty)draw()
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
  if(location.hash==='#review')window.review={
    run:(i,p,az,el,dist,red=false,detail=false,pitch=0,cutaway=false,focus=null)=>{
      drive=false;marked=false;front=false;team=red?'red':'blue';select(i)
      car.pitch=pitch;car.setFold(p)
      world.view.focus=focus
      if(detail)driveFocus(car,world.view)
      Object.assign(world.view,{az,el,dist})
      draw()
      if(cutaway)showDrives(car.rig.root,world)
      return canvas.toDataURL('image/png')
    },
    profile:(cutaway=false)=>{
      const width=.78,height=width/world.cam.aspect
      const cam=new OrthographicCamera(-width/2,width/2,height/2,-height/2,.01,10)
      cam.position.set(0,.183,1)
      cam.lookAt(0,.183,0)
      let scene=car.rig.root
      while(scene.parent)scene=scene.parent
      world.ren.render(scene,cam)
      if(cutaway)showDrives(car.rig.root,{ren:world.ren,cam})
      return canvas.toDataURL()
    },
    get car(){return car},draw,structural,frontal
  }
}
init().catch(showError)
