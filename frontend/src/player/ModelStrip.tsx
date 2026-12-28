import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Check,ChevronDown,ChevronLeft,ChevronRight,Layers} from 'lucide-react';
import {robotImage} from '../thumbnails';
import type {RobotHardware,TeamId} from '../types';
import {roleTitle,type Catalog,type Squad} from './formation';
import {tr} from './options';
import atlas from './lineupArt.json';
import sheet from './lineupArt.webp';

type Portrait={asset:string;team:TeamId;slot:number};
export function UnitArt(props:Portrait){
  const {asset,team,slot}=props;
  const {columns,rows,keys}=atlas,index=keys.indexOf([team,slot,asset].join('|'));
  return <div className="bay-art" aria-hidden>
    {index<0?<CustomArt key={asset} {...props}/>:<i style={{
      backgroundImage:'url('+sheet+')',backgroundSize:columns*100+'% '+rows*100+'%',
      backgroundPosition:(index%columns)*100/(columns-1)+'% '+Math.floor(index/columns)*100/(rows-1)+'%',
    }}/>}
  </div>;
}

// Only a new model or a player-supplied appearance needs a live card render.
function CustomArt({asset,team,slot}:Portrait){
  const [src,setSrc]=useState<string>();
  useEffect(()=>{
    let current=true;
    robotImage(asset,team,'card',slot).then(url=>{if(current)setSrc(url);}).catch(()=>{});
    return()=>{current=false;};
  },[asset,team,slot]);
  return src?<img src={src} alt="" draggable={false}/>:null;
}

export function portraitAsset(catalog:Catalog,squad:Squad,item:RobotHardware){
  return catalog.skins.find(s=>s.base_model===item.slot&&s.id===squad.skins[item.slot])?.asset??item.asset;
}

