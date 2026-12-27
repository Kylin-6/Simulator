import {tr} from './options';
import {useEffect,useRef,useState} from 'react';
import type {Robot,Season,Prematch} from '../types';
import type {DriverConnection,PerformanceProfile} from './transport';
import {touch} from '../mobile/device';
import {CHECKS} from '../inspection';
import {GimbalSensitivity,type GimbalSetting} from '../GimbalSensitivity';
export function EntryControls({robot,stage,check,paused,connection,report,sensitivity}:{
  sensitivity:GimbalSetting;
  robot:Robot;season:Season;check:Prematch;stage:'self_check'|'countdown';paused:boolean;connection:DriverConnection;report:(e:Error)=>void;
}){
  if(stage==='countdown')return <div className={'drive-countdown-rule'+(check.outside&&robot.role!=='aerial'?' penalty':'')} role="status">
    {robot.role==='aerial'?(touch?'指挥席就绪 · 开赛后点「指挥」下达任务':'指挥席就绪 · M 切换地图，J 指挥哨兵，L 选靶，再按 L 确认开舱'):check.outside?<strong style={{color:'#ff7373'}}>{robot.slot}{tr(' 号超出己方基地 5 米范围，开赛红牌生效',' 號超出己方基地 5 公尺範圍，開賽紅牌生效',' is beyond 5 m. Red card at match start.',' 番機は基地から5 mを超えています。開始時にレッドカードが適用されます。')}</strong>:
      tr('可自由驾驶 · 距己方基地超过 5 米判红牌','可自由駕駛 · 距己方基地超過 5 公尺判紅牌','Drive within 5 m of your base to avoid a red card.','自軍基地から5 mを超えるとレッドカードになります。')}
  </div>;
  return <SelfCheck robot={robot} check={check} connection={connection} paused={paused} report={report} sensitivity={sensitivity}/>;
}

