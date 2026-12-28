import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,ChevronLeft,ChevronRight,Pause,Play,RotateCcw} from 'lucide-react';
import type {TeamId} from '../types';
import {useReducedMotion} from '../RobotPreview';
import {Backdrop} from './Identity';
import {Hangar} from './Hangar';
import {roleTitle,THREE_GIMBAL,type Catalog,type Squad} from './formation';
import {robotNotes} from './robotNotes';
import {advance,clipsFor,type ShowClock} from './showMotion';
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
  const model=useMemo(()=>skin?{...base,asset:skin.asset}:base,[base,skin]);
  const [title,history,guide,source]=robotNotes[id];
  const positions=rules.slots.filter(s=>rules.roles[s]===model.role);
  const slot=positions.find(s=>squad.lineup[s]===id)??positions[0];
  const reduced=useReducedMotion(),scrub=useRef<HTMLInputElement>(null),status=useRef<HTMLSpanElement>(null);
  const zoomReadout=useRef<HTMLButtonElement>(null);
  const selected=useRef<HTMLButtonElement>(null);
  const clock=useMemo<ShowClock>(()=>({
    zoom:1,clips:clipsFor(model),selected:-1,playing:!reduced,speed:1,elapsed:0,current:0,phase:0,duration:0,action:'',
    report(c){
      const zoom=Math.round(c.zoom*100)+'%';
      if(zoomReadout.current&&zoomReadout.current.textContent!==zoom)zoomReadout.current.textContent=zoom;
      if(scrub.current)scrub.current.value=String(c.elapsed/c.duration*1000);
      const text=c.action+'　'+c.elapsed.toFixed(1)+' / '+c.duration.toFixed(1)+' s';
      if(status.current&&status.current.textContent!==text)status.current.textContent=text;
    },
  }),[model,reduced]);
  const [,refresh]=useState(0);
  function change(patch:Partial<ShowClock>){
    Object.assign(clock,patch);
    advance(clock,0);
    refresh(n=>n+1);
    clock.invalidate?.();
  }
  function move(step:number){
    const next=ids[(index+step+ids.length)%ids.length];sound(next);setId(next);
  }
  useEffect(()=>{
    const reveal=()=>selected.current?.scrollIntoView({block:'nearest',inline:'nearest'});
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
      return <div key={n}>
        {(!i||catalog.models[ids[i-1]].role!==m.role)&&<h3>{roleTitle(m)}</h3>}
        <button ref={id===n?selected:undefined} aria-pressed={id===n} data-sound-model={n} onClick={()=>setId(n)}>
          <small>{n}</small>{m.drone_count?robotNotes[n][0]:m.name}</button>
      </div>;
    })}</nav>
    <main>
      <section className="atlas-view">
        <Hangar wide clock={clock} team={team} model={model} slot={slot} onInspect={()=>sound(id)}/>
        <button aria-label="上一台机体" onClick={()=>move(-1)}><ChevronLeft/></button>
        <button aria-label="下一台机体" onClick={()=>move(1)}><ChevronRight/></button>
        <div className="atlas-zoom">
          <button aria-label="缩小" onClick={()=>change({zoom:Math.max(.7,clock.zoom-.2)})}>−</button>
          <button ref={zoomReadout} aria-label="还原大小" onClick={()=>change({zoom:1,focusY:0,detail:undefined})}>{Math.round(clock.zoom*100)+'%'}</button>
          <button aria-label="放大" onClick={()=>change({zoom:Math.min(3,clock.zoom+.2)})}>＋</button>
        </div>
        <small>双击零件看特写　·　左右旋转　·　上下移镜</small>
      </section>
      <section className="atlas-play">
        <div><h3>动作演示</h3><span ref={status}/></div>
        <div><button aria-label={clock.playing?'暂停':'播放'} onClick={()=>change({playing:!clock.playing})}>{clock.playing?<Pause/>:<Play/>}</button>
          <button aria-label="从头播放" onClick={()=>change({elapsed:0,playing:true})}><RotateCcw/></button>
          <input ref={scrub} aria-label="动作进度" type="range" min="0" max="1000" defaultValue="0" onInput={e=>change({elapsed:Number(e.currentTarget.value)*clock.duration/1000,playing:false})}/>
          <button onClick={()=>change({speed:clock.speed===1?.5:1})}>{clock.speed}×</button>
        </div>
        <div>{['全部连播',...clock.clips.map(c=>c.label)].map((label,i)=>
          <button key={label} aria-pressed={clock.selected===i-1} onClick={()=>change({selected:i-1,elapsed:0,playing:true})}>{label}</button>)}</div>
      </section>
    </main>
    <aside key={id}>
      <div><h3>{roleTitle(model)}　/　{id}</h3><h2>{model.name}</h2>
        <strong>{title}</strong><p>{model.focus}</p>
        {(id===2771||id===305)&&<div className="atlas-options">
          {id===305&&<button aria-pressed={!skin} onClick={()=>setVariants({...variants,[id]:''})}>默认外观</button>}
          {variantsForModel.map(s=><button key={s.id} aria-pressed={skin?.id===s.id||(!skin&&id===2771&&s.id==='dogleg')}
            onClick={()=>setVariants({...variants,[id]:s.id})}>{id===305?'平衡 CAD':s.id===THREE_GIMBAL?'三摩擦':'二摩擦'}</button>)}
        </div>}
        <h3>赛事背景</h3><p>{history}</p>
        <a href={source[1]} target="_blank" rel="noopener noreferrer">{source[0]} <ArrowUpRight size={14}/></a>
        <h3>模型看点</h3><p>{guide}</p>
        <h3>游戏参数{model.drone?' · 单架':''}</h3>
        <dl>{[['质量',specs.mass_kg,'kg'],['电量',specs.battery_wh,'Wh'],['参考速度',specs.speed_reference_mps,'m/s']].map(([name,n,unit])=>
          <div key={name}><dt>{name}</dt><dd>{n} <small>{unit}</small></dd></div>)}</dl>
        <small>动作仅作机构示意，实际表现以对局为准。</small>
      </div>
      <footer>{positions.map(s=><button key={s} disabled={squad.modes[s]==='off'} onClick={()=>choose(s,id,skin?.id??'')}>
        {squad.modes[s]==='off'?s+' 号不上场':'选用至 '+s+' 号'}</button>)}</footer>
    </aside>
  </div>;
}
