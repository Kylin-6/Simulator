import {Gauge} from 'lucide-react';
import type {Prematch,Robot,Season} from '../types';
import type {PerformanceProfile} from './transport';
import {tr} from './options';

export type Editor={
  value:PerformanceProfile;
  profiles:Prematch['profiles'];
  disabled:boolean;
  choose:(value:PerformanceProfile)=>void;
};

// RMUC 2027 §5.5.2. Other robots also carry profile fields in their snapshots.
export function performanceProfile(season:Season|undefined,robot:Robot,selection?:Prematch['selection']):PerformanceProfile|undefined{
  if(robot.role==='infantry'){
    if(selection&&typeof selection==='object')return selection;
    if(robot.chassis_profile&&robot.weapon_profile)return {chassis:robot.chassis_profile,weapon:robot.weapon_profile};
  }
  if(season==='2026'&&robot.role==='hero')return typeof selection==='string'?selection:robot.profile;
}

export function PerformanceSettings({robot,season,editor,selection}:{robot:Robot;season?:Season;editor?:Editor;selection?:Prematch['selection']}){
  const names={
    hp:tr('血量优先','血量優先','Health','耐久重視'),power:tr('功率优先','功率優先','Power','出力重視'),
    cooling:tr('冷却优先','冷卻優先','Cooling','冷却重視'),burst:tr('爆发优先','爆發優先','Burst','連射重視'),
    melee:tr('近战','近戰','Close range','近距離'),ranged:tr('远程','遠端','Long range','遠距離'),
  };
  const value=performanceProfile(season,robot,editor?.value??selection);
  function row<K extends keyof typeof names>(label:string,selected:K,keys:readonly K[],kind:string,select:(key:K)=>PerformanceProfile){
    if(!editor)return <div className="seat-row">{label}<b>{names[selected]}</b></div>;
    return <fieldset><legend>{label}</legend><div>{keys.map(key=>{
      const stats=editor.profiles?.[kind]?.[key];
      return <button type="button" key={key} aria-pressed={selected===key} disabled={editor.disabled} onClick={()=>editor.choose(select(key))}>
        <b>{names[key]}</b>
        {stats&&<small>{kind==='infantry_weapon'?`热量上限 ${stats.max_heat} · 冷却 ${stats.cooling}/s`:`血量 ${stats.hp} · ${stats.power_w} W`}</small>}
      </button>;
    })}</div></fieldset>;
  }
  return <div className="seat-performance">
    <h3><Gauge/>{tr('性能设置','效能設定','Loadout','性能設定')}</h3>
    {!value?<div className="seat-row">{tr('暂无此配置','暫無此配置','No configuration available','設定項目なし')}</div>:
      typeof value==='string'?row(tr('英雄类型','英雄類型','Hero','ヒーロー'),value,['melee','ranged'],'hero',key=>key):<>
        {row(tr('底盘','底盤','Chassis','車体'),value.chassis,['hp','power'],'infantry_chassis',chassis=>({...value,chassis}))}
        {row(tr('发射机构','發射機構','Launcher','発射機構'),value.weapon,['cooling','burst'],'infantry_weapon',weapon=>({...value,weapon}))}
      </>}
  </div>;
}
