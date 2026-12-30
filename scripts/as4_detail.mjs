import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {assistHeight,boostTime,createBay,tan,cos,pi,v,sg} from './as4_bay.mjs'
const $=s=>document.getElementById(s),r=new T.WebGLRenderer({antialias:true,alpha:true}),canvas=r.domElement
$('stage').append(canvas)
r.setPixelRatio(Math.min(2,devicePixelRatio));r.outputColorSpace=T.SRGBColorSpace
const sc=new T.Scene(),cam=new T.PerspectiveCamera(31,1,.1,1600),orbit=new OrbitControls(cam,canvas)
orbit.minDistance=9;orbit.maxDistance=1100
sc.add(new T.HemisphereLight(0xffffff,0xbbb1ff,1.7))
for(const [x,y,z,c,w] of [[100,220,150,0xfff3dd,2.2],[-150,90,-100,0xb5adff,2],[20,-50,150,0xc7dcff,.7]]){
 let l=new T.DirectionalLight(c,w);l.position.set(x,y,z);sc.add(l)}
const {motor,shields,body,trans,drive,flying,fork,pins,plates,plug,rigs,setLift,setClaws}=createBay(sc)
const views=[
 ['单舱总装',[3,130,0],[385,169,345],1130,'双轨滑台与助推托叉','拖动旋转，滚轮缩放。银色双轨夹持滑块，橙色托叉承托四个机脚。机舱横移锁止后，电机只在复位时回拉上紧。起飞时脱开离合，底锁撒放。'],
 ['电机传动',[-3,69,8],[84,92,221],230,'电机 → 齿轮 → 贯通轴','隐藏机体与槽板。回收时 48 齿主动轮带动 12 齿从动轮，经离合器接通贯通轴。撒放时齿轮停转，绳轮随滑架空转。齿形是运动示意，尚未校核齿根及齿隙。'],
 ['滑轨与滑轮组',[9,122,73],[20,12,333],1475,'双轨导向 · 2∶1 滑轮组','青橙色凯夫拉线通过 2∶1 滑轮组下拉上紧。两侧共四根拉簧向下收缩，经浅金色绳路向上牵引横梁，顶端黑金缓冲层在离叉后受压。白点表示绳的运动方向。'],
 ['机底充电',[67.5,105,67.5],[20,-8,22],550,'弹针与脚底触片','局部隐藏槽板和托叉。拖至 550 ms 看回库压合。四角弹针固定在舱体，离位前先停充。机底触片嵌入原有脚块底面，中心下视镜头保持无遮挡。'],
 ['供电插头',[32,62,27],[45,60,92],1600,'电调供电与电机线束','黄色防反插两极插头接电调输入，三条相线从电调通往无刷电机。拖动滑条查看断电检修时的插拔。实际接插件型号待选。'],
 ['滑块特写',[0,0,0],[20,14,80],1475,'槽内双唇滑轨','随推块观察右导轨。银色轨唇包住金色滑块的两侧，黑色滑块座连接内侧横梁。横梁带着两只动滑轮和托叉一起移动。'],
 ['舵机联动',[62,96,25],[115,-48,75],810,'双舵机 · 摇臂与推杆','每侧舵机带一组偏心摇臂和滑动叉，纵向推杆联动两端的伸缩连杆。橙色爪先离开机脚，再向下收回。拖动至 660–970 ms 可检查松爪行程。']
]
let mode=0,playing=false,start=0
const smoother=x=>x*x*(3-2*x)
function render(){r.render(sc,cam)}
function draw(){
 let t=+$('slider').value/1000
 const rec=mode===4?0:smoother(Math.min(1,Math.max(0,(t-.02)/.46)))
 let h=mode===4?106:t<1.5-boostTime?200-94*rec:assistHeight(t-1.5)
 setClaws(mode===4?1:1-smoother(Math.min(1,Math.max(0,(t-.66)/.31))))
 let air=mode===4?106:t<=1.5?h:200+1300*(t-1.5)
 const {dx,phi}=setLift(h,-rec*94,mode===4?0:1-smoother(Math.min(1,Math.max(0,(t-.54)/.08))),mode===4?1:smoother(Math.min(1,Math.max(0,(t-.48)/.06)))-smoother(Math.min(1,Math.max(0,(t-1.44+boostTime)/.06))))
 flying.position.set((air-106)*tan,air,0)
 if(mode===5){
  const newTarget=v(dx+29,h-48-4,73)
  cam.position.add(newTarget.clone().sub(orbit.target));orbit.target.copy(newTarget)
 }
 $('rope').textContent=(phi*6).toFixed(1)+' mm'
 let open=h>107
 if(mode===4){
  let delta=11*t/1.6;plug.position.z=delta
  for(const q of sg){
   const lead=trans.getObjectByName('lead'+q)
   lead.geometry.dispose()
   lead.geometry=new T.TubeGeometry(new T.CatmullRomCurve3([v(32+q*3.6,62,40+delta),v(32+q*3.6,62,46+delta),v(46+q*3,55,52+delta*.7),v(54,49,51+q*3)]),32,1.4,8,false)
  }
 }
 $('state').textContent=mode===4?(t===0?'断电 · 已插合':'断电 · 拔出 '+(11*t/1.6).toFixed(1)+' mm'):t<.48?'夹爪固定 · 电机回拉伸簧':t<.54?'底锁入位':t<.62?'离合脱开':t<.97?'断充 · 松爪':t<1.5-boostTime?'电机静止 · 等待撒放':t<1.5?'四簧收缩 · 撒放':t<1.55?'离叉 · 顶部制动':'制动结束'
 $('travel').textContent=((h-106)/cos).toFixed(1)+' mm'
 $('gap').textContent=Math.max(0,air-107).toFixed(2)+' mm'
 $('turn').textContent=(phi/(2*pi)).toFixed(2)+' 圈'
 $('ms').textContent=mode===4?(11*t/1.6).toFixed(1)+' mm':Math.round(t*1000)+' ms'
 render()
}
function stop(){playing=false;$('run').textContent='慢放'}
function select(j){
 stop();if(mode===4){$('slider').value=0;draw()}mode=j
 let [name,target,direction,ms,title,desc]=views[j]
 orbit.target.set(...target);cam.position.copy(orbit.target).add(v(...direction));orbit.update()
 $('heading').textContent=title;$('desc').textContent=desc
 plates.visible=j===0||j===2||j===5;flying.visible=j===0||j===3;fork.visible=j===0||j===2||j===5||j===6
 motor.visible=j!==6;trans.visible=j!==6;plug.visible=j!==6;shields.visible=j===0
 pins.visible=j===0||j===3;body.visible=j!==3&&j!==6
 rigs[1].fixed.visible=j!==3&&j!==4&&j!==6
 rigs[0].fixed.visible=j===0||j===1
 plates.children[0].visible=j===0
 drive.visible=j!==3&&j!==4&&j!==6;plug.position.z=j===4?11:0
 $('slider').value=ms;$('slider').setAttribute('aria-label',j===4?'断电插拔行程':'助推动作毫秒')
 ;[...$('tabs').children].forEach((e,k)=>e.setAttribute('aria-pressed',k===j))
 draw()
}
views.forEach(([name],j)=>{let b=document.createElement('button');b.textContent=name;b.onclick=()=>select(j);$('tabs').append(b)})
function tick(now){
 if(!playing)return
 let t=Math.min(1600,(now-start)/(mode===2||mode===5?12:5))
 $('slider').value=Math.round(t);draw()
 if(t>=1600)stop();else requestAnimationFrame(tick)
}
$('run').onclick=()=>{if(playing)return stop();playing=true;$('run').textContent='暂停';start=performance.now()-(+$('slider').value>=1600?0:+$('slider').value*(mode===2||mode===5?12:5));requestAnimationFrame(tick)}
$('slider').oninput=()=>{stop();draw()}
$('reset').onclick=()=>select(mode)
function resize(){let {clientWidth:w,clientHeight:h}=$('stage');cam.aspect=w/h;cam.fov=2*Math.atan(Math.tan(31*pi/360)/Math.min(1,cam.aspect))*180/pi;cam.updateProjectionMatrix();r.setSize(w,h,false);render()}
orbit.addEventListener('change',render);new ResizeObserver(resize).observe($('stage'));resize();select(2)
$('loading').remove()