export type BrowseProps={
  preview?:number;setPreview:(id?:number)=>void;sound:(id:number)=>void;pending:boolean;
};
type Props=BrowseProps&{
  team:TeamId;slot:number;catalog:Catalog;squad:Squad;variants:RobotHardware[];
  choose:(id:number)=>void;stepSeat:(direction:number)=>void;
};
export function ModelStrip({team,slot,catalog,squad,variants,choose,stepSeat,preview,setPreview,sound,pending}:Props){
  const current=squad.lineup[slot],index=variants.findIndex(item=>item.slot===current);
  const model=catalog.models[current],command=model.role==='aerial',count=variants.length;
  const label=command?tr('无人机库','無人機庫','Hangar','格納庫'):tr('可选型号','可選型號','Models','機種');
  const caption=(item:RobotHardware)=>item.name+(command?' · '+item.drone_count+tr(' 架',' 架',' UAVs',' 機'):'');
  const next=(step:number)=>variants[((index+step)%count+count)%count].slot;
  const hoverTimer=useRef<number>(undefined);
  const wheel=useRef({amount:0,at:0,last:0});
  const swipe=useRef<{x:number;id:number;step:number;width:number}>(undefined);
  const moved=useRef(false);
  function clear(){
    clearTimeout(hoverTimer.current);
    setPreview(undefined);
  }
  function select(id:number,play=false){
    clear();
    if(pending||current===id)return;
    if(play)sound(id);
    choose(id);
  }
  useEffect(()=>{
    if(pending)clear();
    window.addEventListener('blur',clear);
    return()=>{clearTimeout(hoverTimer.current);window.removeEventListener('blur',clear);};
  },[pending]);
  useEffect(()=>{
    if(pending)return;
    const key=(e:KeyboardEvent)=>{
      if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||e.isComposing||e.defaultPrevented||
         (e.target instanceof Element&&e.target.closest('select,input,textarea,[contenteditable]')))return;
      const horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight';
      if(!horizontal&&e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
      e.preventDefault();
      const step=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
      if(horizontal){
        const id=next(step);
        select(id,e.isTrusted&&!e.repeat);
        if(e.target instanceof HTMLElement&&e.target.closest('.bay-models')){
          e.target.closest('.bay-models')?.querySelector<HTMLButtonElement>('[data-model="'+id+'"]')?.focus({preventScroll:true});
        }
      }else if(!e.repeat)stepSeat(step);
    };
    const scroll=(e:WheelEvent)=>{
      if(e.ctrlKey||e.metaKey||e.altKey||!(e.target instanceof Element)||
        !e.target.closest('.bay-prepare .bay-stage,.bay-picker')||count<2)return;
      e.preventDefault();
      const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
      const state=wheel.current,now=performance.now();
      if(now-state.at>160||delta*state.amount<0)state.amount=0;
      state.at=now;
      state.amount+=e.deltaMode?delta*40:delta;
      if(Math.abs(state.amount)<36||now-state.last<95)return;
      select(next(Math.sign(state.amount)),e.isTrusted);
      state.last=now;state.amount=0;
    };
    window.addEventListener('keydown',key);
    window.addEventListener('wheel',scroll,{passive:false});
    return()=>{window.removeEventListener('keydown',key);window.removeEventListener('wheel',scroll);};
  });
  function hover(e:PointerEvent,id:number){
    if(pending||e.pointerType!=='mouse'||e.buttons!==0||swipe.current)return;
    moved.current=false;
    clearTimeout(hoverTimer.current);
    if(id===current){clear();return;}
    hoverTimer.current=window.setTimeout(()=>setPreview(id),110);
  }
  function down(e:PointerEvent<HTMLDivElement>){
    if(!e.isPrimary||e.button!==0||pending)return;
    moved.current=false;
    swipe.current={x:e.clientX,id:e.pointerId,step:0,width:e.currentTarget.getBoundingClientRect().width/count};
  }
  function move(e:PointerEvent<HTMLDivElement>){
    const drag=swipe.current;
    if(!drag||drag.id!==e.pointerId)return;
    const distance=drag.x-e.clientX;
    if(!moved.current&&Math.abs(distance)<12)return;
    if(!moved.current){e.currentTarget.setPointerCapture(e.pointerId);clearTimeout(hoverTimer.current);}
    moved.current=true;
    const step=Math.abs(distance)<12?0:Math.sign(distance)*Math.max(1,Math.round(Math.abs(distance)/drag.width));
    if(step!==drag.step){drag.step=step;setPreview(step?next(step):undefined);}
  }
  return <>
    <div className="bay-index">
      <label title={label}>
        <Layers size={17}/>{label}<b>{String(index+1).padStart(2,'0')}</b> / {String(count).padStart(2,'0')}<ChevronDown size={15}/>
        <select data-model-picker="" aria-label={command?label:roleTitle(model)+tr('型号','型號',' model','の機種')}
          value={current} onChange={e=>select(Number(e.target.value))}>
          {variants.map(item=><option key={item.slot} value={item.slot}>{caption(item)}</option>)}
        </select>
      </label>
      <small>{tr('滚轮或 ← → 换车','滾輪或 ← → 換車','Wheel or ← → for models','ホイール・← → で機種変更')}</small>
      <small>{tr('↑ ↓ 切换机位','↑ ↓ 切換機位','↑ ↓ for slots','↑ ↓ で機体切替')}</small>
    </div>
    <div className="bay-picker">
      <button aria-label={tr('上一型号','上一型號','Previous model','前の機種')} data-sound-model={next(-1)} onClick={()=>select(next(-1))} disabled={count<2}><ChevronLeft/></button>
      <div className="bay-models" role="group" aria-label={tr('选择机体','選擇機體','Choose a model','機種選択')}
        onPointerDown={down} onPointerMove={move}
        onPointerUp={e=>{
          const drag=swipe.current;
          if(drag?.id!==e.pointerId)return;
          swipe.current=undefined;
          if(moved.current)select(next(drag.step),e.isTrusted);
        }}
        onPointerCancel={()=>{swipe.current=undefined;clear();}}
        onPointerLeave={()=>{if(!swipe.current||!moved.current){swipe.current=undefined;clear();}}}
        onClickCapture={e=>{if(moved.current&&e.detail){e.preventDefault();e.stopPropagation();}}}>
        {variants.map(item=><button key={item.slot} data-model={item.slot} data-sound-model={item.slot}
          aria-label={caption(item)} aria-pressed={current===item.slot} data-preview={preview===item.slot}
          onPointerEnter={e=>hover(e,item.slot)} onClick={()=>select(item.slot)}>
          <UnitArt asset={portraitAsset(catalog,squad,item)} team={team} slot={slot}/>
          <span>{caption(item)}</span>
          {current===item.slot&&<Check size={15} strokeWidth={3} aria-hidden/>}
        </button>)}
      </div>
      <button aria-label={tr('下一型号','下一型號','Next model','次の機種')} data-sound-model={next(1)} onClick={()=>select(next(1))} disabled={count<2}><ChevronRight/></button>
    </div>
  </>;
}
