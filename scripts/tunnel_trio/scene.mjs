import * as T from 'three'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {group,box,disc,ring,rod,geo,PI,turn,cos,sin,batch} from './parts.mjs'
import {course} from './trial.mjs'

function texture(draw,size=512){
 const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size)
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t
}
const metal=(color,metalness=.4,roughness=.48)=>new T.MeshStandardMaterial({color,metalness,roughness})
const flat=color=>new T.MeshBasicMaterial({color})
const night=metal(0x252334),rail=metal(0x54586c),line=flat(0x867aa9),uv=flat(0x9466ff),frost=flat(0xc7cde7),lime=flat(0xafff00),gold=flat(0xffbc4a)
function floor(){
 const tiles=texture((g,s)=>{
  g.fillStyle='#4a485b';g.fillRect(0,0,s,s)
  for(let i=0;i<80000;i++){
   const a=Math.random()
   g.fillStyle=a>.5?'#ffffff0b':'#0000000d';g.fillRect(Math.random()*s,Math.random()*s,1,1)
  }
  g.strokeStyle='#373647';g.lineWidth=2;g.strokeRect(0,0,s,s)
  g.fillStyle='#29283a'
  for(const x of [10,s-10])for(const y of [10,s-10]){g.beginPath();g.arc(x,y,2.3,0,turn);g.fill()}
 })
 tiles.wrapT=tiles.wrapS=T.RepeatWrapping;tiles.repeat.set(60,60)
 const o=new T.Mesh(new T.PlaneGeometry(30,30),new T.MeshStandardMaterial({map:tiles,roughness:.68,metalness:.24}))
 o.rotation.x=-PI/2;o.receiveShadow=true;return o
}
function platform(){
 const p=group(null,'Plinth')
 disc(p,night,0,-.037,0,.59,.066,'y',128)
 disc(p,metal(0x605e73,.29,.62),0,-.004,0,.575,.008,'y',128)
 ring(p,rail,0,-.013,0,.597,.008,.016,'y',128)
 ring(p,uv,0,-.025,0,.594,.005,.004,'y',128)
 for(const r of [.512,.558])ring(p,line,0,.0001,0,r,.001,.0002,'y',160)
 for(let i=0;i<120;i++){
  const a=i*turn/120,w=i%10===0?.035:i%5===0?.019:.008
  box(p,i%10?line:frost,(.556-w/2)*cos(a),.00025,(.556-w/2)*sin(a),w,.0003,.0016).rotation.y=-a
 }
 for(const s of [-1,1])box(p,lime,.475,.0005,s*.01,.034,.0004,.005).rotation.y=-s*.64
 batch(p);return p
}
function track(){
 const p=group(null,'Tunnel')
 const {start,end,half,edge,finish,ceiling}=course,mid=(start+end)/2,len=end-start
 for(const s of [-1,1]){
  box(p,night,2,.042,s*(edge+.045),8,.084,.09)
  box(p,uv,2,.084,s*edge,8,.003,.017)
  box(p,frost,2,.001,s*half,8,.001,.008)
  for(let i=0;i<28;i++)box(p,line,-1+i*.24,.001,s*.59,.11,.0005,.032).rotation.y=.52
  box(p,rail,mid,.024,s*(half+.018),len,.048,.036)
  box(p,rail,mid,ceiling+.025,s*(half+.018),len,.05,.036)
  box(p,uv,mid,ceiling+.025,s*(half+.037),len,.012,.002)
  for(const x of [start+.022,end-.022]){
   box(p,rail,x,.125,s*(half+.018),.044,.25,.036)
   for(let i=0;i<4;i++)box(p,gold,x,.03+i*.054,s*(half+.037),.04,.021,.005).rotation.z=.45
  }
  for(let j=0;j<4;j++)box(p,lime,.18+j*.215,.001,.042*s,.134,.0005,.024).rotation.y=-s*.66
 }
 for(const x of [start+.022,end-.022]){
  box(p,rail,x,.275,0,.044,.05,2*half)
  for(let i=-7;i<=7;i++)box(p,gold,x,.301,i*.057,.04,.002,.022).rotation.y=.3
  box(p,lime,x,.2499,0,.014,.0002,2*half)
 }
 for(let i=0;i<18;i++){
  box(p,frost,finish+(i%2)*.05,.001,(i-8.5)*.05,.05,.0005,.05)
  box(p,night,finish+(1-i%2)*.05,.001,(i-8.5)*.05,.05,.0005,.05)
 }
 batch(p)
 const glass=new T.MeshStandardMaterial({color:0xa798fa,metalness:.25,transparent:true,opacity:.13,depthWrite:false,side:T.DoubleSide})
 box(p,glass,mid,.256,0,len-.088,.012,2*half)
 for(const s of [-1,1])box(p,glass,mid,.15,s*(half+.006),len-.088,.2,.012)
 return p
}
export function stage(canvas){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(29,1,.012,28)
 const ren=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
 ren.setPixelRatio(Math.min(2,devicePixelRatio))
 ren.shadowMap.enabled=true;ren.shadowMap.type=T.PCFSoftShadowMap
 ren.toneMapping=T.ACESFilmicToneMapping;ren.toneMappingExposure=1.06
 scene.background=new T.Color(0x100c20);scene.fog=new T.FogExp2(0x100c20,.42)
 const env=new RoomEnvironment(),pm=new T.PMREMGenerator(ren)
 scene.environment=pm.fromScene(env,.039).texture;scene.environmentIntensity=.82;env.dispose();pm.dispose()
 scene.add(new T.HemisphereLight(0xfff6ff,0x817aab,1.05))
 const sun=new T.DirectionalLight(0xfff2e6,2.7)
 sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
 Object.assign(sun.shadow.camera,{left:-1.18,right:1.18,bottom:-1.18,top:1.18,near:.25,far:6})
 sun.shadow.bias=-.00015;sun.shadow.normalBias=.0014;sun.shadow.radius=3
 scene.add(sun,sun.target)
 const rim=new T.DirectionalLight(0xb3d5ff,3.9);rim.position.set(-2,1,-3);scene.add(rim)
 const accent=new T.DirectionalLight(0xba9dfa,1.15);accent.position.set(-2,.5,1);scene.add(accent)
 const ground=floor(),stand=platform(),lane=track(),vehicle=group(scene,'Instance')
 scene.add(ground,stand,lane)
 const ao=texture((g,n)=>{
  const grad=g.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2)
  grad.addColorStop(0,'#030212f4');grad.addColorStop(.5,'#040312bb');grad.addColorStop(1,'#01021100')
  g.fillStyle=grad;g.fillRect(0,0,n,n)
 },128)
 const shade=geo(scene,new T.MeshBasicMaterial({map:ao,transparent:true,depthWrite:false}),new T.PlaneGeometry(.87,.77),0,.0014,0)
 shade.rotation.x=-PI/2
 const bounce=new T.PointLight(0x117dff,.019,.49);scene.add(bounce)
 // On the bench each test pad follows the contact patch of one wheel.
 const pads=Array.from({length:4},()=>{
  const pad=group(scene)
  disc(pad,rail,0,.5,0,.069,1,'y',40)
  disc(pad,uv,0,.87,0,.070,.08,'y',40)
  disc(pad,night,0,.97,0,.066,.06,'y',40)
  return pad
 })
 const wheelPoint=new T.Vector3()
 const view={}
 function reset(drive=false){
  Object.assign(view,drive?{az:-.55,el:.385,dist:2.22}:{az:.71,el:.33,dist:1.42})
 }
 function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;ren.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
 function draw(t){
  const {drive,x,z,heading,i,rig,box}=t
  if(vehicle.children[0]!==rig.root){vehicle.clear();vehicle.add(rig.root)}
  stand.visible=!drive;lane.visible=drive;ground.position.y=drive?-.0002:-.069
  for(const [j,pad] of pads.entries()){
   pad.visible=!drive&&i===2&&t.special>0
   if(!pad.visible)continue
   rig.root.getObjectByName('Omni'+j).getWorldPosition(wheelPoint)
   pad.position.set(wheelPoint.x,0,wheelPoint.z)
   pad.scale.y=Math.max(.0001,wheelPoint.y-.065)
  }
  vehicle.position.set(x,0,z);vehicle.rotation.y=heading
  shade.position.set(x,.0014,z);shade.rotation.order='YXZ';shade.rotation.y=heading
  shade.material.opacity=.86-Math.min(.7,Math.max(0,box.min*4))
  bounce.color.set(i===2?0xff1706:0x007dff);bounce.position.set(x,.061,z);bounce.intensity=i===2?.038:.011
  sun.position.set(x+1.6,2.9,z+1.25);sun.target.position.set(x,0,z)
  const focus=drive?null:view.focus
  const tx=drive?x+.24:focus?.x??x,ty=drive?.139:focus?.y??((i===0?.157:.165)+(i===0&&t.special?Math.max(0,box.top-.34)*.65:0)),tz=drive?z*.6:focus?.z??z
  const {az,el,dist}=view,d=dist*Math.max(1,(drive?1.75:1.21)/cam.aspect)
  cam.position.set(tx+d*sin(az)*cos(el),ty+d*sin(el),tz+d*cos(az)*cos(el))
  cam.lookAt(tx,ty,tz)
  scene.fog.density=(drive?.254:.307)*Math.min(1,1.7/d)
  ren.render(scene,cam)
  vehicle.position.set(0,0,0);vehicle.rotation.y=0;vehicle.updateMatrixWorld(true)
 }
 resize();reset();return {view,draw,resize,reset,ren,cam}
}