function SelfCheck({robot,check,connection,paused,report,sensitivity}:{
  sensitivity:GimbalSetting;
  robot:Robot;check:Prematch;connection:DriverConnection;paused:boolean;report:(e:Error)=>void;
}){
  const [panel,setPanel]=useState(true);
  const initial=check.selection;
  const [chassis,setChassis]=useState<'hp'|'power'|undefined>(typeof initial==='object'?initial?.chassis:undefined);
  const [weapon,setWeapon]=useState<'cooling'|'burst'|undefined>(typeof initial==='object'?initial?.weapon:undefined);
  const [hero,setHero]=useState<'melee'|'ranged'|undefined>(typeof initial==='string'?initial:undefined);
  const [saving,setSaving]=useState(false),[accepted,setAccepted]=useState(!!initial);
  const infantry=robot.role==='infantry',isHero=robot.role==='hero',needs=infantry||isHero;
  const pending=useRef(false);
  function choose(c=chassis,w=weapon,h=hero){
    if(pending.current||paused)return;
    setChassis(c);setWeapon(w);setHero(h);
    const value:PerformanceProfile|undefined=isHero?h:c&&w?{chassis:c,weapon:w}:undefined;
    if(!value)return;
    pending.current=true;setSaving(true);setAccepted(false);
    void connection.control('profile',value).then(()=>setAccepted(true),report)
      .finally(()=>{pending.current=false;setSaving(false);});
  }
  const ready=(!needs||accepted)&&!saving&&!paused&&!check.confirmed;
  const finish=()=>{
    if(!ready||pending.current)return;
    pending.current=true;setSaving(true);
    void connection.control('confirm_profile').catch(e=>{pending.current=false;setSaving(false);report(e);});
  };
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.code==='KeyP'&&!e.repeat&&!paused&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
        e.preventDefault();setPanel(value=>!value);return;
      }
      if(!['Enter','NumpadEnter'].includes(e.code)||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
      if(e.repeat){e.preventDefault();return;}
      if(ready){e.preventDefault();finish();}
    }
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  });
  const table=check.profiles;
  const group=(label:string,items:readonly string[],kind:string,selected:string|undefined,pick:(key:string)=>void)=>
    <fieldset><legend>{label}</legend><div>{items.map(key=>{
      const stats=table?.[kind]?.[key];
      const names:Record<string,string>={hp:tr('血量优先','血量優先','Health','耐久重視'),power:tr('功率优先','功率優先','Power','出力重視'),cooling:tr('冷却优先','冷卻優先','Cooling','冷却重視'),burst:tr('爆发优先','爆發優先','Burst','連射重視'),melee:tr('近战','近戰','Close range','近距離'),ranged:tr('远程','遠端','Long range','遠距離')};
      return <button key={key} disabled={paused||saving||check.confirmed} aria-pressed={selected===key} onClick={()=>pick(key)}>
        <b>{names[key]}{selected===key&&<span aria-hidden> ✓</span>}</b>
        {stats&&<small>{kind==='infantry_weapon'?`热量上限 ${stats.max_heat} · 冷却 ${stats.cooling}/s`:`生命 ${stats.hp} · 功率 ${stats.power_w} W`}</small>}
      </button>;
    })}</div></fieldset>;
  const progress=1-check.remaining/check.duration;
  return <div className={'soul-brief side-'+robot.team+(panel?' expanded':'')}>
    <div className="drive-inspection">
      <header><span>{tr('裁判系统自检','裁判系統自檢','System check','システム確認')}</span><strong>{Math.ceil(check.remaining)} <small>s</small></strong></header>
      <progress aria-label={tr('裁判系统自检','裁判系統自檢','System check','システム確認')} max={check.duration} value={check.duration-check.remaining}/>
      <ul>{CHECKS.map((c,i)=><li key={c} className={progress>(i+1)/(CHECKS.length+1.5)?'ok':''}>{c}</li>)}</ul>
      {!panel&&<button onClick={()=>setPanel(true)}>{tr('打开性能设置','開啟效能設定','Loadout','性能設定')}　<kbd>P</kbd></button>}
    </div>
    {panel&&<section className="drive-check" aria-label={tr('裁判系统自检','裁判系統自檢','System check','システム確認')}>
    <header><div><small>{robot.team==='red'?'红方':'蓝方'}　/　{robot.slot} 号　{robot.design_name}</small><h2>{tr('性能设置','效能設定','Loadout','性能設定')}</h2></div>
      <button onClick={()=>setPanel(false)}>{tr('收起','收合','Hide','閉じる')}　<kbd>P</kbd></button></header>
    {!needs&&<p>{robot.design_focus}</p>}
    {infantry&&<>
      {group(tr('底盘类型','底盤類型','Chassis','シャーシ'),['hp','power'],'infantry_chassis',chassis,k=>choose(k as 'hp'|'power'))}
      {group(tr('发射机构类型','發射機構類型','Launcher','発射機構'),['cooling','burst'],'infantry_weapon',weapon,k=>choose(chassis,k as 'cooling'|'burst'))}
    </>}
    {isHero&&group(tr('英雄类型','英雄類型','Hero','ヒーロー'),['melee','ranged'],'hero',hero,k=>choose(chassis,weapon,k as 'melee'|'ranged'))}
    <GimbalSensitivity {...sensitivity}/>
    <footer><span>{check.confirmed?tr('已确认，等待其他玩家','已確認，等待其他玩家','Waiting for players','他のプレイヤーを待機中'):ready?(needs?tr('配置已确认','設定已確認','Loadout confirmed','設定完了'):tr('本机无需选型','本機無需選型','No selection required','選択不要')):saving?tr('正在确认…','正在確認…','Saving…','保存中…'):tr('请选择类型，超时使用默认配置','請選擇類型，逾時使用預設設定','Choose before time runs out to override defaults.','時間内に選択しない場合は初期設定を使用します')}</span>
      <button disabled={!ready} onClick={finish}>{check.confirmed!==undefined?tr('确认准备','確認準備','Ready','準備完了'):tr('进入倒计时','進入倒數','Start countdown','カウント開始')}　<kbd>Enter</kbd></button></footer>
  </section>}</div>;
}
