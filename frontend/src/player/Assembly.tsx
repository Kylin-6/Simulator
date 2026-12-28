import {tr} from './options';
import {ArrowRight,Gamepad2,RotateCw,Bot,PauseCircle,CircleSlash,Plus} from 'lucide-react';
import {ModelStrip,UnitArt,portraitAsset,type BrowseProps} from './ModelStrip';
import {THREE_GIMBAL,clock,playerSeat,modelsFor,modes,sides,roleTitle,teamTitle,type Catalog,type Plan,type Squad} from './formation';
import {PLAYER_TEAM_NAMES,type TeamId} from '../types';

const icons={ai:Bot,idle:PauseCircle,off:CircleSlash};
type Props=BrowseProps&{
  team:TeamId;setEditing:(side:TeamId|undefined)=>void;catalog:Catalog;plan:Plan;setPlan:(plan:Plan)=>void;
  focus:number;start:()=>void;
};
export function Assembly({catalog,plan,setPlan,focus,pending,preview,setPreview,sound,start,team,setEditing}:Props){
  const labels={ai:tr('AI 接管','AI 接管','AI','AI操作'),idle:tr('原地待机','原地待機','Idle','待機'),off:tr('不上场','不上場','Off','不参加')};
  const {season,squads}=plan,teams=squads[season],squad=teams[team],pilot=teams[plan.team];
  const {lineup,skins}=squad,rules=catalog.seasons[season],model=catalog.models[lineup[focus]];
  const driver=(side:TeamId,slot:number)=>side===plan.team&&slot===pilot.seat;
  const active=(side:TeamId)=>rules.slots.filter(slot=>teams[side].modes[slot]!=='off').length;
  const aiCount=(side:TeamId)=>rules.slots.filter(slot=>teams[side].modes[slot]==='ai'&&!driver(side,slot)).length;
  const variants=modelsFor(catalog,season,focus);
  const appearances=model.role==='heavy'||model.role==='sentry'?[]:catalog.skins.filter(skin=>skin.base_model===model.slot);
  const shown=catalog.models[preview??model.slot];
  const stats=shown.initial_stats_by_season?.[season];
  const driving=driver(team,focus),command=model.role==='aerial',title=roleTitle(model);
  const last=active(team)===1&&squad.modes[focus]!=='off';
  function update(side:TeamId,changes:Partial<Squad>,drivingTeam=plan.team){
    setPreview(undefined);
    setPlan({...plan,team:drivingTeam,squads:{...squads,[season]:{...teams,[side]:{...teams[side],...changes}}}});
  }
  function drive(side:TeamId,seat=playerSeat(rules,teams[side])){
    if(seat===undefined||teams[side].modes[seat]==='off')return;
    setEditing(undefined);
    update(side,{seat},side);
  }
  function edit(side:TeamId,slot:number){
    setEditing(side);
    update(side,{focus:slot});
  }
  const choose=(id:number)=>update(team,{lineup:{...lineup,[focus]:id}});
  function stepSeat(step:number){
    const seats=rules.slots.filter(id=>!driving||squad.modes[id]!=='off');
    const id=seats[(seats.indexOf(focus)+step+seats.length)%seats.length];
    if(id===focus)return;
    sound(lineup[id]);
    if(driving)drive(team,id);else edit(team,id);
  }
  const status=driving?tr('我驾驶','我駕駛','Pilot','操縦中'):labels[squad.modes[focus]];
  return <>
    <div className="bay-side-picker" role="group" aria-label={tr('驾驶阵营','駕駛陣營','Your team','自陣営')}>
      <span>{tr('驾驶阵营','駕駛陣營','Your team','自陣営')}</span>
      {sides.map(side=><button className={'side-'+side} key={side} disabled={playerSeat(rules,teams[side])===undefined}
        aria-pressed={side===plan.team} onClick={()=>drive(side)}>{teamTitle(side)}</button>)}
    </div>
    {sides.map(side=>{
      const own=side===plan.team,roster=teams[side];
      return <section key={side} className={'bay-rail side-'+side} data-team={side} aria-label={teamTitle(side)+'机位'}>
        <header>
          <div><i/>{PLAYER_TEAM_NAMES[side]}<span>{own?tr('我方','我方','You','味方'):tr('对手','對手','Rival','相手')}</span></div>
          <small>{active(side)} {tr('台上场','台上場','units','台')} · {aiCount(side)} AI</small>
        </header>
        <div className="bay-members">
          {rules.slots.map(slot=>{
            const item=catalog.models[roster.lineup[slot]],selected=side===team&&focus===slot;
            const asset=portraitAsset(catalog,roster,item);
            const player=driver(side,slot),mode=roster.modes[slot],canDrive=own&&mode!=='off';
            const label=teamTitle(side)+' '+slot+' 号'+roleTitle(item);
            const editLabel=tr('配置','配置','Edit ','設定 ')+label;
            const Icon=player?Gamepad2:icons[mode];
            const badge=<><Icon size={18}/>{player?tr('我驾驶','我駕駛','Pilot','操縦中'):labels[mode]}</>;
            return <div data-state={player?'player':mode} className="bay-row" key={slot} data-current={selected} data-player={player} data-off={mode==='off'}>
              <button className="bay-member" data-slot={slot} data-sound-model={item.slot} aria-pressed={selected}
                data-control={player?'player':mode} title={(canDrive?tr('选用','選用','Play ','選択 ')+label:editLabel)+' · '+item.name}
                onClick={()=>canDrive?drive(side,slot):edit(side,slot)}>
                <b>{slot}</b>{mode==='off'?<div className="bay-art"><Plus/></div>:<UnitArt asset={asset} team={side} slot={slot}/>}
                <div><strong>{roleTitle(item)}</strong><small>{mode==='off'?tr('空位','空位','Empty','空き'):item.name}</small></div>
                {player&&<span>{badge}</span>}
              </button>
              {!player&&<button className="bay-edit" data-edit-slot={slot} aria-label={editLabel+' · '+labels[mode]} title={editLabel}
                aria-pressed={selected} onClick={()=>edit(side,slot)}>{badge}</button>}
            </div>;
          })}
        </div>
        <p>{own?tr('点机位驾驶，点状态调整上场方式','點機位駕駛，點右側圖示調整隊友','Pick a seat or use sliders to edit allies','機体で操縦、右端で味方を設定'):
          tr('点机位调整对手车型和上场方式','點機位調整對手陣容','Pick a slot to edit your opponent','機体を選んで相手を設定')}</p>
      </section>;
    })}
    <div className="bay-unit-title" aria-live="polite">
      <div>{teamTitle(team)} {focus} 号 · {title}　{status}</div>
      <h2 key={shown.slot}>{shown.name}</h2>
      <p>{preview!==undefined?tr('预览中 · 点击选用','預覽中 · 點擊選用','Preview · Click to select','プレビュー · クリックで選択'):shown.focus}</p>
    </div>
    <section className="bay-console" aria-label={teamTitle(team)+' '+focus+' 号'+title}>
      <div className="bay-readout"><RotateCw size={14}/>{tr('拖动旋转','拖曳旋轉','Drag to rotate','ドラッグで回転')}</div>
      {!driving&&<div className="bay-control" role="group" aria-label={teamTitle(team)+' '+focus+' 号 · '+status}>
        {modes.map(mode=><button key={mode} data-mode={mode} aria-pressed={squad.modes[focus]===mode}
          disabled={mode==='off'&&last} onClick={()=>update(team,{modes:{...squad.modes,[focus]:mode}})}>{mode!=='off'&&<small>{tr('上场','上場','In','出場')}</small>}{labels[mode]}</button>)}
      </div>}
      {!driving&&last&&<small role="status">{tr('每队至少保留一台','每隊至少保留一台','Keep one robot per team','各チーム最低1台必要です')}</small>}
      <div className="bay-specs">
        {stats&&<span>{tr('初始血量','初始血量','Initial HP','初期HP')} <b>{stats.hp}</b></span>}
        <span>{tr('整机质量','整機質量','Mass','機体質量')} <b>{shown.mass_kg}</b> kg</span>
        <span>{tr('电池容量','電池容量','Battery','電池容量')} <b>{shown.battery_wh}</b> Wh</span>
      </div>
    </section>
    <div className="bay-tray">
      <ModelStrip key={team+focus} {...{team,catalog,squad,variants,choose,stepSeat,preview,setPreview,sound,pending}} slot={focus}/>
      <div className="bay-equipment">
      {model.slot===2771&&catalog.builtin_skins?.some(s=>s.base_model===2771&&s.id===THREE_GIMBAL)&&
        <label className="bay-skin">{tr('云台','雲台','Gimbal','ジンバル')}
          <select aria-label={tr('哨兵云台','哨兵雲台','Sentry gimbal','哨兵ジンバル')}
            value={skins[2771]===THREE_GIMBAL?THREE_GIMBAL:'dogleg'}
            onChange={e=>update(team,{skins:{...skins,2771:e.target.value}})}>
            <option value="dogleg">{tr('二摩擦 · 标准散布','二摩擦 · 標準散布','Two wheels · Standard spread','2輪 · 標準散布')}</option>
            <option value={THREE_GIMBAL}>{tr('三摩擦 · 散布半角减小 1/3','三摩擦 · 散布半角減小 1/3','Three wheels · ⅓ less spread','3輪 · 散布半角を⅓縮小')}</option>
          </select>
        </label>}
      {command&&driving&&<label className="bay-skin">己方哨兵
        <select aria-label="哨兵控制方式" value={squad.sentryMode??'automatic'} onChange={e=>update(team,{sentryMode:e.target.value==='semi_automatic'?'semi_automatic':'automatic'})}>
          <option value="automatic">自动 · 指挥费 50 金币</option>
          <option value="semi_automatic">半自动 · 免指挥费</option>
        </select>
      </label>}
      {!!appearances.length&&<label className="bay-skin">{tr('同型号外观','同型號外觀','Skin','外観')}
        <select aria-label="机器人外观" value={skins[model.slot]||''} onChange={e=>update(team,{skins:{...skins,[model.slot]:e.target.value}})}>
          <option value="">原装外观</option>
          {appearances.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {!appearances.length&&!command&&model.slot!==2771&&<span><RotateCw size={16}/>{tr('拖动旋转','拖曳旋轉','Drag to rotate','ドラッグで回転')}</span>}
      </div>
    </div>
    <footer className="bay-deploy">
      <div><strong>{rules.label}</strong><span>{clock(catalog.duration)}</span></div>
      <button className={'bay-pilot side-'+plan.team} onClick={()=>drive(plan.team)} title={tr('查看我的机位','查看我的機位','Show my seat','自機を表示')}>
        <Gamepad2 size={21}/><span>{teamTitle(plan.team)} {pilot.seat} 号</span>
        <span>{roleTitle(catalog.models[pilot.lineup[pilot.seat]])}</span>
      </button>
      <button className="bay-action" onClick={start} disabled={pending}>{tr('开始比赛','開始比賽','Start match','試合開始')}<kbd>ENTER</kbd><ArrowRight size={21}/></button>
    </footer>
  </>;
}
