import {useEffect,useRef,useState} from 'react';
import {Check,ChevronLeft,Rocket,Target,X} from 'lucide-react';
import type {Frame,MatchEvent,TeamId} from './types';
import {dartTargets,isGuidedDart,type DartAction,type DartTarget} from './dartScene';
import {orderReceipt,postOrder} from './sentryOrders';

const phases={closed:'已关闭',opening:'开启中',open:'完全开启',closing:'关闭中',cooldown:'冷却中',disabled:'已停用'};
const choices=Object.entries(dartTargets) as [DartTarget,string][];
type Props={matchId:string;frame:Frame;events:MatchEvent[];paused:boolean;piloting:boolean;
  guide?:boolean;
  feedback?:Pick<import('./media').SoulAudio,'ui'>;
  station:{envelope:import('./sentryOrders').CommandEnvelope;team:TeamId;open:boolean;toggle:()=>void;locked:boolean;
    focusTarget:(i:number)=>void;back:()=>void;watching:boolean;watch:()=>void}};

export function DartCommander({matchId,frame,events,paused,piloting,station,feedback,guide}:Props){
  const {team}=station;
  const [target,setTarget]=useState<DartTarget>(guide?'fixed':'outpost');
  const [change,setChange]=useState<DartTarget|null>(null);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState<{id:string;start:number}|null>(null);
  const last=useRef(events.length);
  const d=frame.darts![team];
  const active=d.phase==='open';
  const openable=d.phase==='closed'&&d.credits>0&&d.remaining>0;
  const locked=!!pending||paused||piloting;
  const untilCredit=d.credits===0&&frame.time<240&&d.phase==='closed'&&d.remaining>0
    ?Math.ceil((frame.time<30?30:240)-frame.time):0;
  useEffect(()=>{
    if(!pending)return;
    const e=orderReceipt(events,pending.start,pending.id);
    if(e){setPending(null);setMessage(e.type==='commander_refused'?e.reason||'指令被拒绝':'已执行');}
  },[pending,events,frame.tick]);
  useEffect(()=>{
    for(let i=events.length-1;i>=last.current;i--){
      const e=events[i];
      if(e.team===team&&(e.type==='dart_hit'||e.type==='dart_miss')){
        setMessage(e.type==='dart_hit'?'命中 · 扣除 '+e.damage+' HP':'未命中 · '+e.reason);
        break;
      }
    }
    last.current=events.length;
  },[events,frame.tick,team]);
  useEffect(()=>{
    if(!message||pending)return;
    const clear=window.setTimeout(()=>setMessage(''),4000);
    return ()=>window.clearTimeout(clear);
  },[message,pending]);
  async function send(action:DartAction){
    if(locked)return;
    const id=crypto.getRandomValues(new Uint32Array(4)).join('-');
    setPending({id,start:events.length});setMessage('等待裁判结算');
    try{
      const reply=await postOrder({match_id:matchId,team,slot:8,request_id:id,action},station.envelope);
      if(reply.error||reply.result){
        setPending(null);setMessage(reply.error||reply.result?.reason||'已执行');
      }
    }catch{setPending(null);setMessage('回执未收到，请核对余弹与闸门状态');}
  }
  const armed=active&&d.remaining>0;
  const switchable=armed&&d.target==='outpost'&&d.can_switch;
  const draft=station.open&&switchable?change:null;
  useEffect(()=>{if(!station.open||!switchable)setChange(null);},[station.open,switchable]);
  const shown=d.phase==='closed'?target:d.target;
  const selected=draft??shown;
  const ready=!locked&&(openable||armed);
  const canSelect=(id:DartTarget)=>(!guide||id==='fixed')&&!locked&&d.remaining>0&&
    (d.phase==='closed'||(switchable&&id!=='outpost'));
  function select(id:DartTarget){
    if(!canSelect(id))return;
    station.focusTarget(choices.filter(([key])=>canSelect(key)).findIndex(([key])=>key===id));
    if(switchable)setChange(id);
    else setTarget(id);
  }
  function execute(keyboard=false){
    if(!ready)return;
    if(openable&&!station.open){
      if(keyboard)feedback?.ui('open');
      station.toggle();
      return;
    }
    if(keyboard&&(!armed||draft))feedback?.ui('confirm');
    if(openable)void send({dart_open:target});
    else if(draft)void send({dart_switch:draft});
    else void send({dart_fire:true});
    if(openable||draft||(station.watching&&station.open))station.toggle();
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.isComposing||paused||
        (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
      if(e.code==='KeyL'){
        e.preventDefault();
        execute(e.isTrusted);
      }else if(station.open&&['Digit1','Digit2','Digit3','Digit4','Digit5'].includes(e.code)){
        e.preventDefault();
        const id=choices[Number(e.code.slice(5))-1][0];
        if(canSelect(id)&&id!==selected&&e.isTrusted)feedback?.ui('select');
        select(id);
      }
    }
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });
  const timer=d.phase_left>0?Math.ceil(d.phase_left)+'s':untilCredit?untilCredit+'s':'';
  const action=!d.remaining?'已用完':draft?'确认改靶':armed?'发射飞镖':openable?(station.open?'确认开舱':'选择目标'):untilCredit?'开舱倒计时':phases[d.phase];
  const hint=!d.remaining?'本局飞镖已用完。':switchable?'已命中前哨站，本次可改选一次基地目标。':
    d.phase==='closed'?(openable?'确认后消耗一次机会，约 7 秒后可发射。':'开赛 30 秒和 4 分钟各获得一次开舱机会。'):
    d.phase==='opening'?'目标已锁定，等待舱门完全开启。':
    armed?(d.target==='outpost'?'命中前哨站后可改选一次基地目标。':'本次已锁定基地目标，不能再次改靶。'):
    d.phase==='cooldown'?'冷却结束后可使用剩余开舱机会。':phases[d.phase];
  return <>
    <aside className={`pilot-readout command-ordnance ${armed?'armed':''}`} aria-label="飞镖状态">
      <div><Rocket size={16}/><b>{dartTargets[shown]}</b><kbd>I</kbd></div>
      {switchable&&!station.open&&<span className="command-target">命中前哨站 · 按 I 改靶</span>}
      <div className="command-rounds">
        {[0,1,2,3].map(i=><i key={i} className={i<d.remaining?'loaded':''}/>)}<span>{d.remaining} 枚</span>
      </div>
      {station.watching&&!station.open&&!station.locked&&ready?
        <button className="command-lens-action" onClick={()=>execute()}><kbd>L</kbd>{action}<strong>{timer}</strong></button>:
        <div><kbd>L</kbd>{action}<strong>{timer}</strong></div>}
      {!station.watching&&!station.open&&d.phase!=='disabled'&&
        <button className="command-lens-action" onClick={station.watch}><kbd>K</kbd>飞镖架近景</button>}
      {message&&<output>{message}</output>}
    </aside>
    {station.open&&<section className="command-drawer command-darts" role="dialog" aria-label="飞镖目标">
      <header>
        <button onClick={station.back} aria-label="返回指挥菜单"><ChevronLeft size={18}/></button>
        <b>{openable?'确认飞镖目标':switchable?'改选基地目标':'飞镖控制'}</b><span>开舱机会 × {d.credits}</span>
        <button onClick={station.toggle} aria-label="关闭飞镖面板"><X size={17}/></button>
      </header>
      <div className="command-telemetry">
        <div>余弹<b>{d.remaining}</b></div><div>在途<b>{d.flights.length}</b></div>
        <div>命中<b>{d.hits}</b></div><div>舱门<b>{Math.round(d.gate*100)}%</b></div>
      </div>
      <progress aria-label="舱门开度" max={1} value={d.gate}/>
      <h3><Target size={14}/>{draft?'当前目标 · 前哨站':d.phase==='closed'?'选择目标':'本次目标'}<span>{isGuidedDart(selected)?'制导镖':'固定靶镖'} · 全程图传</span></h3>
      <div className="command-list">
        {choices.map(([id,label],i)=><button key={id} data-command aria-label={label} aria-pressed={selected===id}
          disabled={!canSelect(id)} onClick={()=>select(id)}>
          <kbd>{i+1}</kbd>{label}<span/>{selected===id&&<Check size={16}/>}
        </button>)}
      </div>
      <p>{hint}</p>
      {d.window>0&&<p>检测剩余 {d.window.toFixed(1)} s · {d.blocked_until>frame.time?'暂不检测':d.settled?'已静止':'移动中'}</p>}
      <button data-command data-sound={armed&&!draft?'none':'confirm'} className={armed&&!draft?'command-fire':'command-open'} disabled={!ready} onClick={()=>execute()}>
        <Rocket size={17}/>{action}{openable||draft?' · '+dartTargets[selected]:timer&&' '+timer}<kbd>L</kbd>
      </button>
      <footer role="status">{paused?'比赛已暂停':message||(station.locked?'滚轮选择　左键确认　右键收起':'按数字键选靶　·　Esc 收起')}</footer>
    </section>}
  </>;
}
