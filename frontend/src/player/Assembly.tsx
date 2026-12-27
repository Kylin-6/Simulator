import {tr,keyLabel,movement} from './options';
import {useEffect,useState} from 'react';
import {ArrowRight,Bot,Check,Pause,Gamepad2,Lock,RotateCw} from 'lucide-react';
import {touch} from '../mobile/device';
import {TouchHelp} from '../mobile/TouchControls';
import {robotImage} from '../thumbnails';
import {runeOperator} from '../pilotRune';
import {balanceInfantry,foldsHead,lowersChassis,foldGuide} from '../pilotHud';
import {THREE_GIMBAL,clock,playerSeat,modelsFor,modes,sides,roleTitle,shortName,teamTitle,type Catalog,type Plan,type Squad} from './formation';
import {PLAYER_TEAM_NAMES,type RobotHardware,type Season,type TeamId} from '../types';


function UnitArt({asset,team,slot}:{asset:string;team:TeamId;slot:number}){
  const [src,setSrc]=useState<string>();
  useEffect(()=>{
    let current=true;
    void robotImage(asset,team,'card',slot).then(url=>{if(current)setSrc(url);}).catch(()=>{});
    return()=>{current=false;};
  },[asset,team,slot]);
  return <div className="bay-art" aria-hidden>{src&&<img src={src} alt=""/>}</div>;
}

function Controls({model,season}:{model:RobotHardware;season:Season}){
  if(touch)return <TouchHelp air={model.role==='aerial'}/>;
  if(model.role==='aerial')return <div className="bay-guide">
    <div className="bay-caption">指挥手操作 · 开局在库待命</div>
    <div><kbd>V / 右键</kbd>呼出指挥菜单 · ← → 选机</div>
    <div><kbd>{tr('按住 Tab','按住 Tab','Hold Tab','Tab 長押し')}</kbd>{tr('双方战况与雷达情报','雙方戰況與雷達情報','Scoreboard & radar','戦況とレーダー')}</div>
    <div><kbd>1 至 4</kbd>进攻 / 侦察 / 反导 / 召回</div>
    <div><kbd>Q / E</kbd>轮切三路云台与四分屏</div>
    <div><kbd>H / M</kbd>甲板近景 / 战术地图</div>
    <div><kbd>J / I</kbd>哨兵指挥 / 飞镖选靶</div>
    <div><kbd>L</kbd>选靶后再按 L 开舱 · 全开后发射</div>
  </div>;
  const heavy=model.role==='heavy',engineer=model.role==='engineer';
  const ammo=model.initial_stats_by_season?.[season]?.ammo;
  return <div className="bay-guide">
    <div className="bay-caption">{tr('驾驶操作','駕駛操作','Driving controls','操縦方法')}</div>
    <div><kbd>{movement()}</kbd>{tr('底盘移动','底盤移動','Move','移動')}</div>
    <div><kbd>{tr('按住 Tab','按住 Tab','Hold Tab','Tab 長押し')}</kbd>{tr('双方战况与雷达情报','雙方戰況與雷達情報','Scoreboard & radar','戦況とレーダー')}</div>
    <div><kbd>{tr('鼠标','滑鼠','Mouse','マウス')}</kbd>{tr('转动视角','轉動視角','Look around','視点移動')}</div>
    {heavy&&<><div><kbd>I</kbd>矿区长按取矿，装配区选级</div><div><kbd>J</kbd>工位长按安装</div></>}
    {!engineer&&<div><kbd>{tr('左键','左鍵','Left click','左クリック')}</kbd>{tr('开火','開火','Fire','射撃')}{ammo!==undefined&&ammo>0?'　·　初始 '+ammo+' 发':''}</div>}
    {!engineer&&<div><kbd>{keyLabel('KeyO')}</kbd>{ammo===0?tr('初始无弹，开局先购弹','初始無彈，開局先購彈','Buy ammo at the start','開始時に弾薬を購入'):tr('购买弹丸','購買彈丸','Buy ammo','弾薬購入')}</div>}
    {season==='2027'&&<div><kbd>{tr('雷达','雷達','Radar','レーダー')}</kbd>{tr('自动加固装甲','自動加固裝甲','Auto armor upgrade','装甲自動強化')}</div>}
    {runeOperator(model)&&<><div><kbd>{keyLabel('KeyQ')}</kbd>{tr('装甲板 / 能量机关自瞄','裝甲板 / 能量機關自瞄','Armor / rune aim','装甲・ルーン照準')}</div>
      <div><kbd>{keyLabel('KeyF')}</kbd>{tr('长按 2 秒启动能量机关','長按 2 秒啟動能量機關','Hold 2 s to activate rune','2秒長押しでルーン起動')}</div></>}
    {((model.step_climb_m??0)>0||model.slot===2771||model.slot===2711)&&<div><kbd>{keyLabel('KeyX')}</kbd>{tr('按住登阶','按住登階','Hold to climb','長押しで段差越え')}</div>}
    {balanceInfantry(model.slot)&&<div><kbd>{keyLabel('Space')} / {keyLabel('KeyZ')}</kbd>{tr('普通跳 / 大跳','普通跳 / 大跳','Jump / High jump','ジャンプ / 大ジャンプ')}</div>}
    {model.transform_allowed&&(lowersChassis(model.slot)||foldsHead(model.slot))&&<div><kbd>{keyLabel('KeyE')}</kbd>{tr(...foldGuide(model.slot))}</div>}
    <div><kbd>P / Esc</kbd>{tr('暂停与操作说明','暫停與操作說明','Pause / Controls','一時停止・操作')}</div>
  </div>;
}

