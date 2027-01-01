import {memo,useEffect,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {Crosshair,Focus,Pause,ShoppingCart,MoreHorizontal,RotateCw,Zap,ChartNoAxesColumn,ArrowUpRight,ArrowBigUp,ArrowBigUpDash,Layers,ChevronsUp,ChevronsDown} from 'lucide-react';
import type {Robot} from '../types';
import {balanceInfantry,lowersChassis,directFold,nextFold} from '../pilotHud';
import {runeOperator} from '../pilotRune';

type Drag={x:number;y:number;id:number};
type Pointer=PointerEvent<HTMLElement>;
function capture(e:Pointer){
  e.preventDefault();e.stopPropagation();
  if(document.pointerLockElement||!e.currentTarget.isConnected)return false;
  try{e.currentTarget.setPointerCapture(e.pointerId);return true;}
  catch(error){
    if(error instanceof DOMException&&['InvalidStateError','NotFoundError'].includes(error.name))return false;
    throw error;
  }
}
export function LookPad({look,label="滑动转动云台"}:{label?:string;look:(dx:number,dy:number)=>void}){
  const pointer=useRef<Drag|null>(null);
  const end=(e:Pointer)=>{if(pointer.current?.id===e.pointerId)pointer.current=null;};
  useEffect(()=>{
    const cancel=()=>{pointer.current=null;};
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',cancel);
    return()=>{window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel);};
  },[]);
  return <div className="touch-look" aria-label={label} onPointerDown={e=>{
    if(pointer.current)return;
    if(!capture(e))return;
    pointer.current={x:e.clientX,y:e.clientY,id:e.pointerId};
  }} onPointerMove={e=>{
    const last=pointer.current;
    if(!last||last.id!==e.pointerId)return;
    const dx=e.clientX-last.x,dy=e.clientY-last.y;
    last.x=e.clientX;last.y=e.clientY;
    look(dx,dy);
  }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>;
}

function key(code:string,down:boolean){
  window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
}
type ButtonProps={
  label:string;code?:string;children?:ReactNode;action?:(pressed:boolean)=>void;className?:string;
  tap?:()=>void;expanded?:boolean;pressed?:boolean;drag?:(dx:number,dy:number)=>void;
  slide?:TouchPilot['posture'];
};
const toggles=new Set(['KeyP','KeyE','KeyO','KeyH','KeyU','KeyR','KeyQ']);

export function Hold({label,code,action,children,className,tap,expanded,pressed,drag,slide}:ButtonProps){
  const held=useRef<Drag|null>(null),button=useRef<HTMLButtonElement>(null);
  const update=useRef(action);
  update.current=action;
  const discrete=!!tap||!!code&&toggles.has(code);
  const change=(pressed:boolean)=>{if(code)key(code,pressed);else update.current?.(pressed);};
  const click=()=>{if(tap)tap();else{change(true);change(false);}};
  function release(e?:Pointer,commit=false){
    const p=held.current;
    if(!p||e&&p.id!==e.pointerId)return;
    held.current=null;button.current?.classList.remove('pressed');
    if(slide)slide(commit?'end':'cancel',e);
    else if(!discrete)change(false);
    else if(commit&&e){
      const b=e.currentTarget.getBoundingClientRect();
      if(e.clientX>=b.left-8&&e.clientX<=b.right+8&&e.clientY>=b.top-8&&e.clientY<=b.bottom+8)click();
    }
  }
  useEffect(()=>{
    const cancel=()=>release();
    // A compatibility click can land on the newly opened menu's backdrop
    // after React removes the button on pointerup. Cancel it at the source.
    const node=button.current;
    const suppress=(e:TouchEvent)=>{if(e.cancelable)e.preventDefault();};
    node?.addEventListener('touchstart',suppress,{passive:false});
    if(slide)window.addEventListener('resize',cancel);
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',cancel);
    return()=>{cancel();node?.removeEventListener('touchstart',suppress);window.removeEventListener('resize',cancel);window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel);};
  },[code,discrete]);
  // WebView can omit compatibility clicks for non-primary fingers. Every
  // control owns its pointer until up or cancel, including single taps.
  return <button type="button" data-sound={discrete?undefined:'none'} ref={button} className={className}
    aria-pressed={pressed} aria-expanded={expanded} aria-label={label} onPointerDown={e=>{
      if(held.current||e.button!==0||!capture(e))return;
      held.current={id:e.pointerId,x:e.clientX,y:e.clientY};
      e.currentTarget.classList.add('pressed');
      if(slide)slide('start',e);
      else if(!discrete)change(true);
    }} onPointerMove={e=>{
      const p=held.current;
      if(!p||p.id!==e.pointerId)return;
      if(slide){slide('move',e);return;}
      if(!drag)return;
      const dx=e.clientX-p.x,dy=e.clientY-p.y;
      p.x=e.clientX;p.y=e.clientY;
      drag(dx,dy);
    }} onPointerUp={e=>release(e,true)} onPointerCancel={e=>release(e)} onLostPointerCapture={e=>release(e)}
    onClick={e=>{if(e.detail===0)click();}}>{children??label}</button>;
}

