// Offline inspection of the same GLB and live rig used in matches.
import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spec} from './motion.mjs';
const root=new URL('../../',import.meta.url);
const output=new URL('build/dual-heavy/',root);
mkdirSync(output,{recursive:true});
const model=readFileSync(new URL('frames.glb',output)).toString('base64');
const source=`
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {bindDualHeavy} from './frontend/src/dualHeavy';
import {finishRobot} from './frontend/src/robotFinish';
import {batchRigidMeshes} from './frontend/src/rigidMeshes';
import {cloneForTeam} from './frontend/src/teamMaterials';
import {stair} from './scripts/dual_heavy/stair.mjs';
import {feedCapacity} from './frontend/src/dualKinematics';
const el=id=>document.getElementById(id);
async function start(){
 const bytes=Uint8Array.from(atob(el('asset').textContent),c=>c.charCodeAt(0));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer,'');
 const root=cloneForTeam(finishRobot(scene,'/assets/robot-heavy-dual.glb',batchRigidMeshes),'blue');
 const rig=bindDualHeavy(root,true);
 const world=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true});
 const stage=el('stage');stage.append(renderer.domElement);
 const cam=new T.OrthographicCamera(-1,1,1,-1,.01,15);
 const controls=new OrbitControls(cam,renderer.domElement);
 world.background=new T.Color(0xe3e7eb);
 world.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
 world.add(root,new T.HemisphereLight(0xffffff,0xd1dcff,1.15));
 const sun=new T.DirectionalLight(0xfff7e9,2);sun.position.set(3,5,2);world.add(sun);
 const draw=()=>renderer.render(world,cam);
 controls.addEventListener('change',draw);
 let current=0;
 const resize=()=>{
   const w=stage.clientWidth,h=stage.clientHeight;
   cam.zoom=2/Math.max(views[current][3],[.93,.69,.92,1.04,1.02,.59,.83,.29,.42,.54,.5,.5][current]*h/w);
   renderer.setSize(w,h);cam.left=-w/h;cam.right=w/h;cam.updateProjectionMatrix();draw();
 };
 new ResizeObserver(resize).observe(stage);
 const views=[[.113,.52,.01,.68,.4,.45,3],[.105,.39,.05,.33,.9,1,2],[0,.238,0,.667,2,.93,2.5],[.06,.49,0,1.19,2,.7,2],[0,.29,0,1.04,.65,.35,3],[.06,.332,0,.35,.22,2,.65],[-.2,.335,0,.735,-3,.45,1.05],[.117,.477,.07,.302,1.65,.59,2],[.307,.663,.083,.315,2.25,.95,2.7],[.312,.661,0,.43,3,.9,.85],[-.16,.112,.192,.56,2,.72,-2],[-.16,.112,-.192,.56,2,.72,2]];
 const floor=new T.Mesh(new T.BoxGeometry(3,.012,1.3),new T.MeshStandardMaterial({color:0x87909d}));
 floor.position.y=-.006;
 const tread=new T.Mesh(new T.BoxGeometry(1.4,.09,1),new T.MeshStandardMaterial({color:0x566279}));
 const lip=new T.Mesh(new T.BoxGeometry(.016,.001,1),new T.MeshStandardMaterial({color:0xb7ff63}));
 world.add(floor,tread,lip);
 let playing=false,clock=0;
 function climb(){
   const t=+el('climb').value/1000;
   const state=stair(t,${spec.wheelbase_m},${spec.wheel_radius_m});
   floor.visible=tread.visible=lip.visible=t>0||current===4;
   tread.position.set(state.edge+.7,.045,0);lip.position.set(state.edge+.012,.09,0);
   root.rotation.z=state.angle;root.position.y=state.y;
   for(let i=0;i<2;i++)rig.travel(i,state.extension);
   for(let i=0;i<4;i++)root.getObjectByName('Wheel_'+i).rotation.z=-state.travel/${spec.wheel_radius_m};
   const checks=document.querySelectorAll('#corners input');
   if([...checks].some(input=>+input.value)){
     floor.visible=tread.visible=lip.visible=false;
     checks.forEach((input,i)=>rig.travel(i,+input.value/1000));
   }
   checks.forEach(input=>input.previousElementSibling.value=input.value+' mm');
   el('mm').value=Math.round(state.extension*1000)+' mm';
   el('phase').textContent=t<.12?'前轮接近':t<.33?'后轮下伸，前轮抬升':t<.68?'前轮上台，后轮支撑':t<.86?'后轮回收':'后轮上台，滑轨复位';
 }
 function select(id){
   for(const k of ['A','B','C'])for(const key of ['Frame'+k,...[0,1,2,3].map(i=>'Truck'+k+'_'+i)])root.getObjectByName(key).visible=id===k;
   document.querySelectorAll('header button').forEach(b=>b.classList.toggle('on',b.id===id));
   draw();
 }
 for(const id of ['A','B','C'])el(id).onclick=()=>select(id);
 function clearCorners(){for(const input of document.querySelectorAll('#corners input'))input.value=0;}
 function pause(){playing=false;el('play').textContent='播放上阶'}
 function frame(now){
   if(!playing)return;
   el('climb').value=Math.min(1000,(now-clock)/5);
   climb();draw();
   if(+el('climb').value===1000)pause();else requestAnimationFrame(frame);
 }
 el('play').onclick=()=>{
   clearCorners();
   if(playing){pause();return}
   if(current!==4&&current!==6)view(4);
   if(+el('climb').value>=1000)el('climb').value=0;
   clock=performance.now()-5*Number(el('climb').value);
   playing=true;el('play').textContent='暂停';requestAnimationFrame(frame);
 };
 el('reset').onclick=()=>{clearCorners();pause();el('climb').value=0;pose()};
 let ammo=feedCapacity,shot=-10;
 function pose(){
   const u=+el('rise').value/100;
   const pitch=+el('pitch').value,yaw=+el('yaw').value;
   const r={team:'blue',alive:true,carried_units:0,ammo,last_shot_time:shot,launcher:'installed',
     dual_launcher:{rise:u,yaw,pitch,trigger:true,ready:true}};
   rig.live({time:performance.now()/1000,court:{width:28,height:15}},null,r,r,1,0,0,false);
   if(current===9)rig.preview(5.8+3.75);
   root.getObjectByName('ShoulderLevel').visible=el('arms').checked;
   root.getObjectByName('SpinePitch').visible=current!==5;
   for(let j=0;j<feedCapacity;j++){
     const ball=root.getObjectByName('DualBall_'+j);
     ball.scale.setScalar(current===5&&ball.position.y>0?0:1);
   }
   el('fold').value=(80*(1-u*u*(3-2*u))).toFixed(1)+'°';
   el('tilt').value=T.MathUtils.radToDeg(pitch).toFixed(1)+'°';
   el('turn').value=T.MathUtils.radToDeg(yaw).toFixed(1)+'°';
   climb();el('count').value=ammo+' / '+feedCapacity;draw();
 }
 function view(i){
   current=i;
   const side=i-10;
   cam.layers.set(i<10?0:i);
   if(i>=10){
     for(const key of ['CornerSlide_','Runner_','CornerGuide_'])
       root.getObjectByName(key+side).traverse(o=>o.layers.enable(i));
     world.traverse(o=>{if(o.isLight)o.layers.enable(i)});
   }
   const [x,y,z,w,a,b,c]=views[i];
   controls.target.set(x,y,z);cam.position.set(x+a,y+b,z+c);cam.zoom=2/w;
   el('arms').checked=i===3||i===9;controls.update();resize();pose();
   document.querySelectorAll('nav button').forEach((btn,j)=>btn.classList.toggle('on',i===j));
 }
 document.querySelectorAll('nav button').forEach((btn,i)=>btn.onclick=()=>view(i));
 document.querySelectorAll('input').forEach(item=>item.oninput=pose);
 el('step').onclick=()=>{
   if(!ammo)return;
   ammo--;shot=performance.now()/1000;
   const frame=()=>{pose();if(performance.now()/1000-shot<.15)requestAnimationFrame(frame)};
   frame();
 };
 el('fill').onclick=()=>{ammo=feedCapacity;shot=-10;pose()};
 el('climb').oninput=()=>{clearCorners();pause();if(current!==4&&current!==6)view(4);pose()};
 for(const input of document.querySelectorAll('#corners input'))input.oninput=()=>{
   pause();el('climb').value=0;
   if(current<10&&current!==2&&current!==4&&current!==6)view(2);
   pose();
   el('phase').textContent='单轮检查';el('mm').value='';
 };
 select('C');view(2);
}
start().catch(e=>{el('stage').textContent=e.message;throw e});
`;
const js=(await build({stdin:{contents:source,resolveDir:fileURLToPath(root)},bundle:true,minify:true,write:false})).outputFiles[0].text;
const [lo,hi]=spec.pitch_limits_rad;
writeFileSync(new URL('2712.html',output),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>2712 · 华农26双臂魔改</title>
<style>
*{box-sizing:border-box}body{display:grid;grid-template-columns:auto 300px;margin:0;height:100dvh;background:#211637;color:white;font:15px system-ui}
main{min-width:0;min-height:0;overflow:hidden}aside{padding:28px 22px;overflow:auto}
small,output{color:#b7ff63;font-variant-numeric:tabular-nums}h1{font-size:22px;margin:7px 0 22px}
p{font-size:13px;color:#c8bfda;line-height:1.7}nav,section{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:16px 0}
header{display:flex;gap:5px}header button{flex:1;padding:9px 0;font-size:13px}button{cursor:pointer;color:white;background:#48395f;border:0;border-radius:6px;padding:10px;font:inherit}
.on,button:hover{background:#b7ff63;color:#211637}input{accent-color:#b7ff63}input[type=range]{width:100%;margin:12px 0 20px}
output{float:right}label{display:block}hr{border:0;border-top:1px solid #57466f;margin:20px 0}
@media(max-width:750px){body{grid-template-columns:1fr;grid-template-rows:52dvh 48dvh}aside{padding:15px}}
</style><main id="stage"></main><aside><small>ARTINX-SOUL　/　2712</small><h1>华农26双臂魔改</h1>
<header><button id="A">A · 侧梁</button><button id="B">B · 桁架</button><button id="C">C · 护罩</button></header>
<nav><button>侧供全程</button><button>大轴接口</button><button>舵轮底盘</button><button>整车</button><button>上阶侧视</button><button>大 yaw 链轮</button><button>气动导轨</button><button>弹链细节</button><button>发射把手</button><button>双臂抓持</button><button>右后轮内侧</button><button>左后轮内侧</button></nav>
<label><span id="phase"></span><output id="mm"></output><input type="range" id="climb" min="0" max="1000" value="0"></label>
<section style="margin-top:0"><button id="play">播放上阶</button><button id="reset">落地复位</button></section>
<details open><summary>后轮内侧滑座检查</summary><section id="corners">${['右后','左后'].map((label)=>'<label>'+label+'<output></output><input type="range" min="-50" max="200" value="0"></label>').join('')}</section></details>
<label><input id="arms"  type="checkbox"> 显示双臂</label><hr>
<label>大 pitch 折叠角<output id="fold"></output><input id="rise" type="range" min="0" max="100" value="100"></label>
<label>腰部 yaw<output id="turn"></output><input id="yaw" type="range" min="-.08" max=".08" step=".001" value="0"></label>
<label>胸口 pitch<output id="tilt"></output><input id="pitch" type="range" min="${lo}" max="${hi}" step="any" value=".2"></label>
<hr>链内弹丸<output id="count"></output><section><button id="step">进一发</button><button id="fill">补满</button></section>
<p>左键旋转，右键平移，滚轮缩放。各轴可独立检查，实战由游戏控制。</p>
<p>气动导轨带动后桥，缸体和气管固定在车架上，两根活塞杆各接一侧滑座。前轮固定，后轮只在朝前和朝车身中线的两个面上设置滑槽，中间横梁和装甲留在主车架。90 mm 台阶仅供动作演示。8009P 等齿数双链轮驱动大 yaw。底盘下仓 → 大 pitch 侧面旋转接头 → 立柱鹅颈 → 胸前发射模块。内部传动和供弹为游戏设计。</p></aside>
<script id="asset" type="text/plain">${model}</script><script>${js.replaceAll('</script','<\\/script')}</script></html>`);

