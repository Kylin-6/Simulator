import {tr} from './options';
import {MenuBar} from './MenuBar';
import {GimbalPicker} from './GimbalPicker';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,ChevronLeft,ChevronRight} from 'lucide-react';
import type {TeamId} from '../types';
import {PrivateStage} from './PrivateBay';
import {exportRig,useGarage,type StoredRig} from './garage';
import {buttonLabel,keyGroups,motionLabel} from './privateRig';
import {Hangar} from './Hangar';
import {roleTitle,type Catalog,type Squad} from './formation';
import {robotNotes} from './robotNotes';
import {lineupPortrait} from './lineupPortrait';
import './robotGallery.css';

export function RobotGallery({catalog,squad,team,initial,initialSkin,initialRig,close,choose,sound,drive,pending,error}:{
  initialSkin?:string;initialRig?:StoredRig;drive:(rig:StoredRig)=>void;pending:boolean;error:string;
  catalog:Catalog;squad:Squad;team:TeamId;initial:number;close:()=>void;
  choose:(slot:number,id:number,skin:string,rig?:StoredRig)=>void;sound:(id:number)=>void;
}){
  const rules=catalog.seasons[catalog.default_season];
  const ids=useMemo(()=>Array.from(new Set(rules.slots.flatMap(slot=>
    rules.legal_models.filter(id=>catalog.models[id].role===rules.roles[slot])))),[catalog,rules]);
  const {stored}=useGarage();
  const garage=stored.filter(r=>ids.includes(r.baseModel));
  const [name,setName]=useState(initialRig?.name);
  const [stock,setStock]=useState(initial);
  const rig=garage.find(r=>r.name===name),id=rig?.baseModel??stock,base=catalog.models[id];
  const index=rig?garage.indexOf(rig):garage.length+ids.indexOf(id),count=garage.length+ids.length;
  const [variants,setVariants]=useState(initialSkin===undefined?squad.skins:{...squad.skins,[initial]:initialSkin});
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
    const at=(index+step+count)%count,next=garage[at];
    setName(next?.name);
    if(!next)setStock(ids[at-garage.length]);
    sound(next?.baseModel??ids[at-garage.length]);
  }
  useEffect(()=>{
    const reveal=()=>selected.current?.scrollIntoView({block:'nearest',inline:'nearest'});
    if(document.activeElement?.closest('.atlas nav'))selected.current?.focus({preventScroll:true});
    reveal();window.addEventListener('resize',reveal);
    return()=>window.removeEventListener('resize',reveal);
  },[id,name,garage.length]);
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
    <MenuBar className="atlas-bar" title={tr('车库','車庫','Garage','ガレージ')} back={close}>
      <small>{rules.label}</small><b>{String(index+1).padStart(2,'0')} / {count}</b>
    </MenuBar>
    <nav aria-label="全部机体">
      {!!garage.length&&<h3>私人</h3>}
      {garage.map(r=><div key={r.name}>
        <button ref={rig===r?selected:undefined} aria-pressed={rig===r} data-private={r.name} onClick={()=>setName(r.name)}>
          <span><small>私人 · {r.baseModel}</small>{r.name}</span>
        </button>
      </div>)}
      {ids.map((n,i)=>{
      const m=catalog.models[n];
      const art=lineupPortrait(team,displaySlot(n),catalog.builtin_skins?.find(s=>s.base_model===n&&s.id===variants[n])?.asset??m.asset);
      return <div key={n}>
        {(!i||catalog.models[ids[i-1]].role!==m.role)&&<h3>{roleTitle(m)}</h3>}
        <button ref={!rig&&id===n?selected:undefined} aria-pressed={!rig&&id===n} data-sound-model={n} onClick={()=>{setStock(n);setName(undefined);}}>
          <i aria-hidden style={art}/><span><small>{n}</small>{m.drone_count?robotNotes[n][0]:m.name}</span></button>
      </div>;
    })}</nav>
    <main>
      {rig?<div className="atlas-view">
        <PrivateStage rig={rig}/>
        <button aria-label="上一台机体" onClick={()=>move(-1)}><ChevronLeft/></button>
        <button aria-label="下一台机体" onClick={()=>move(1)}><ChevronRight/></button>
      </div>:<Hangar wide gallery team={team} model={model} slot={displaySlot(id)} onInspect={()=>sound(id)}>
        <button aria-label="上一台机体" onClick={()=>move(-1)}><ChevronLeft/></button>
        <button aria-label="下一台机体" onClick={()=>move(1)}><ChevronRight/></button>
      </Hangar>}
    </main>
    <aside key={id}>
      {rig?<div>
        <h3>私人　/　{roleTitle(model)}</h3><h2>{rig.name}</h2>
        <strong>基础机型 · {model.name}</strong><p>驾驶、碰撞和图传沿用基础机型，四面装甲按导入位置判定。</p>
        <button className="rig-drive" disabled={pending} onClick={()=>drive(rig)}>{pending?'正在进入场地…':'试驾'}</button>
        {error&&<p role="alert">{error}</p>}
        <p>单机试驾，场内有一台静止对手。退出后返回车库。</p>
        <button className="rig-export" onClick={()=>exportRig(rig)}>导出 .soulrig</button>
        <p>在其他设备或端口开私人房时，可在机型列表中选择此文件。</p>
        <h3>动作与按键</h3>
        {rig.motions?.map(m=><p key={m.key}>{motionLabel(m.key)} · {m.name}</p>)}
        {keyGroups(rig).map((group,i)=>group.size>0&&<p key={i}>第 {i+1} 组　{[...group].map(([k,list])=>buttonLabel(k)+' → '+list.join(' + ')).join('　')}</p>)}
        <p>共 {rig.links.filter(l=>l.joint.kind!=='fixed').length} 个可动关节。可在主菜单「导入机体」打开机体继续编辑。</p>
      </div>:<div><h3>{roleTitle(model)}　/　{id}</h3><h2>{model.name}</h2>
        <strong>{title}</strong><p>{model.focus}</p>
        <GimbalPicker catalog={catalog} id={id} skin={skin?.id} choose={head=>setVariants({...variants,[id]:head})}/>
        <h3>赛事背景</h3><p>{history}</p>
        <a href={source[1]} target="_blank" rel="noopener noreferrer">{source[0]} <ArrowUpRight size={14}/></a>
        <h3>模型看点</h3><p>{guide}</p>
        <h3>游戏参数{model.drone?' · 单架':''}</h3>
        <dl>{[['质量',specs.mass_kg.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false}),'kg'],['电量',specs.battery_wh,'Wh'],['参考速度',specs.speed_reference_mps,'m/s']].map(([name,n,unit])=>
          <div key={name}><dt>{name}</dt><dd>{n} <small>{unit}</small></dd></div>)}</dl>
        <small>动作仅作机构示意，实际表现以对局为准。</small>
      </div>}
      <footer>{positions.map(s=><button key={s} disabled={pending||squad.modes[s]==='off'} onClick={()=>choose(s,id,skin?.id??'',rig)}>
        {squad.modes[s]==='off'?s+' 号不上场':'选用至 '+s+' 号'}</button>)}</footer>
    </aside>
  </div>;
}
