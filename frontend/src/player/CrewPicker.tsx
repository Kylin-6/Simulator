import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,SlidersHorizontal,UserRound,X} from 'lucide-react';
import {characters,type Crew} from './crew';
import {characterName,CrewArt} from './CrewArt';
import {tr} from './options';
import {Mark,Orbit} from './Identity';
import './crew.css';

type Props={crew:Crew;apply:(crew:Crew)=>void;disabled?:boolean;onOpen?:(open:boolean)=>void};

export function CrewPicker({crew,apply,disabled,onOpen}:Props){
  const [open,setOpen]=useState(false);
  const change=(visible:boolean)=>{setOpen(visible);onOpen?.(visible);};
  const title=tr('角色形象','角色形象','Characters','キャラクター');
  return <>
    <button title={title+' · '+characterName(crew.operator)} aria-label={title} disabled={disabled}
      aria-haspopup="dialog" onClick={()=>change(true)}><UserRound size={19}/><span>{title}</span></button>
    {open&&createPortal(<PickerDialog title={title} crew={crew} disabled={disabled} close={()=>change(false)} apply={apply}/>,document.body)}
  </>;
}

function PickerDialog({title,crew,disabled,apply,close}:Props&{title:string;close:()=>void}){
  const modal=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(crew);
  const [role,setRole]=useState<'operator'|'developer'>('operator');
  const [custom,setCustom]=useState(false);
  useEffect(()=>{
    const el=modal.current!,previous=document.activeElement;
    el.showModal();
    return()=>{el.close();if(previous instanceof HTMLElement)previous.focus({preventScroll:true});};
  },[]);
  const selected=draft[role];
  const roles={operator:tr('操作手','操作手','Operator','操縦手'),developer:tr('研发代表','研發代表','Developer','開発担当')};
  const empty=tr('保留剪影','保留剪影','Silhouette','シルエット');
  return <dialog className="crew-dialog" ref={modal} aria-label={title} onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{if(e.target===modal.current)close();}}>
    <div className="crew-layout">
      <section className="crew-stage" aria-label={roles[role]}>
        <Orbit/>
        <div className="crew-edition"><Mark/> ARTINX　 /　 MVP</div>
        <div className="crew-hero" key={role+selected}>
          {selected?<CrewArt character={selected}/>:<UserRound size="50%" strokeWidth={.6}/>}
        </div>
        <div className="crew-sign" aria-live="polite"><small>{roles[role]}</small>
          <strong>{selected?characterName(selected):empty}</strong></div>
      </section>
      <section className="crew-controls">
        <header><h2>{title}</h2><button aria-label={tr('关闭','關閉','Close','閉じる')} onClick={close}><X size={22}/></button></header>
        <div className="crew-roles">
          {(['operator','developer'] as const).map(key=>{
            const id=draft[key];
            return <button key={key} aria-pressed={role===key} onClick={()=>setRole(key)}>
              {roles[key]}<small>{id?characterName(id):empty}</small></button>;
          })}
        </div>
        <div className="crew-choice">
          {characters.map((id,index)=><button key={id} aria-pressed={selected===id} aria-label={characterName(id)}
            onClick={()=>setDraft({...draft,[role]:id})}>
            <div className="crew-tile"><CrewArt character={id}/></div>
            <span><small>0{index+1}</small>{characterName(id)}</span>{selected===id&&<Check size={19}/>}
          </button>)}
        </div>
        <div className="crew-note">
          {role==='operator'?tr('你的机位获得 MVP 时，操作手席展示这个形象。','你的機位獲得 MVP 時，操作手席展示這個形象。','This portrait appears when your seat earns MVP.','自分の機体が MVP になると、この姿で表示されます。'):
            <>{tr('搭档仅用于展示，不对应真实队员。','搭檔僅用於展示，不對應真實隊員。','A display partner only, unrelated to player identity.','実在のメンバーとは関係のない演出用の姿です。')}
              <button onClick={()=>setDraft({...draft,developer:undefined})} aria-pressed={!selected}>{empty}</button></>}
        </div>
        <button className="crew-custom" aria-expanded={custom} onClick={()=>setCustom(!custom)}>
          <SlidersHorizontal size={17}/>{tr('自定义形象','自訂形象','Customize','カスタマイズ')}
          <small>{tr('暂未开放','暫未開放','Unavailable','未開放')}</small>
        </button>
        {custom&&<div className="crew-note">{tr('这里预留给捏脸和服装编辑。目前可分别选择两席的预设形象。','這裡預留給捏臉和服裝編輯。目前可分別選擇兩席的預設形象。','Face and outfit editing is reserved for later. Choose a preset for each seat.','顔や衣装の編集は未開放です。今は各席のプリセットを選べます。')}</div>}
        <button className="crew-save" disabled={disabled} onClick={()=>{apply(draft);close();}}><Check size={18}/>{tr('应用形象','套用形象','Apply','適用')}</button>
      </section>
    </div>
  </dialog>;
}
