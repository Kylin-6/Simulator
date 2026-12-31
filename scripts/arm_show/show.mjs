import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {gunzipSync} from 'fflate';
import {HEAVY_CONCEPT,DEMO_STAGES,HEAVY_FIRE_DURATION,heavyUnit,bindHeavyConcept,
  previewHeavy,demoCore,demoSeat,poseHeavyShot} from '../../frontend/src/heavyConcept';
import {heavyRound} from '../../frontend/src/heavyFeed';
import {cloneForTeam} from '../../frontend/src/teamMaterials';
import {studioStrips} from '../../frontend/src/robotStrips';
import {bindLobSight} from '../../frontend/src/lobSight';
import {lightControl} from '../../frontend/src/techCore';

const $=s=>document.querySelector(s);
const canvas=$('canvas'),status=$('#status'),play=$('#play'),seek=$('input'),loop=$('#loop');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const lobAt=DEMO_STAGES.at(-1).at+HEAVY_FIRE_DURATION;
const stages=[...DEMO_STAGES,{at:lobAt,label:'吊射'}],duration=lobAt+6;
const descriptions=['夹取能量单元并入仓','将能量单元装入科技核心','卸下前臂，接入发射模块','42 mm 弹丸慢动作演示','展开瞄具，吊射后收回'];
const stamp=t=>'00:'+String(Math.floor(t)).padStart(2,'0');
const pressed=(el,v)=>el.setAttribute('aria-pressed',String(v));
function platform(scene){
  const map=document.createElement('canvas');
  map.width=map.height=2048;
  const c=map.getContext('2d');
  c.translate(1024,1024);
  const gradient=c.createRadialGradient(0,0,0,0,0,1024);
  for(const [t,color] of [[0,'#100b21'],[.45,'#1d113e'],[.61,'#342064ed'],[.71,'#7347c376'],[1,'#784cf600']])gradient.addColorStop(t,color);
  c.fillStyle=gradient;c.fillRect(-1024,-1024,2048,2048);
  for(const r of [536,558,616,692,704]){
    c.beginPath();c.arc(0,0,r,0,2*Math.PI);
    c.strokeStyle=r===616?'#dacfffbd':'#cbb4ff68';
    c.lineWidth=r===616?3:1.6;c.setLineDash(r===692?[89,31]:[]);c.stroke();
  }
  for(let i=0;i<180;i++){
    c.rotate(Math.PI/90);
    c.fillStyle=i%15?'#dbbcff96':'#f2eaff';c.fillRect(-1.5,627,3,i%15?12:36);
    if(i%30===0){c.fillStyle='#afff00';c.fillRect(-32,695,64,6)}
  }
  const tex=new T.CanvasTexture(map);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  function plane(material,y){
    const mesh=new T.Mesh(new T.PlaneGeometry(3,3),material);
    mesh.rotation.x=-Math.PI/2;mesh.position.set(.18,y,0);mesh.receiveShadow=true;
    scene.add(mesh);
  }
  plane(new T.MeshBasicMaterial({map:tex,toneMapped:false,transparent:true,depthWrite:false}),-.002);
  plane(new T.ShadowMaterial({opacity:.72,depthWrite:false}),-.001);
}
function lightStudio(scene,renderer){
  const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
  scene.environment=pmrem.fromScene(room,.035,.1,100,{size:128}).texture;
  room.dispose();pmrem.dispose();
  scene.environmentIntensity=.78;
  scene.add(new T.HemisphereLight(0xd7e6fb,0x7042bc,.86));
  const key=new T.DirectionalLight(0xfff5eb,5.25);
  key.position.set(-2,4,3);key.castShadow=true;
  key.shadow.mapSize.set(1536,1536);
  Object.assign(key.shadow.camera,{left:-1.25,right:1.25,top:1.5,bottom:-1,near:2,far:9});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.00012;key.shadow.normalBias=.002;
  const rim=new T.DirectionalLight(0xcebaff,4.4);rim.position.set(2.2,1.6,-3);
  const fill=new T.DirectionalLight(0xd3e4ff,.52);fill.position.set(1,-3,2);
  const back=new T.PointLight(0x966aff,5.5,6);back.position.set(-1.25,1.5,-1);
  scene.add(key,rim,fill,back);
  platform(scene);
}

