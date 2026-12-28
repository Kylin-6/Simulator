import {Vector3,MeshStandardMaterial,Scene,Mesh,HemisphereLight,DirectionalLight} from 'three'
import {colors,annotated,references} from './references.mjs'

const kind=new Map(Object.entries({
  FeedBase:'feed',FeedUpper:'feed',FeedSpine:'feed',FeedBridge:'feed',
  GunPitch:'head',UwbTray:'head',ElevationLink:'link',PitchSupport:'link',PitchTie:'link',
  TaurusLiftMotor:'link',TaurusPitchMotor:'head',TaurusPitchOutput:'head',
  TaurusUpperPlug:'link',TaurusLowerPlug:'link',
  UwbCoupler:'link',LevelCarrier:'link',Turret:'deck',SmallYaw:'deck',LiftTable:'deck',
  AftBay:'deck',Radar:'deck'
}))
const styles=Object.fromEntries(Object.entries(colors).map(([key,c])=>[key,
  new MeshStandardMaterial({color:c,roughness:.56,metalness:.24,emissive:c,emissiveIntensity:.11})
]))
const originals=new WeakMap()
export function highlight(root,on){
  root.traverse(o=>{
    if(!o.isMesh)return
    if(!originals.has(o))originals.set(o,o.material)
    let k
    for(let p=o.parent;p&&!k;p=p.parent)k=kind.get(p.name)
    o.material=on&&k?styles[k]:originals.get(o)
  })
}

// In the review sheet and the trial, show the drives behind the side plates.
// A normal draw must keep the exact same materials and depth behaviour.
const driveColors=new Map(Object.entries({
  WheelbaseLink:colors.link,FrontLinkPin:colors.link,LiftScrew:colors.link,RearLiftScrew:colors.link,
  BridgeR:colors.head,BridgeL:colors.head,LiftNut:colors.head,RearLiftNut:colors.head,
  ForwardGuideRightGuide:colors.head,AftGuideRightGuide:colors.head,
  ForwardGuideLeftGuide:colors.head,AftGuideLeftGuide:colors.head,
  TaurusLiftMotor:0x9b5930,TaurusLiftCrank:colors.link,TaurusLiftRod:colors.link,
  TaurusPitchMotor:0x1a758e,TaurusPitchCrank:colors.head,TaurusPitchOutput:colors.head
}).map(([key,c])=>[key,new MeshStandardMaterial({color:c,roughness:.65,metalness:.14,emissive:c,emissiveIntensity:.2})]))
const ghostArm=new MeshStandardMaterial({color:0xf1c283,transparent:true,opacity:.26,depthWrite:false})
const layers=new WeakMap()
function driveLayers(root){
  const pairs=[]
  const layer=new Scene(),arms=new Scene(),key=new DirectionalLight(0xfff7f0,2.3)
  key.position.set(2,4,1)
  layer.add(key,new HemisphereLight(0xf9faff,0x908cc4,1.65))
  arms.add(key.clone(),new HemisphereLight(0xf9faff,0x908cc4,1.65))
  root.traverse(o=>{
    if(!o.isMesh||!o.visible)return
    let tint=o.parent.name==='ElevationLink'?ghostArm:null
    for(let p=o.parent;p&&!tint;p=p.parent)tint=driveColors.get(p.name)
    if(!tint)return
    const part=new Mesh(o.geometry,tint)
    part.matrixAutoUpdate=false
    pairs.push([part,o])
    if(tint===ghostArm)arms.add(part)
    else layer.add(part)
  })
  const result={arms,layer,pairs}
  layers.set(root,result)
  return result
}
export function showDrives(root,{cam,ren}){
  const {arms,layer,pairs}=layers.get(root)??driveLayers(root)
  for(const [part,source] of pairs){
    part.matrix.copy(source.matrixWorld)
    part.matrixWorldNeedsUpdate=true
  }
  const prev=ren.autoClear
  ren.autoClear=false
  try{
    ren.clearDepth();ren.render(arms,cam)
    ren.clearDepth();ren.render(layer,cam)
  }finally{ren.autoClear=prev}
}