type Props={
  team:TeamId;setEditing:(team:TeamId)=>void;catalog:Catalog;plan:Plan;setPlan:(plan:Plan)=>void;seatStep:boolean;focus:number;next:()=>void;
};
export function Assembly({catalog,plan,setPlan,seatStep,focus,next,team,setEditing}:Props){
  const labels={ai:tr('AI 接管','AI 接管','AI','AI操作'),idle:tr('原地待机','原地待機','Idle','待機'),off:tr('不上场','不上場','Off','不参加')};
  const {season,squads}=plan,teams=squads[season],squad=teams[team];
  const driver=(slot:number)=>team===plan.team&&slot===squad.seat;
  const active=(side:TeamId)=>Object.values(teams[side].modes).filter(mode=>mode!=='off').length;
  const aiCount=(side:TeamId)=>rules.slots.filter(slot=>teams[side].modes[slot]==='ai'&&
    !(side===plan.team&&slot===teams[side].seat)).length;
  const {lineup,skins}=squad,rules=catalog.seasons[season],model=catalog.models[lineup[focus]];
  const variants=modelsFor(catalog,season,focus);
  const appearances=model.role==='heavy'||model.role==='sentry'?[]:catalog.skins.filter(skin=>skin.base_model===model.slot);
  const stats=model.initial_stats_by_season?.[season];
  const update=(changes:Partial<Squad>)=>setPlan({...plan,squads:{...squads,[season]:{...teams,[team]:{...squad,...changes}}}});
  function switchSide(side:TeamId){
    if(!seatStep){setEditing(side);return;}
    const seat=playerSeat(rules,teams[side]);
    if(seat!==undefined)setPlan({...plan,team:side,squads:{...squads,[season]:{...teams,[side]:{...teams[side],seat}}}});
  }
  const command=seatStep&&model.role==='aerial';
  const title=roleTitle(model);
  return <>
    <div className="bay-rail bay-left">
      <div className="bay-caption"><i/>{seatStep?'SELECT PILOT':'FORMATION'}</div>
      <h2>{seatStep?tr('选择机位','選擇機位','Choose seat','機体選択'):tr('阵容与外观','陣容與外觀','Lineup & skins','編成と外観')}</h2>
      <div className="bay-switches">
        <div aria-label={seatStep?'驾驶阵营':'编辑阵营'}>{sides.map(side=><button className={'side-'+side} key={side}
          disabled={seatStep&&playerSeat(rules,teams[side])===undefined} aria-pressed={team===side}
          onClick={()=>switchSide(side)}>{teamTitle(side)}{!seatStep&&(side===plan.team?tr(' · 我方',' · 我方',' · Us',' · 味方'):tr(' · 对手',' · 對手',' · Rival',' · 相手'))}</button>)}</div>
      </div>
      <div className="bay-members" aria-label={teamTitle(team)+"机位"}>
        {rules.slots.map(slot=>{
          const item=catalog.models[lineup[slot]],selected=focus===slot;
          const asset=catalog.skins.find(s=>s.base_model===item.slot&&s.id===skins[item.slot])?.asset??item.asset;
          const air=item.role==='aerial',mode=squad.modes[slot];
          return <button key={slot} data-slot={slot} data-sound-model={item.slot} aria-pressed={selected} disabled={seatStep&&mode==='off'} data-control={driver(slot)?'player':mode}
            onClick={()=>update(seatStep?{seat:slot}:{focus:slot})}>
            <b>{slot}</b>{!touch&&<UnitArt key={asset+team} asset={asset} team={team} slot={slot}/>}
            <div><strong>{roleTitle(item)}</strong><small>{item.name}</small></div>
            <span>{driver(slot)?<><Gamepad2 size={15}/>{air?tr('指挥','指揮','Command','指揮'):tr('驾驶','駕駛','Pilot','操縦')}</>:mode==='ai'?<><Bot size={15}/>AI</>:mode==='idle'?<><Pause size={13}/>{tr('待机','待機','Idle','待機')}</>:tr('不上场','不上場','Off','不参加')}</span>
          </button>;
        })}
      </div>
      <div className="bay-team-counts">{sides.map(side=><span className={'side-'+side} key={side}>
        <b>{PLAYER_TEAM_NAMES[side]}</b>{active(side)} 台上场 · {aiCount(side)} AI</span>)}</div>
    </div>
    <div key={team+":"+focus+":"+model.slot} className="bay-console">
      <div className="bay-caption"><i/>{teamTitle(team)} {PLAYER_TEAM_NAMES[team]}　/　{focus} 号{title}</div>
      <h2>{shortName(model)}</h2>
      <p>{model.focus}</p>
      {seatStep&&!command&&variants.length>1&&<label className="bay-skin">可选型号 · {variants.length}
        <select data-model-picker="" aria-label={title+'型号'} value={model.slot} onChange={e=>update({lineup:{...lineup,[focus]:Number(e.target.value)}})}>
          {variants.map(item=><option key={item.slot} value={item.slot}>{item.name}</option>)}
        </select>
      </label>}
      {model.slot===2771&&catalog.builtin_skins?.some(s=>s.base_model===2771&&s.id===THREE_GIMBAL)&&
        <label className="bay-skin">{tr('云台','雲台','Gimbal','ジンバル')}
          <select aria-label={tr('哨兵云台','哨兵雲台','Sentry gimbal','哨兵ジンバル')}
            value={skins[2771]===THREE_GIMBAL?THREE_GIMBAL:'dogleg'}
            onChange={e=>update({skins:{...skins,2771:e.target.value}})}>
            <option value="dogleg">{tr('二摩擦 · 标准散布','二摩擦 · 標準散布','Two wheels · Standard spread','2輪 · 標準散布')}</option>
            <option value={THREE_GIMBAL}>{tr('三摩擦 · 散布半角减小 1/3','三摩擦 · 散布半角減小 1/3','Three wheels · ⅓ less spread','3輪 · 散布半角を⅓縮小')}</option>
          </select>
        </label>}
      {command&&<label className="bay-skin">无人机库
        <select data-model-picker="" aria-label={tr('无人机库','無人機庫','Hangar','格納庫')} value={model.slot} onChange={e=>update({lineup:{...lineup,[focus]:Number(e.target.value)}})}>
          {variants.map(item=><option key={item.slot} value={item.slot}>{item.name} · {item.drone_count} 架</option>)}
        </select>
      </label>}
      {command&&<label className="bay-skin">己方哨兵
        <select aria-label="哨兵控制方式" value={squad.sentryMode??'automatic'} onChange={e=>update({sentryMode:e.target.value==='semi_automatic'?'semi_automatic':'automatic'})}>
          <option value="automatic">自动 · 指挥费 50 金币</option>
          <option value="semi_automatic">半自动 · 免指挥费</option>
        </select>
      </label>}
      {!seatStep?<><div className="bay-options">
        {driver(focus)?<div className="bay-seat-lock"><Lock size={14}/>{model.role==='aerial'?'指挥手 · 逐机调度':'玩家驾驶'} · 可在单人备战更换机位</div>:
          <div className="bay-control" role="group" aria-label="机位控制">
            {modes.map(mode=><button key={mode} data-mode={mode} aria-pressed={squad.modes[focus]===mode}
              disabled={mode==='off'&&active(team)===1&&squad.modes[focus]!=='off'}
              onClick={()=>update({modes:{...squad.modes,[focus]:mode}})}>{labels[mode]}</button>)}
          </div>}
        <div className="bay-caption">可选型号 <span>{variants.length}</span></div>
        <div className="bay-models">
          {variants.map(item=><button key={item.slot} aria-pressed={item.slot===model.slot} data-model={item.slot} data-sound-model={item.slot}
            onClick={()=>update({lineup:{...lineup,[focus]:item.slot}})}>
            <span>{item.name}</span>{item.drone_count&&<small>{item.drone_count} 架</small>}{item.slot===model.slot&&<Check size={15}/>}
          </button>)}
        </div>
        {!!appearances.length&&<label className="bay-skin">{teamTitle(team)}同型号外观
          <select aria-label="机器人外观" value={skins[model.slot]||''} onChange={e=>update({skins:{...skins,[model.slot]:e.target.value}})}>
            <option value="">原装外观</option>
            {appearances.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
      </div>
      <div className="bay-specs">
        {stats&&<span>{tr('初始血量','初始血量','Initial HP','初期HP')}<b>{stats.hp}</b></span>}
        <span>{tr('整机质量','整機質量','Mass','機体質量')}<b>{model.mass_kg} <small>kg</small></b></span>
        <span>{tr('电池容量','電池容量','Battery','電池容量')}<b>{model.battery_wh} <small>Wh</small></b></span>
      </div></>:<Controls model={model} season={season}/>}
    </div>
    <div className="bay-readout"><RotateCw size={15}/>{tr('拖动旋转','拖曳旋轉','Drag to rotate','ドラッグで回転')}</div>
    <div className="bay-deploy">
      <div><strong>{rules.label}</strong><span>{clock(catalog.duration)}</span>
        <span className={'side-'+plan.team}>{teamTitle(plan.team)} {teams[plan.team].seat} 号</span>
        <span>{seatStep?title:tr('玩家机位','玩家機位','Your seat','自機')}</span></div>
      <button className="bay-action" onClick={next}>{seatStep?tr('开始比赛','開始比賽','Start match','試合開始'):tr('完成编成','完成編成','Done','編成完了')}<kbd>ENTER</kbd><ArrowRight size={21}/></button>
    </div>
  </>;
}