// Reuse the hangar kinematics. Only the pedestal, module bench and light halo
// are built here so the standalone page needs no game loader or server.
function workshop(scene,source){
  const team='red',asset=cloneForTeam(source,team,true);
  asset.traverse(o=>{
    if(o.isMesh&&o.material.name==='TeamGlow'){
      o.material.emissive.set(0xff0b04);o.material.toneMapped=false;
    }
  });
  const unit=heavyUnit(),rig=bindHeavyConcept(asset,unit),sight=bindLobSight(asset,true);
  const core=demoCore(),lamps=lightControl(core),ore=unit.clone(true);
  const pedestal=new T.Group(),seat=new T.Group(),bench=new T.Group();
  seat.position.copy(demoSeat.bore);seat.quaternion.copy(demoSeat.axis);seat.add(ore);pedestal.add(seat);
  function part(group,geo,color,x,y,z){
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,metalness:.58,roughness:.43}));
    m.castShadow=m.receiveShadow=true;m.position.set(x,y,z);group.add(m);return m;
  }
  part(pedestal,new T.BoxGeometry(.092,.6,.092),0x324654,.62,.30,0);
  part(seat,new T.CylinderGeometry(.06,.067,.042,36),0x273540,-.021,0,0).rotation.z=Math.PI/2;
  const ring=part(seat,new T.TorusGeometry(.062,.002,8,40),0xfbb460,-.008,0,0);
  ring.rotation.y=Math.PI/2;ring.material.emissive.set(0xf49d3d);ring.material.emissiveIntensity=2;
  part(bench,new T.BoxGeometry(.55,.04,.45),0x415568,.665,.38,0);
  for(const s of [-1,1])part(bench,new T.BoxGeometry(.38,.36,.035),0x203545,.68,.18,s*.18);
  const {geometry,material}=heavyRound(),ball=new T.Mesh(geometry,material);
  const glow=new T.Mesh(new T.PlaneGeometry(.14,.14),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:'varying vec2 offset;void main(){offset=uv-.5;vec4 c=modelViewMatrix[3];c.xy+=position.xy;gl_Position=projectionMatrix*c;}',
    fragmentShader:'varying vec2 offset;void main(){float a=1.-smoothstep(0.,.5,length(offset));gl_FragColor=vec4(.91,1.,.965,.65*a*a);}'
  }));
  ball.add(glow);scene.add(asset,core.root,bench,pedestal,ball);
  studioStrips(scene,asset,HEAVY_CONCEPT);
  const focus=new T.Vector3();
  const optic=asset.getObjectByName('OpticalCenter');
  // The axis preview suppresses shots. Drive the feeder and projectile
  // with one clock while the lens is fully deployed.
  let lobAge=Infinity;
  const lobRig={...rig,pose:state=>rig.pose({...state,age:lobAge})};
  return seconds=>{
    const s=seconds-lobAt,lob=s>=0;
    const lift=lob?Math.sin(Math.PI/2*Math.min(1,s/2.5,(6-s)/2))**2:0;
    lobAge=s>=3.25?s-3.25:Infinity;
    const pose=lob?previewHeavy(lobRig,DEMO_STAGES.at(-1).at,true,core,{
      yaw:0,pitch:.1+.26*(s<4?1:lift),lobLift:lift,spinTime:seconds
    }):previewHeavy(rig,seconds,true,core);
    const {t}=pose,stage=lob?4:pose.stage,age=lob?lobAge:pose.age;
    sight(lift);
    pedestal.visible=stage===0;ore.visible=t<2.5;bench.visible=stage===2;
    if(stage===1){
      core.unit.visible=t>=10.45;
      const rotation=T.MathUtils.radToDeg(core.q.rotation.x);
      lamps.update(team,{stage:t<10.45?'moving':'inserting',repeat_cooldown_s:0},{
        inserted:t<10.45?0:.169-core.unit.position.x,lifted:core.slide.position.y+.208,
        flipped:T.MathUtils.radToDeg(core.p.rotation.z),rotation,target_rotation:-70,
        step_times:[11.14,11.7,12.45,13.15,13.33].map(at=>t>=at?at:null)
      },t,rotation);
    }
    poseHeavyShot(ball,rig.launcher,rig.root,age);
    if(stage<2)rig.tool.getWorldPosition(focus);
    else if(stage===2)focus.set(.43,.54,0);
    else if(lob){
      optic.getWorldPosition(focus);
      const wide=T.MathUtils.smoothstep(s,2.5,3.2)*(1-T.MathUtils.smoothstep(s,3.8,4.5));
      focus.x+=wide*.12;focus.y+=wide*.10;
    }
    else rig.launcher.localToWorld(focus.set(.12,0,0));
    return {stage,focus,s};
  };
}