export type TouchPilot={
  posture:(phase:'start'|'move'|'end'|'cancel',event?:Pointer)=>void;
  toggleSpin:()=>void;toggleBoost:()=>void;toggleAssist:()=>void;look:(x:number,y:number)=>void;
  trigger:(button:number,pressed:boolean)=>void;move:(x:number,y:number)=>void;
  arm:(order:'pick'|'release'|'return'|'assembly')=>void;
};
export function Stick({move}:{move:TouchPilot['move']}){
  const pointer=useRef<(Drag&{radius:number})|null>(null),nub=useRef<HTMLSpanElement>(null);
  function change(e:Pointer){
    const p=pointer.current;
    if(!p||p.id!==e.pointerId)return;
    const x=e.clientX-p.x,y=e.clientY-p.y,r=p.radius;
    const length=Math.hypot(x,y),scale=Math.max(length,r);
    if(nub.current)nub.current.style.transform='translate('+x*r/scale+'px,'+y*r/scale+'px)';
    if(length<r*.13)move(0,0);else move(x/scale,-y/scale);
  }
  function reset(e?:Pointer){
    if(!pointer.current||e&&pointer.current.id!==e.pointerId)return;
    pointer.current=null;if(nub.current)nub.current.style.transform='';
    move(0,0);
  }
  useEffect(()=>{
    const cancel=()=>reset();
    window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',cancel);
    return()=>{cancel();window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel);};
  },[]);
  return <div className="touch-stick" aria-label="移动摇杆" onPointerDown={e=>{
    if(pointer.current)return;
    if(!capture(e))return;
    const box=e.currentTarget.getBoundingClientRect();
    // The centre and radius belong to this gesture. Reading layout after a HUD
    // mutation on every pointermove would synchronously flush style and layout.
    pointer.current={id:e.pointerId,x:box.left+box.width/2,y:box.top+box.height/2,radius:e.currentTarget.clientWidth*.35};change(e);
  }} onPointerMove={change} onPointerUp={reset} onPointerCancel={reset} onLostPointerCapture={reset}><span ref={nub}/></div>;
}

function foldLabel(robot:Robot){
  const slot=robot.model_slot;
  const lower=nextFold(robot,null);
  if(lower===null)return '调整中';
  if(slot===2776)return lower?'降台':'升台';
  if(lowersChassis(slot))return lower?'降姿':'复位';
  if(slot===2736||slot===2737||slot===2775)return lower?'折叠':'展开';
  return '折展';
}

