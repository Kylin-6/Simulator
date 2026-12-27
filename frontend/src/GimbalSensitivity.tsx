import {tr} from './player/options';
import {useState} from 'react';
import {touch} from './mobile/device';

const KEY='soul.player.gimbalSensitivity.v1';
const MIN=10,MAX=200,DEFAULT=100;

export function useGimbalSensitivity(){
  const [percent,setPercent]=useState(()=>{
    try{
      const saved=Number(localStorage.getItem(KEY));
      if(Number.isInteger(saved)&&saved>=MIN&&saved<=MAX)return saved;
    }catch{/* Storage unavailable. */}
    return DEFAULT;
  });
  function change(value:number){
    setPercent(value);
    try{localStorage.setItem(KEY,String(value));}catch{/* Keep the setting for this match. */}
  }
  return {percent,scale:percent/100,change};
}

export type GimbalSetting=ReturnType<typeof useGimbalSensitivity>;

export function GimbalSensitivity({percent,change}:GimbalSetting){
  return <div className="gimbal-sensitivity">
    <label>{tr('云台灵敏度','雲台靈敏度','Aim sensitivity','照準感度')}<small>{touch?tr('滑动','滑動','Touch','タッチ'):tr('仅鼠标','僅滑鼠','Mouse only','マウスのみ')}</small>
      <input type="range" min={MIN} max={MAX} step={1} value={percent}
        aria-label={touch?'云台灵敏度（滑动）':'云台灵敏度（仅鼠标）'} aria-valuetext={percent+'%'}
        onChange={e=>change(e.currentTarget.valueAsNumber)}/>
    </label>
    <output>{percent}%</output>
    <button type="button" disabled={percent===DEFAULT} onClick={()=>change(DEFAULT)}
      aria-label="恢复默认云台灵敏度" onKeyDown={e=>{if(e.key==='Enter')e.stopPropagation();}}>{tr('恢复默认','還原預設','Reset','リセット')}</button>
  </div>;
}
