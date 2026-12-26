import {data,build,clamp} from './models.mjs'
import {Trial,course,contact} from './trial.mjs'
import {stage} from './scene.mjs'
import {buildOrigin} from './origin.mjs'
const $=id=>document.getElementById(id),txt=(id,val)=>{const node=$(id);if(node.textContent!==val)node.textContent=val}
const canvas=$('view'),world=stage(canvas),view=world.view,cache=[],keys={}
const frames=FRAMES
const pair=typeof TWO_INFANTRY!=='undefined'&&TWO_INFANTRY
const roster=pair?[data[2],data[0]]:data
const currentModel=()=>roster.find(v=>location.hash==='#'+v.key)??roster[0]
let matching=false,t,info,paused=false,idx=0,manual=false,dragging=false
const hints={
 lower:'入口制动 · 等待机构收拢',retreat:'前部空间不足 · 按 S 后退再收拢',height:'车身超高 · 按 E 降姿再前进',wall:'碰到侧壁 · 后退并对正入口',edge:'接近护栏 · 向赛道中央调整',roof:'隧道范围内需保持低姿',raise:'正在恢复常态 · 站稳后再试'
}
const notes=[
 '观察 04.17 秒的常态、06.50 秒的撑腿和 35.80 至 37.30 秒的复位。串联腿长度取自项目 305，轮径按侧装甲在画面中的比例估算。',
 '观察 29.50 秒的云台支架和 32.63 至 33.07 秒的横滚。视频说明降姿后低于 250 毫米，横滚轴位置及行程按外观拟合。',
 '对比 06.50 秒和 07.55 秒的轮距，再看 31.60 至 32.03 秒的瞄具侧收。四个轮组分别驱动，250 毫米用于统一试驾。'
]
function sourceList(){return matching?MATCHES[t.i]:frames[info.key]}
function compare(on){
 matching=on;document.body.classList.toggle('matching',on)
 txt('match',on?'浏览原帧':'对照姿态');world.resize()
 idx=on?0:info.ref[+(t.fold>=.5)]
 if(on)frame()
}
function frame(){
 const arr=sourceList(),v=arr[idx]
 if(matching){
  Object.assign(t,{cycling:false,special:0,phase:0,yaw:0,pitch:0,target:v.fold,fold:v.fold,sight:v.sight,sightGoal:v.sight})
  Object.assign(view,{az:v.az,el:v.el,dist:[1.38,1.52,1.65][t.i]})
  t.apply();draw()
 }
 $('frame').src=v.img;txt('source',info.short+'   /   '+(idx+1)+'  ·  '+arr.length)
 txt('label',v.time.toFixed(2)+' s　'+v.label);txt('note',notes[t.i]+' 展示尺寸为模型估算值。')
}
function reset(i,drive=false,auto=false){
 if(matching)compare(false)
 if(drive)$('drawer').hidden=true
 $('match').hidden=drive
 for(const key in keys)delete keys[key]
 t=new Trial(cache[i]??=(pair&&i===0?buildOrigin():build(i)),drive)
 t.entryBrake=pair
 info=t.rig.info;t.auto=auto;paused=false;world.reset(drive);idx=info.ref[0]
 if(!drive)view.dist=[1.45,1.63,1.79][i]
 document.body.classList.toggle('driving',drive)
 ;[...$('models').children].forEach((b,j)=>{
  b.classList.toggle('active',i===roster[j].index)
  b.setAttribute('aria-pressed',String(i===roster[j].index))
 })
 if(pair&&location.hash!=='#'+info.key)history.replaceState(null,'','#'+info.key)
 txt('school',info.school+(pair&&i===0?' ORIGIN':'')+'　 /　'+info.type);txt('name',info.name);txt('detail',info.detail)
 txt('feature',info.feature);txt('axis',info.axis);txt('drive',drive?'返回展台':'进入试驾 →')
 $('sight').hidden=i!==2;$('progress').hidden=!drive
 $('keys').innerHTML=drive?(pair?'<kbd>1 / 2</kbd> 切车　 ':'')+'<kbd>W S</kbd> 前后　 <kbd>A D</kbd> '+(i?'横移　 <kbd>Q R</kbd> 转向':'转向')+'　 <kbd>E</kbd> 降姿 / 复位　 <kbd>Shift</kbd> 加速　 <kbd>空格</kbd> 暂停　 <kbd>Tab</kbd> 重置':
  (pair?'<kbd>1 / 2</kbd>':'<kbd>1 2 3</kbd>')+' 切换　 拖动旋转 · 滚轮缩放　 <kbd>← → ↑ ↓</kbd> 云台　 <kbd>F</kbd> 专项动作　 <kbd>空格</kbd> 演示　 <kbd>W</kbd> 试驾'
 if(!$('drawer').hidden)frame()
 draw()
}
function draw(){
 world.draw(t)
 const h=t.box.top*1000,m=250-h,ok=m>=0,drive=t.drive
 txt('height',h.toFixed(1));txt('margin',ok?'净空余量 '+m.toFixed(1)+' mm':'超出限高 '+(-m).toFixed(1)+' mm');$('margin').classList.toggle('ok',ok)
 txt('percent',Math.round(t.fold*100)+'%');$('slider').value=Math.round(t.fold*1000)
 $('slider').disabled=drive||!!t.special
 for(const id of ['fold','feature','sight'])$(id).disabled=t.auto||t.complete||!!t.special
 $('sight').disabled||=t.fold>0||t.target>0||t.cycling
 txt('fold',t.target>.5?'起身 E':'降姿 E')
 txt('sight',t.sightGoal?'降下瞄具':'升起瞄具')
 txt('play',drive?(t.auto?(paused?'继续通过':'停止自动'):'自动通过'):(t.cycling?'Ⅱ 暂停演示':'▶ 动作演示'))
 let msg=t.blocked?hints[t.blocked]:t.special?info.feature:drive?(t.auto?'自动试驾':t.inside&&ok?'隧道内 · 保持低姿':t.x>course.end?'已出隧 · 按 E 复位并驶过终点':'按 W 前进 · 在入口前按 E 降姿'):t.cycling?'降姿　 /　 低姿行驶　 /　 复位':t.fold===1?'低姿 · 隧道净高 250 mm':t.fold===0?'常态 · 隧道净高 250 mm':info.axis
 if(drive){
  txt('clock',clamp(t.x,0,4).toFixed(2)+' / 4 m　 '+t.clock.toFixed(2)+' s')
  $('fill').style.width=clamp(t.x/4)*100+'%'
 }
 if(paused)msg='已暂停 · 按空格继续'
 if(t.complete)msg='通过隧道　 '+t.clock.toFixed(2)+' 秒　 ·　点击重置再试'
 txt('message',msg)
}
roster.forEach((item,i)=>{
 const b=document.createElement('button');b.innerHTML='<span>0'+(i+1)+'</span>'+item.short
 b.onclick=()=>reset(item.index,t.drive);$('models').append(b)
})
$('drive').onclick=()=>reset(t.i,!t.drive)
$('reset').onclick=()=>reset(t.i,t.drive)
$('feature').onclick=()=>{paused=false;t.action()}
$('fold').onclick=()=>{paused=false;t.toggle()}
$('sight').onclick=()=>{t.cycling=false;t.sightGoal=1-t.sightGoal}
$('play').onclick=()=>{
 if(t.drive){
  if(t.auto){if(paused)paused=false;else t.auto=false}
  else reset(t.i,true,true)
 }else{
  if(t.special)return
  if(!t.cycling&&t.phase===0)t.phase=.8+t.fold*info.duration
  t.cycling=!t.cycling
 }
}
$('slider').oninput=ev=>{
 t.cycling=false;t.phase=0;t.special=0;t.fold=t.target=+ev.target.value/1000;t.apply();draw()
}
$('refs').onclick=()=>{
 if(!$('drawer').hidden)return $('close').click()
 $('drawer').hidden=false;idx=info.ref[+(t.fold>=.5)];frame()
}
$('match').onclick=()=>{compare(!matching);if(!matching)frame()}
$('close').onclick=()=>{if(matching)compare(false);$('drawer').hidden=true}
for(const k of ['prev','next'])$(k).onclick=()=>{const n=sourceList().length;idx=(idx+(k==='next'?1:n-1))%n;frame()}
$('snap').onclick=()=>{
 const a=document.createElement('a');a.download=info.key+'-'+Math.round(t.fold*100)+'-'+Date.now()+'.png';a.href=canvas.toDataURL();a.click()
}
function press(key){
 if(key==='KeyW'&&!t.drive)reset(t.i,true)
 keys[key]=true
 if(/^Digit[123]$/.test(key)&&roster[+key.at(-1)-1])reset(roster[+key.at(-1)-1].index,t.drive)
 if(key==='Escape')$('close').click()
 if(key==='KeyE'&&!$('fold').disabled)$('fold').click()
 if(key==='KeyF'&&!$('feature').disabled)$('feature').click()
 if(key==='KeyZ'&&!t.i&&!$('feature').disabled)$('feature').click()
 if(key==='Space'){if(!t.drive)$('play').click();else paused=!paused}
 if(key==='Tab')reset(t.i,t.drive)
 if(key==='KeyH')document.body.classList.toggle('clean')
 if(/^Key[WASDQR]$/.test(key))t.auto=false
}
addEventListener('keydown',ev=>{
 if(ev.altKey||ev.ctrlKey||ev.metaKey)return
 if(ev.code==='Space'||ev.code.startsWith('Arrow'))ev.preventDefault()
 if(ev.code==='Tab'&&t.drive)ev.preventDefault()
 if(ev.code==='Tab'&&!t.drive)return
 if(!ev.repeat)press(ev.code)
})
addEventListener('keyup',ev=>delete keys[ev.code])
addEventListener('blur',()=>{for(const key in keys)delete keys[key];dragging=false})
for(const b of $('pad').children){
 b.onpointerdown=ev=>{b.setPointerCapture(ev.pointerId);press(b.dataset.key)}
 b.onlostpointercapture=()=>delete keys[b.dataset.key]
}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);dragging=true}
canvas.onlostpointercapture=()=>dragging=false
canvas.onpointermove=e=>{
 if(!dragging)return
 view.az-=e.movementX*.008;view.el=clamp(view.el+e.movementY*.006,.035,1.54)
}
canvas.onwheel=e=>{e.preventDefault();view.dist=clamp(view.dist*Math.exp(e.deltaY*.0008),.63,4)}
canvas.ondblclick=()=>world.reset(t.drive)
addEventListener('resize',()=>{world.resize();draw()})
let last=performance.now()
function loop(now){
 let dt=clamp((now-last)*.001,0,.1);last=now
 if(!manual){
  if(!paused)while(dt>0){const step=Math.min(dt,.02);t.tick(step,keys);dt-=step}
  draw()
 }
 requestAnimationFrame(loop)
}
reset(currentModel().index,pair)
if(pair)addEventListener('hashchange',()=>reset(currentModel().index,true))
window.trio={
 get state(){return {i:t.i,drive:t.drive,x:t.x,z:t.z,heading:t.heading,fold:t.fold,h:t.box.top,width:t.box.right-t.box.left,inside:t.inside,blocked:t.blocked,clock:t.clock,complete:t.complete,pose:t.special,collision:t.drive&&contact(t.x,t.z,t.box),triangles:world.ren.info.render.triangles}},
 capture(i,pose={},config={},drive=false){
  if(!roster.some(item=>item.index===i))return
  manual=true
  if(t.i!==i||t.drive!==drive)reset(i,drive)
  Object.assign(t,{x:0,z:0,heading:0,fold:0,target:0,special:0,yaw:0,pitch:0,spin:[0,0,0,0],sight:1,suspension:undefined},pose);t.apply()
  Object.assign(view,config);draw()
  return canvas.toDataURL('image/jpeg',.94).split(',')[1]
 },
 step(n){manual=true;for(let j=0;j<n;j++)t.tick(1/60,keys);draw();return this.state},
 resume(){manual=false}
}
requestAnimationFrame(loop)