type ControlProps={driveOnly?:boolean;league?:boolean;spinOn:boolean;boostOn:boolean;assistOn:boolean;standing:boolean;pilot:{current:TouchPilot|null};robot:Robot;legs:boolean;climb:boolean;dead:boolean;preparing:boolean;choosingPosture:boolean};
export function TouchControls({robot,...props}:ControlProps){
  // The driver callbacks are read through the live pilot ref. Changing pose,
  // heat and HP must not rebuild the stick, icons and pointer handlers.
  return <TouchPad {...props} balance={balanceInfantry(robot.model_slot)} role={robot.role}
    dualLauncher={!!robot.dual_launcher} dualCargo={!!robot.dual_cargo} launcher={robot.launcher}
    fold={directFold(robot)?foldLabel(robot):null} rune={runeOperator(robot)}/>;
}
const TouchPad=memo(function TouchPad({driveOnly,league,spinOn,boostOn,assistOn,standing,pilot,legs,climb,dead,preparing,choosingPosture,
  balance,role,dualLauncher,dualCargo,launcher,fold,rune}:Omit<ControlProps,'robot'>&{
    balance:boolean;role:Robot['role'];dualLauncher:boolean;dualCargo:boolean;
    launcher:Robot['launcher'];fold:string|null;rune:boolean
  }){
  const [extra,setExtra]=useState(false);
  const spin=<Hold className="touch-spin" label="自旋" pressed={spinOn} tap={()=>pilot.current?.toggleSpin()}><RotateCw size={21}/></Hold>;
  const heavy=role==='heavy',infantry=role==='infantry',sentry=role==='sentry';
  return <div className="touch-controls touch-drive" data-posture-open={choosingPosture} data-drive-only={driveOnly} onContextMenu={e=>e.preventDefault()}>
    {!dead&&!driveOnly&&<LookPad look={(x,y)=>pilot.current?.look(x,y)}/>}
    {!driveOnly&&<div className="touch-top">
      {!preparing&&<Hold label="战况" code="Tab"><ChartNoAxesColumn size={19}/></Hold>}
      <Hold label="暂停" code="KeyP"><Pause size={18}/></Hold>
    </div>}
    {!dead&&<>
      <Stick move={(x,y)=>pilot.current?.move(x,y)}/>
      <div className="touch-motion">
        <Hold label="加速" className="touch-boost" pressed={boostOn} tap={()=>pilot.current?.toggleBoost()}>
          <Zap size={20}/>
        </Hold>
        {driveOnly&&spin}
        {climb&&<Hold label="登阶" code="KeyX"><ArrowUpRight size={21}/></Hold>}
        {!driveOnly&&!preparing&&dualLauncher&&<Hold className="touch-stand" label={standing?'收起':'起身'} pressed={standing} code="KeyE">{standing?<ChevronsDown size={20}/>:<ChevronsUp size={20}/>}</Hold>}
        {legs&&<Hold label="跳跃" code="Space"><ArrowBigUp size={21}/></Hold>}
        {balance&&<Hold label="大跳" code="KeyZ"><ArrowBigUpDash size={22}/></Hold>}
      </div>
      {!driveOnly&&!preparing&&<>
        <div className="touch-fire">
          <Hold className="touch-assist" label="自瞄" pressed={assistOn} tap={()=>pilot.current?.toggleAssist()}>
            <Focus size={23}/>
          </Hold>
          <Hold className="touch-shoot" label="开火" drag={(dx,dy)=>pilot.current?.look(dx,dy)} action={down=>pilot.current?.trigger(0,down)}><Crosshair size={28}/></Hold>
        </div>
        <div className={'touch-tools'+(sentry&&!league?' sentry':'')}>
          {sentry&&!league&&<Hold label="姿态" className="touch-posture" expanded={choosingPosture}
            slide={(phase,event)=>pilot.current?.posture(phase,event)}><Layers size={20}/></Hold>}
          {spin}
          {heavy&&<>
            {!league&&<><Hold label="取矿" action={down=>pilot.current?.arm(down?'pick':'release')}/>
            <Hold label="装配" tap={()=>pilot.current?.arm('assembly')}/></>}
            {launcher==='installed'||launcher==='fitted'
              ?<Hold label="吊射" code="KeyR"/>:<Hold label="安装" code="KeyJ"/>}
          </>}
          {fold&&<Hold label={fold} code="KeyE"/>}
        </div>
        <div className="touch-supply">
          <Hold label="购弹" code="KeyO"><ShoppingCart size={19}/></Hold>
          {(!league||balance||heavy)&&<Hold label="更多操作" expanded={extra} tap={()=>setExtra(v=>!v)}><MoreHorizontal size={20}/></Hold>}
        </div>
        {extra&&<div className="touch-extra">
          {league&&heavy&&<Hold label="拆除" code="KeyI"/>}
          {!league&&<Hold label="远程补给" code="KeyH"/>}
          {!league&&(sentry||infantry)&&<Hold label="启动机关" code="KeyF"/>}
          {!league&&rune&&<Hold label="切换自瞄" code="KeyQ">切换目标类型</Hold>}
          {balance&&<Hold label="起跳线" code="KeyU"/>}
          {!league&&heavy&&dualCargo&&<Hold label="归还" tap={()=>pilot.current?.arm('return')}/>}
        </div>}
      </>}
    </>}
  </div>;
});

export function TouchHelp({air,mast,heavy,league,sentry}:{air:boolean;mast?:boolean;heavy:boolean;league?:boolean;sentry?:boolean}){
  return <div className="touch-help">
    {air?<><p>{mast?'滑动可让云台水平旋转 360°，点「四分屏」查看无人机图传。':'滑动转动云台，点「换侧」切换画面。'}</p><p>打开「指挥」，选择机号或全队，再点任务。下滑可切换地图、指挥哨兵或控制飞镖。点「飞镖架近景」查看落镖和发射，点「返回原视角」退出。</p></>:
      <><p>左手推摇杆移动，松手制动。右手滑动转向，按住「开火」也能拖动瞄准。</p><p>点「自瞄」进入待命，再点关闭。按住「开火」才追踪，松开后自由瞄准。</p><p className="touch-legend"><RotateCw/>小陀螺 <Zap/>加速 <Focus/>自瞄　点按开关，亮圈表示开启。</p><p className="touch-legend"><ChartNoAxesColumn/>战况 <ShoppingCart/>购弹 <MoreHorizontal/>更多 <Crosshair/>开火</p></>}
    {sentry&&!league&&<p>按住 <Layers size={16}/>「姿态」，滑向普通或强化姿态，松手确认。滑回轮盘中心松手取消。</p>}
    {heavy&&league&&<p>停在工作台前，按住「安装」，购弹后发射一枚 42 mm 弹丸完成定装。在工作台点「更多」里的「拆除」可拆下发射机构。</p>}
    {heavy&&!league&&<p>在己方矿区按住「取矿」，到装配区点「装配」选级，按提示操作并确认。关掉面板后再点「装配」可继续。在工位按住「安装」，装好后点「吊射」切换瞄具。双臂重装可在矿区点「更多」里的「归还」。发射机构解锁后，点「起身」保持展开，按住「开火」发射，点「收起」复位。</p>}
    <p>长按战况查看双方信息，点暂停可退出驾驶。</p>
  </div>;
}
