import {useLayoutEffect,useRef} from 'react';
import {ArrowRight,X} from 'lucide-react';
import {RMUL_MAP,SEASON_MAPS} from '../types';
import {tr} from './options';

const competitions=[
  {map:SEASON_MAPS['2027'],code:'RMUC',size:'5V5',title:()=>tr('超级对抗赛','超級對抗賽','University Championship','大学対抗戦')},
  {map:RMUL_MAP,code:'RMUL',size:'3V3',title:()=>tr('高校联盟赛','高校聯盟賽','University League','大学リーグ戦')},
];

export function CompetitionMenu({league,close,choose}:{league:boolean;close:()=>void;choose:(league:boolean)=>void}){
  const dialog=useRef<HTMLDialogElement>(null),initial=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    initial.current?.focus();
    return()=>el.close();
  },[]);
  function dismiss(){
    dialog.current!.close();
    close();
  }
  return <dialog className="bay-dialog" ref={dialog} aria-labelledby="competition-title"
    onCancel={event=>{event.preventDefault();dismiss();}} onClick={event=>{if(event.target===dialog.current)dismiss();}}>
    <div>
      <div className="bay-dialog-head">
        <div><div className="bay-overline"><i/>ROBOMASTER 2027</div>
          <h2 id="competition-title">{tr('选择比赛模式','選擇比賽模式','Choose a mode','試合形式を選択')}</h2></div>
        <button aria-label={tr('返回首页','返回首頁','Home','ホーム')} onClick={dismiss}><X size={19}/></button>
      </div>
      <div className="competition-options" onKeyDown={event=>{
        if(event.repeat&&event.key==='Enter')event.preventDefault();
        const first=event.key==='ArrowLeft'||event.key==='ArrowUp';
        if(!first&&event.key!=='ArrowRight'&&event.key!=='ArrowDown')return;
        event.preventDefault();
        event.currentTarget.querySelectorAll('button')[first?0:1].focus();
      }}>
        {competitions.map(({map,code,size,title})=>
          <button key={map} ref={league===(map===RMUL_MAP)?initial:undefined} data-sound="confirm"
            aria-label={code+' · '+size} aria-describedby={map} onClick={()=>choose(map===RMUL_MAP)}>
            <span>{code}<ArrowRight size={20}/></span>
            <strong>{size}</strong>
            <span id={map}>{title()}</span>
          </button>)}
      </div>
    </div>
  </dialog>;
}

export function CompetitionPicker({league,disabled,onChange}:{league:boolean;disabled:boolean;onChange:(league:boolean)=>void}){
  return <select className="competition-picker" aria-label={tr('比赛模式','比賽模式','Competition','試合形式')}
    disabled={disabled} value={league?RMUL_MAP:SEASON_MAPS['2027']} onChange={event=>onChange(event.target.value===RMUL_MAP)}>
    {competitions.map(({map,code,size})=><option key={map} value={map}>{code} · {size}</option>)}
  </select>;
}