export function driveFocus(car,view){
  if(car.model.slot===2776){
    view.focus=pt(car.rig.root.getObjectByName('Chassis')).add(new Vector3(0,.032,0))
    return
  }
  const joint=car.rig.root.getObjectByName('ElevationLink')
  view.focus=pt(joint).lerp(pt(car.head),.55)
}

export function referenceSheet(slot,imgs){
  const entries=references[slot]
  if(!entries)return ''
  return entries.filter(it=>imgs[it.file]).map(it=>{
    const picture=annotated({...it,src:imgs[it.file]})
    return '<figure><div>'+picture+'</div><figcaption>'+it.caption+'</figcaption><p>'+it.note+'</p></figure>'
  }).join('')
}

const vector=new Vector3(),up=new Vector3(0,1,0)
const pt=(o,h=0)=>o.getWorldPosition(new Vector3()).addScaledVector(up,h)
export function frontFocus(car,view){
  const dir=vector.set(1,0,0).transformDirection(car.head.matrixWorld)
  view.az=Math.atan2(dir.x,dir.z)
  view.el=Math.asin(dir.y)
  view.focus=pt(car.rig.root.getObjectByName('Bore'))
}
export function labels(canvas,camera,car,front,marked){
  if(!front&&!marked){canvas.hidden=true;return}
  canvas.hidden=false
  const ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio)
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
  const small=w<650||h<590
  const get=n=>car.rig.root.getObjectByName(n)
  const project=v=>{v.project(camera);return [(v.x+1)*w*.5,(1-v.y)*h*.5]}
  const line=(x,y,u,v,c)=>{
    ctx.strokeStyle=c;ctx.lineWidth=1.6
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()
  }
  const dot=(x,y,c)=>{
    ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();ctx.strokeStyle='#151122';ctx.stroke()
  }
  const tag=(x,y,name,c)=>{
    ctx.font='600 '+(small?'12px':'15px')+' "Segoe UI","Microsoft YaHei",sans-serif'
    const half=ctx.measureText(name).width/2+(small?8:14),dy=small?12:16
    x=Math.min(w-half-6,Math.max(half+6,x))
    ctx.textBaseline='middle';ctx.textAlign='center'
    ctx.beginPath();ctx.roundRect(x-half,y-dy,2*half,dy*2,7)
    ctx.fillStyle='#120e21f5';ctx.strokeStyle=c;ctx.lineWidth=1;ctx.fill();ctx.stroke()
    ctx.fillStyle='#fff';ctx.fillText(name,x,y)
  }
  if(front){
    const marks=[['VT03Upright','正置 VT03'],['VT03Inverted','倒置 VT03'],['Bore','枪口'],['AimCamera','自瞄相机']].filter(([n])=>get(n))
      .sort(([a],[b])=>get(b).position.z-get(a).position.z)
    for(const [i,[n,title]] of marks.entries()){
      const [x,y]=project(pt(get(n)))
      const bx=w/2+(i-(marks.length-1)/2)*Math.min(w*.27,Math.max(138,h*.27))
      const by=Math.max(h*.275,y-h*.185)
      const c=n==='Bore'?'#ffc35f':'#75e8ff'
      const start=y-Math.min(40,h*.047,w*.042)
      line(x,start,bx,by+10,c);dot(x,start,c)
      tag(bx,by,title,c)
    }
  }else if(!car.drive){
    const major=get('Turret'),minor=get('SmallYaw')
    const bit=get('LiftTable')
    const items=bit?[[bit,'升降台',-.022],[get('FeedUpper'),'鹅颈',0]]
      :minor?[[major,'大 Yaw',.058],[minor,'小 Yaw',.065]]
      :[[major,get('AftBay')?'大 Yaw':'偏航座',.06],[get('GunPitch'),'上俯仰',0]]
    const anchors=items.map(([o,title,dy])=>[...project(pt(o,dy)),title]).sort((a,b)=>a[0]-b[0])
    for(const [i,[x,y,title]] of anchors.entries()){
      const bx=w/2+(i?1:-1)*Math.min(.35*w,h*.49)
      const by=Math.min(.68*h,Math.max(.37*h,y-40))
      const c=title==='上俯仰'?colors.head:title==='鹅颈'?colors.feed:colors.deck
      line(x,y,bx,by,c);dot(x,y,c);tag(bx,by,title,c)
    }
  }
}