async function start(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.015,30);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  lightStudio(scene,renderer);
  const bytes=Uint8Array.from(atob($('#model').textContent),s=>s.charCodeAt(0));
  $('#model').remove();
  const gltf=await new GLTFLoader().parseAsync(gunzipSync(bytes).buffer,'');
  const sample=workshop(scene,gltf.scene);
  let time=0,speed=1,playing=!reduced,repeat=true,view=0,dirty=true,previous=0;
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.minDistance=.22;controls.maxDistance=8;
  controls.maxPolarAngle=Math.PI*.495;
  controls.addEventListener('change',()=>dirty=true);
  const views=[...document.querySelectorAll('.view button')];
  const center=new T.Vector3(.22,.465,0);
  function frame(i){
    view=i;
    views.forEach((el,k)=>pressed(el,i===k));
    controls.target.copy(i===2?sample(time).focus:center);
    const lob=time>=lobAt;
    const distance=i===2?(lob?Math.max(.52,.58/camera.aspect):Math.max(1.09,.98/camera.aspect)):Math.max(2.48,2.92/camera.aspect);
    const direction=[new T.Vector3(.37,.35,-1),new T.Vector3(0,.12,-1),lob?new T.Vector3(.66,.32,-1):new T.Vector3(-.27,.39,-1)][i];
    camera.position.copy(controls.target).addScaledVector(direction.normalize(),distance);
    controls.update();dirty=true;
  }
  views.forEach((b,i)=>b.onclick=()=>frame(i));
  $('#reset').onclick=()=>frame(0);
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();frame(view);
  }
  resize();new ResizeObserver(resize).observe(canvas);
  function run(v){
    playing=v;pressed(play,v);play.setAttribute('aria-label',v?'暂停':'播放');
    if(v&&time>=duration)time=0;
    previous=0;dirty=true;
  }
  run(playing);
  const chapters=stages.map(({at,label},i)=>{
    const b=document.createElement('button');
    b.innerHTML='<i>0'+(i+1)+'</i><span><strong>'+label+'</strong><small>'+descriptions[i]+'</small></span>';
    b.onclick=()=>{time=at;run(true)};
    $('nav').append(b);
    if(i){
      const tick=document.createElement('span');tick.className='tick';
      tick.style.left=100*at/duration+'%';$('.track').prepend(tick);
    }
    return b;
  });
  seek.max=String(duration);$('#total').textContent=stamp(duration);
  seek.oninput=()=>{time=Number(seek.value);run(false)};
  play.onclick=()=>run(!playing);
  loop.onclick=()=>{repeat=!repeat;pressed(loop,repeat)};
  $('#speed').onclick=()=>{
    const speeds=[1,.5,.25,1.5];
    speed=speeds[(speeds.indexOf(speed)+1)%speeds.length];
    $('#speed').textContent=speed+'×';
  };
  const full=$('#full');
  full.hidden=!document.fullscreenEnabled;
  full.onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{full.hidden=true}
  };
  document.onfullscreenchange=()=>{
    pressed(full,!!document.fullscreenElement);
    full.title=document.fullscreenElement?'退出全屏':'全屏';full.setAttribute('aria-label',full.title);
  };
  document.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='Space'&&!e.target.matches('button')){e.preventDefault();run(!playing)}
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
      e.preventDefault();time=T.MathUtils.clamp(time+(e.code==='ArrowLeft'?-.1:.1),0,duration);run(false);
    }
  };
  document.onvisibilitychange=()=>previous=0;
  let active=-1;
  function render(now){
    if(playing&&previous){
      time+=Math.min(.1,(now-previous)/1000)*speed;
      if(time>=duration){if(repeat)time%=duration;else{time=duration;run(false)}}
    }
    previous=now;
    if(playing||dirty){
      if(time>=lobAt&&active!==4)frame(2);
      else if(time<lobAt&&active===4)frame(0);
      const {stage,focus,s}=sample(time);
      const zoom=view===2&&stage===4?1-.55*T.MathUtils.smoothstep(s,2.5,3.2)*(1-T.MathUtils.smoothstep(s,3.8,4.5)):1;
      if(camera.zoom!==zoom){camera.zoom=zoom;camera.updateProjectionMatrix()}
      if(view===2){
        camera.position.sub(controls.target).add(focus);controls.target.copy(focus);controls.update();
      }
      if(stage!==active){
        chapters.forEach((b,k)=>stage===k?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current'));active=stage;
      }
      seek.value=String(time);$('.track').style.setProperty('--progress',100*time/duration+'%');
      $('#elapsed').textContent=stamp(time);
      renderer.render(scene,camera);dirty=false;
    }
    requestAnimationFrame(render);
  }
  render(0);status.hidden=true;
}
start().catch(error=>{
  console.error(error);
  status.textContent='三维模型未能加载。请用支持 WebGL 2 的浏览器打开，并启用硬件加速。';
});

