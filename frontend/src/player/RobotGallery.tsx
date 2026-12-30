import {GimbalPicker} from './GimbalPicker';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,ChevronLeft,ChevronRight} from 'lucide-react';
import type {TeamId} from '../types';
import {Backdrop} from './Identity';
import {Hangar} from './Hangar';
import {roleTitle,type Catalog,type Squad} from './formation';
import {robotNotes} from './robotNotes';
import {lineupPortrait} from './lineupPortrait';
import './robotGallery.css';

export function RobotGallery({catalog,squad,team,initial,close,choose,sound}:{
  catalog:Catalog;squad:Squad;team:TeamId;initial:number;close:()=>void;
  choose:(slot:number,id:number,skin:string)=>void;sound:(id:number)=>void;
}){
  const rules=catalog.seasons[catalog.default_season];
  const ids=useMemo(()=>Array.from(new Set(rules.slots.flatMap(slot=>
    rules.legal_models.filter(id=>catalog.models[id].role===rules.roles[slot])))),[catalog,rules]);
  const [id,setId]=useState(initial),base=catalog.models[id],index=ids.indexOf(id);
  const [variants,setVariants]=useState(squad.skins);
  const variantsForModel=catalog.builtin_skins?.filter(s=>s.base_model===id)??[];
  const skin=variantsForModel.find(s=>s.id===variants[id]);
  const model=useMemo(()=>skin?{...base,asset:skin.asset,focus:skin.id==='taurus-national'?'单大 Yaw 带动云台和后置电脑仓转动':base.focus}:base,[base,skin]);
  const [title,history,guide,source]=robotNotes[id];
  const positions=rules.slots.filter(s=>rules.roles[s]===model.role);
  function displaySlot(n:number){
    return rules.slots.find(s=>squad.lineup[s]===n)??rules.slots.find(s=>rules.roles[s]===catalog.models[n].role)!;
  }
  const selected=useRef<HTMLButtonElement>(null);
  useEffect(()=>{selected.current?.focus({preventScroll:true});},[]);
  function move(step:number){
    const next=ids[(index+step+ids.length)%ids.length];sound(next);setId(next);
  }
  useEffect(()=>{
    const reveal=()=>selected.current?.scrollIntoView({block:'nearest',inline:'nearest'});
    if(document.activeElement?.closest('.atlas nav'))selected.current?.focus({preventScroll:true});
    reveal();window.addEventListener('resize',reveal);
    return()=>window.removeEventListener('resize',reveal);
  },[id]);
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLInputElement)return;
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}
    };
    window.addEventListener('keydown',handler);
    return()=>window.removeEventListener('keydown',handler);
  });
  const specs=model.drone??model;
  return <div className="bay atlas">
    <Backdrop/>
    <header><button className="bay-back" onClick={close}><ArrowLeft size={16}/>返回首页</button>
      <h1>机体档案</h1><small>{rules.label}</small><b>{String(index+1).padStart(2,'0')} / {ids.length}</b>
    </header>
    <nav aria-label="全部机体">{ids.map((n,i)=>{
      const m=catalog.models[n];
      const art=lineupPortrait(team,displaySlot(n),catalog.builtin_skins?.find(s=>s.base_model===n&&s.id===variants[n])?.asset??m.asset);
      return <div key={n}>
        {(!i||catalog.models[ids[i-1]].role!==m.role)&&<h3>{roleTitle(m)}</h3>}
        <button ref={id===n?selected:undefined} aria-pressed={id===n} data-sound-model={n} onClick={()=>setId(n)}>
          <i aria-hidden style={art}/><span><small>{n}</small>{m.drone_count?robotNotes[n][0]:m.name}</span></button>
      </div>;
    })}</nav>
    <main>
      <Hangar wide gallery team={team} model={model} slot={displaySlot(id)} onInspect={()=>sound(id)}>
        <button aria-label="上一台机体" onClick={()=>move(-1)}><ChevronLeft/></button>
        <button aria-label="下一台机体" onClick={()=>move(1)}><ChevronRight/></button>
      </Hangar>
    </main>
    <aside key={id}>
      <div><h3>{roleTitle(model)}　/　{id}</h3><h2>{model.name}</h2>
        <strong>{title}</strong><p>{model.focus}</p>
        <GimbalPicker catalog={catalog} id={id} skin={skin?.id} choose={head=>setVariants({...variants,[id]:head})}/>
        <h3>赛事背景</h3><p>{history}</p>
        <a href={source[1]} target="_blank" rel="noopener noreferrer">{source[0]} <ArrowUpRight size={14}/></a>
        <h3>模型看点</h3><p>{guide}</p>
        <h3>游戏参数{model.drone?' · 单架':''}</h3>
        <dl>{[['质量',specs.mass_kg.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false}),'kg'],['电量',specs.battery_wh,'Wh'],['参考速度',specs.speed_reference_mps,'m/s']].map(([name,n,unit])=>
          <div key={name}><dt>{name}</dt><dd>{n} <small>{unit}</small></dd></div>)}</dl>
        <small>动作仅作机构示意，实际表现以对局为准。</small>
      </div>
      <footer>{positions.map(s=><button key={s} disabled={squad.modes[s]==='off'} onClick={()=>choose(s,id,skin?.id??'')}>
        {squad.modes[s]==='off'?s+' 号不上场':'选用至 '+s+' 号'}</button>)}</footer>
    </aside>
  </div>;
}
