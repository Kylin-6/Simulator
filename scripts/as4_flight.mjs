import {buildBase,buildCommand,strokeFor} from './as4_spread.mjs'
import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {assistHeight,boostTime,createBay,tan,cos,pi,v,sg,gray,light,dark,ink,gold,purple,white,group,box,cyl,bolt,mesh,mats} from './as4_bay.mjs'
const $=x=>document.getElementById(x),r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true}),canvas=r.domElement
$('stage').append(canvas)
r.setPixelRatio(Math.min(1.6,devicePixelRatio));r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap
const sc=new T.Scene(),cam=new T.PerspectiveCamera(29,1,5,9500),orbit=new OrbitControls(cam,canvas)
orbit.minDistance=260;orbit.maxDistance=6400
const clamp=x=>Math.max(0,Math.min(x,1)),smooth=x=>clamp(x)**2*(3-2*clamp(x))
sc.add(new T.HemisphereLight(0xedf2ff,0xb1a7df,1.6))
for(const [x,y,z,c,w] of [[280,920,560,0xfff4e1,2.15],[-400,340,-550,0x99afff,2.2],[-460,100,190,0xdbceff,.75]]){
 const l=new T.DirectionalLight(c,w);l.position.set(x,y,z);sc.add(l)
 if(x===280){
  l.castShadow=true;l.shadow.mapSize.set(1536,1536);l.shadow.bias=-.00024;l.shadow.normalBias=.5
  Object.assign(l.shadow.camera,{left:-580,right:580,bottom:-580,top:580,near:20,far:2400});l.shadow.camera.updateProjectionMatrix()
 }
}
const command=buildCommand(sc)
const spread=buildBase(sc),base=spread.base,bays=[]
function type(text,w,h,color='#ede6ff',bg='#232137'){
 let c=document.createElement('canvas');c.width=512;c.height=128
 let g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,128);g.fillStyle=color;g.font='italic 900 92px Arial';g.textAlign='center';g.fillText(text,256,98)
 let map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
}
let badge=type('FALCON  04',80,16);badge.position.set(0,19,149.55);spread.cover.add(badge)
for(const row of sg)for(const side of sg){
 const index=bays.length+1,carrier=group(sc,side*75,0,row*75)
 carrier.scale.x=side
 const bay=createBay(carrier),{flying,plates}=bay
 // Mirror the mechanism, retain the original camera and rotor orientation on both sides.
 flying.scale.x=side
 const rotors=Array.from({length:4},(_,k)=>flying.getObjectByName('Rotor_'+k))
 flying.traverse(m=>{if(m.isMesh&&m.material.name==='TeamPrimaryShell')m.material.color.set(0xa52f43)})
 const lamp=new T.MeshBasicMaterial({color:0xffad27})
 for(const k of sg){
  box(carrier,dark,0,48,k*74.28,127,4,.35)
  const strip=new T.Mesh(new T.BoxGeometry(102,2.5,.25),lamp)
  strip.position.set(0,48,k*74.6);carrier.add(strip)
 }
 for(const k of sg){
  let id=type('0'+index,26,10)
  id.position.set(-53,177,k*74.2);id.scale.x=side
  if(k===-1)id.rotation.y=pi
  carrier.add(id)
 }
 // Frame cheeks close the rail support webs while leaving the forward exit clear.
 for(let x of [-68,68])for(let q of sg){
  box(carrier,gray,x,112,q*73,4,134,2.45)
  for(let y of [56,168])bolt(carrier,x,y,q*73.65,.65)
 }
 bays.push({...bay,index,side,row,carrier,lamp,rotors})
}
sc.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=o.material.isMeshStandardMaterial&&!o.material.transparent}})
const stageFloor=new T.Mesh(new T.PlaneGeometry(5500,5500),new T.ShadowMaterial({opacity:.26}));stageFloor.rotation.x=-pi/2;stageFloor.position.y=-2;stageFloor.receiveShadow=true;sc.add(stageFloor)
const deck=new T.GridHelper(1600,40,0x665f8c,0x625b80);deck.position.y=-2;deck.material.transparent=true;deck.material.opacity=.18;sc.add(deck)
function sim(v,half=.0282){
let h=1/120,z=1.770472+.2+half,z0=z,t=.145*9.81,a=0,r=[{v,z,mm:0}],cl=(x,l,u)=>Math.max(l,Math.min(x,u))
for(let i=1;i<=360;i++){
let d=-v*.5*1.225*1.1*.6*.141**2*Math.abs(v)
a+=cl(cl(7*(cl((2.25-z)*2.8,-2,2)-v),-5,5)-a,-36*h,36*h)
t+=(cl((9.81+a)*.145-d,.15*9.81*.145,3.3)-t)*(1-Math.exp(-h/.045))
v+=h*((t+d)/.145-9.81);z+=h*v
r.push({v,z,mm:(z-z0)*1000})}
return r}
const ascent=sim(1.3)
function rise(t){
 const k=Math.min(359,t*120),i=Math.floor(k)
 return ascent[i].mm+(ascent[i+1].mm-ascent[i].mm)*(k-i)
}
function motion(t){
 const deployment=smooth(t/1.8)*(1-smooth((t-17.8)/1.8)),lock=smooth((t-1.8)/.2)*(1-smooth((t-17.55)/.25)),u=Math.max(0,t-3)
 spread.pose(deployment,lock)
 const mast=command.pose(t)
 const initial=t<3-boostTime?106:t<3.05?assistHeight(t-3):232.5-32.5*smooth((u-.25)/.9)
 const coast=1300*tan*(Math.min(u,1)-Math.min(u,1)**2/2)
 const separate=smooth((u-.33)/1.4)
 let extent=149,count=0
 for(const b of bays){
  const elapsed=t-5.5-3*(b.index-1)
  const approach=smooth(elapsed/.88),down=smooth((elapsed-.88)/.94)
  const dock=smooth((elapsed-2.24)/.7)
  const guide=smooth(elapsed/.58)*(1-smooth((elapsed-1.85)/.36))
  const h=initial-94*dock
  const air=t<=3?h:h+(200+rise(u)-h)*(1-down)
  const dx=t<=3?(h-106)*tan:((h-106)*tan)*approach+(94*tan+coast+46*separate)*(1-approach)
  const shift=deployment*strokeFor(b.row)
  b.carrier.position.x=b.side*(75+shift)
  const claws=1-smooth((t-1.64)/.35)+.5*smooth(elapsed/.4)+.5*smooth((elapsed-1.83)/.34)
  const reset=smooth((u-.25)/.9)
  const coupled=smooth((u-.08)/.15)-smooth((u-1.21)/.12)+smooth((elapsed-2.09)/.08)-smooth((elapsed-2.97)/.02)
  const low=1-smooth((t-3+boostTime+.06)/.06)+smooth((elapsed-2.94)/.03)
  const high=smooth((u-1.15)/.06)-smooth((elapsed-2.17)/.07)
  b.setLift(h,-32.5*reset-94*dock,coupled,low,high)
  b.driveState=low>.999?'底锁保持':high>.999?'接机锁定':coupled>.99?'电机回拉':coupled>0?'离合切换':t<3-boostTime?'松扣':'电机脱开'
  b.spring=109.69-(h-106)/cos/2
  b.setGuides(guide);b.setClaws(claws);b.claws=claws
  b.height=h;b.air=air
  extent=Math.max(extent,148+shift,145.99+shift+(h-106)*tan,145.99+shift+(h-106)*tan+Math.max(guide*2.85,2.45*Math.min(1,claws*4,(1-claws)*2)))
  b.flying.position.set(dx,air,b.row>0?196*separate*(1-approach):0)
  let spin=Math.max(0,t-2.15),cut=Math.max(0,elapsed-1.82)
  const angle=(spin<.65?spin*spin/.65/2:spin-.325)-(cut<.35?cut*cut/.7:cut-.175)
  for(const [k,rotor] of b.rotors.entries())rotor.rotation.y=angle*63*(k%2?1:-1)
  b.lamp.color.set(t<.01||dock===1?0xd6ebff:t<3||elapsed>0?0xffad27:0x76fbb3)
  if(t>=3&&down<1)count++
 }
 const active=bays[Math.min(3,Math.max(0,Math.floor((t-5.5)/3)))]
 return {mast,extent:extent*2,h:active.height,air:active.air,u,deployment,count,lock,active}
}
const timeline=[[0,0],[.65,0],[3.25,1.8],[4,2],[5.6,3-boostTime],[6.8,3],[7.4,3.05],[9.2,3.4],[11,4.3],[12,5.5],[15.8,8.5],[18.4,11.5],[21,14.5],[23.6,17.5],[24.3,17.8],[27,19.6],[28,20]]
function physical(x){
 for(let i=1;i<timeline.length;i++){
  const [a,b]=timeline[i-1],[c,d]=timeline[i];if(x<=c)return b+(d-b)*((x-a)/(c-a))
 }return 20
}
let view=0,playing=false,progress=0,request=0,last=0
function frame(t,state){
 let {u,deployment}=state
 if(view===10){
  const p=command.head.getWorldPosition(v(0,0,0))
  const center=p.clone().lerp(v(0,18,-9.5),.43-.36*state.mast.extend)
  orbit.target.copy(center);cam.position.copy(center).addScaledVector(v(138,88,275),Math.max(1,1.42/cam.aspect)*(1.4-.58*state.mast.extend));cam.lookAt(center);return
 }
 if(view>=7){
  const target=bays[0],p=target.carrier.position.clone()
  if(view===9){p.x-=70+(target.height-106)*tan;p.z-=67.5;p.y=target.height}
  else if(view===7){p.y=123;p.z-=73;p.x-=8}
  else{p.y=target.height+42;p.x-=12}
  orbit.target.copy(p)
  const dir=view===9?v(-26,11,-36):view===7?v(-34,14,-334):v(-215,235,-328)
  cam.position.copy(p).addScaledVector(dir,Math.max(1,1.45/cam.aspect));cam.lookAt(p);return
 }
 if(view>=5){
  const lock=view===6
  const p=lock?v(144.85,25,-54):v(0,19,-75)
  orbit.target.copy(p)
  const dir=lock?v(62,24,23):v(30,47,255)
  cam.position.copy(p).addScaledVector(dir,Math.max(1,1.65/cam.aspect));cam.lookAt(p);return
 }
 const end=1-smooth((t-16.4)/1.2),airborne=smooth(u/1.1)*end,ready=smooth((t-2.25)/.9)*end
 const width=cam.aspect
 const high=smooth((t-2.97)/.34)*end,look=v(0,105+deployment*7+ready*49+high*108,airborne*68)
 let dist=(930+deployment*173+ready*95+high*354+airborne*258)*Math.max(1,1.36/width)
 let a=.56-.27*deployment-.30*ready+.39*airborne
 let el=.53+.18*deployment-.15*ready-.02*airborne+.26*smooth((t-5)/2)*end
 if(view===1){a=0;el=pi/2-.001}
 if(view===2){a=0;el=.055}
 if(view===3){a=1.16;el=.44}
 orbit.target.copy(look)
 const axis=v(Math.sin(a)*Math.cos(el),Math.sin(el),Math.cos(a)*Math.cos(el)),right=v(Math.cos(a),0,-Math.sin(a)),up=axis.clone().cross(right)
 // Keep all eight corners of each moving envelope inside the frame, including the rear row.
 const slope=Math.tan(cam.fov*pi/360)
 function fit(center,x,y,z){
  for(const i of sg)for(const j of sg)for(const k of sg){
   const d=v(x*i,y*j,z*k).add(center).sub(look)
   dist=Math.max(dist,d.dot(axis)+Math.max(Math.abs(d.dot(right))/width,Math.abs(d.dot(up)))/(.915*slope))
  }
 }
 fit(v(0,18,0),149,18,149)
 fit(command.head.getWorldPosition(v(0,0,0)),10,10,10)
 for(const b of bays){
  const center=b.carrier.position
  fit(v(center.x,Math.max(198,state.h)/2,center.z),88,Math.max(198,state.h)/2,75)
  fit(v(center.x+b.side*b.flying.position.x,b.air+45.5,center.z+b.flying.position.z),70,45.5,70)
 }
 cam.position.copy(look).addScaledVector(axis,dist)
 cam.lookAt(look)
}
function render(){r.render(sc,cam)}
const phases=['收纳','展舱','插销锁止','升起云台','同步撒放','制动','分流','悬停','返航','落座','复位','收拢']
const cues=[0,2,4,5,6.3,7.2,9.2,11.6,13,14.36,15.35,26]
function show(x){
 progress=Math.max(0,Math.min(28,x))
 const t=physical(progress),state=motion(t)
 if(view!==4)frame(t,state)
 let elapsed=(t-5.5)%3
 let phase=t===0||t>=19.6?0:t<1.8?1:t<=2?2:t<3-boostTime?3:t<3?4:t<3.18?5:t<4.73?6:t<5.5?7:t>=17.5?11:elapsed<.88?8:elapsed<2.24?9:10
 $('phase').textContent=(phase>=8&&phase<=10?'0'+state.active.index+' 号 · ':'')+phases[phase]
 if(view===10)$('phase').textContent='指挥手云台 · 中轴伸展'
 else if(view>=5)$('phase').textContent=['中央齿轮 · 上下齿条','双剪锁销 · 透视','凯夫拉线 · 四簧助推','01 号 · 导向接机','01 号 · 软爪夹脚'][view-5]
 if(view>=7&&view<=9){state.active=bays[0];state.h=bays[0].height;state.air=bays[0].air}
 $('jaw').textContent=state.active.claws>.999?'已夹紧':state.active.claws<.01?'已收起':state.active.claws>.5&&t<2?'松开中':state.active.claws>.5?'夹紧中':'让位'
 $('driveState').textContent=state.active.driveState
 $('spring').textContent=state.active.spring.toFixed(1)
 $('span').textContent=state.extent.toFixed(1)
 $('lift').textContent=state.h.toFixed(1)
 $('air').textContent=Math.max(0,state.air-state.h).toFixed(1)
 $('time').textContent=t.toFixed(3)+' s'
 $('count').textContent=state.count+' / 4'
 $('lock').textContent=state.lock===1?'4 / 4':state.lock===0?'0 / 4':'动作中'
 $('slider').value=Math.round(progress*1000)
 for(const [i,b] of [...$('cues').children].entries())b.setAttribute('aria-pressed',phase===i)
 render()
}
function stop(){playing=false;cancelAnimationFrame(request);$('play').textContent=progress>=28?'重播':'播放'}
function tick(ts){
 if(!playing)return
 let dt=Math.max(0,(ts-last)/1000);last=ts;show(progress+dt*Number($('speed').value))
 if(progress>=28){stop();return}
 request=requestAnimationFrame(tick)
}
function play(){
 if(playing)return stop()
 if(progress>=28)show(0)
 playing=true;$('play').textContent='暂停';last=performance.now();request=requestAnimationFrame(tick)
}
$('play').onclick=play;$('slider').oninput=e=>{stop();show(e.target.value/1000);stop()}
for(let [i,title] of phases.entries()){
 let b=document.createElement('button');b.textContent=title;b.onclick=()=>{show(cues[i]);stop()};$('cues').append(b)
}
function camera(i){
 view=i
 command.root.visible=i<5||i===10
 spread.cover.visible=i<5||i===10
 for(const b of bays){
  b.carrier.visible=i<5||i>=7&&i<=9&&b.index===1
  b.shields.visible=i!==9;b.flying.visible=i!==7;b.plates.visible=i!==9;b.trans.visible=i!==9
 }
 for(const a of spread.rows){
  a.root.visible=i<5||((i===5||i===6)&&a.row<0)
  for(const p of a.parts){
   p.pin.children[0].material.depthTest=i!==6
   p.pin.children[0].renderOrder=i===6?100:0
  }
  for(const parent of [a.fixed,...a.parts.flatMap(p=>[p.moving,p.slide])]){
   for(const o of parent.children){
    o.visible=i<5||o.position.z<42
    if(o.children[0]?.name==='LockSleeve'){
     const part=o.children[0]
     if(!part.userData.original)part.userData.original=part.material.clone()
     part.material=part.userData.original;part.material.transparent=i===6;part.material.opacity=i===6?.18:1;part.material.depthWrite=i!==6
    }
    if(o.name==='LockSleeve'){
     const sleeve=o.material
     if(!o.userData.tint)o.userData.tint=sleeve.clone()
     o.material=o.userData.tint;o.material.transparent=i===6;o.material.opacity=i===6?.23:1;o.material.depthWrite=i!==6
    }
   }
  }
 }
 for(const [j,b] of [...$('camera').children].entries())b.setAttribute('aria-pressed',j===view)
 show(progress)
}
for(let [i,title] of ['运镜','俯视','正视','侧视','自由','齿轮齿条','锁销特写','拉簧制动','接机面','机脚夹爪','指挥云台'].entries()){
 let b=document.createElement('button');b.textContent=title;b.onclick=()=>{if(i>=5){stop();progress=[2.05,3.58,6.49,14.08,14.56,10.65][i-5]}camera(i)};$('camera').append(b)
}
orbit.addEventListener('start',()=>{if(view<4)camera(4)})
orbit.addEventListener('change',render)
function resize(){let {clientWidth:w,clientHeight:h}=$('stage');cam.aspect=w/h;cam.updateProjectionMatrix();r.setSize(w,h,false);show(progress)}
new ResizeObserver(resize).observe($('stage'));resize();camera(0)
window.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target===document.body){e.preventDefault();play()}})
$('loading').remove()
if(location.search==='?capture'){
 window.captureFrame=(x,i=0)=>{if(view!==i)camera(i);show(x);return progress};window.still=x=>{show(x);return canvas.toDataURL('image/jpeg',.96).split(',')[1]}
 window.checkPosition=x=>{
 const s=motion(x);sc.updateMatrixWorld(true)
 const boxes=bays.map(b=>new T.Box3().setFromObject(b.flying,true))
 const gaps=boxes.flatMap((a,i)=>boxes.slice(i+1).map(b=>Math.max(a.min.x-b.max.x,b.min.x-a.max.x,b.min.z-a.max.z,a.min.z-b.max.z)))
 return [s.extent,Math.min(...gaps),...boxes.map((b,i)=>b.min.y-bays[i].height)]
 }
}else play()
