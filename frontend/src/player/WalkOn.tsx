import {tr} from './options';
import {useEffect,useRef,type CSSProperties} from 'react';
import {ChevronsRight} from 'lucide-react';
import type {IntroCut} from '../intro';
import {PLAYER_TEAM_NAMES,type Prematch,type Robot,type TeamId} from '../types';
import {Mark} from './Identity';
import {LineupRadar,SquadPhoto,Sweep,SplitClock} from '../MatchGraphics';
import {roleTitle,sides,teamTitle} from './formation';
import type {Formation} from './transport';
import './walkOn.css';

type Crew={robots:Robot[];config:Formation;images:Record<string,string>};
const player=(r:Robot,config:Formation)=>config.team===r.team&&config.slot===r.slot;
const mode=(r:Robot,config:Formation)=>player(r,config)?'玩家':config.players?.some(p=>p.team===r.team&&p.slot===r.slot)?'真人':config.modes[r.team][r.slot]==='idle'?tr('待机','待機','Idle','待機'):'AI';

function Roster({robots,config,images,team}:{team:TeamId}&Crew){
  const units=robots.filter(r=>r.team===team).sort((a,b)=>a.slot-b.slot);
  return <section className={'walk-team side-'+team}>
    <h2>{teamTitle(team)}<span>{team===config.team?'我方':'对手'}　/　{units.length} 台</span></h2>
    <div className="walk-units" style={{'--units':Math.max(1,units.length)} as CSSProperties}>{units.map((r,i)=><div key={r.id} style={{'--i':i} as CSSProperties} className={player(r,config)?'mine':''}>
      <b>{r.slot}</b>
      {images[r.id]&&<img src={images[r.id]} alt=""/>}
      <span>{roleTitle(r)}<strong>{r.design_name}</strong></span><em>{mode(r,config)}</em>
    </div>)}</div>
  </section>;
}

type Props=Crew&{stage:Prematch;cut:IntroCut;paused:boolean;onSkip:()=>void;onCut:(cut:IntroCut)=>void};
export function WalkOn({stage,cut,paused,onSkip,onCut,...crew}:Props){
  const {robots,config}=crew;
  const last=useRef('');
  useEffect(()=>{
    if(paused||last.current===cut.key)return;
    last.current=cut.key;onCut(cut);
  },[cut,paused,onCut]);
  const segment=cut.segment;
  const elapsed=stage.duration-stage.remaining-cut.start;
  const comparison=segment.kind==='open'&&cut.end-cut.start>=4&&elapsed<(cut.end-cut.start)*.52;
  const unit=segment.kind==='robot'?robots.find(r=>r.id===segment.id):null;
  return <div className={'walk-on'+(unit?' walk-robot':'')+(paused?' paused':'')}>
    {segment.kind!=='robot'&&<div className="walk-backdrop"/>}
    <header><Mark/><span>RMUC {config.season}</span><i/>阵容展示</header>
    <div className="walk-cut" key={cut.key}>
      {segment.kind==='open'&&<>
        <div className={'walk-versus '+(comparison?'compare':'duel')}>
          {sides.map(team=><div key={team} className={'side-'+team}>
            <SquadPhoto team={team} robots={robots} images={crew.images}/>
            <strong>{PLAYER_TEAM_NAMES[team]}</strong>
            <span>{teamTitle(team)}　/　{robots.filter(r=>r.team===team).length} 台</span>
            {team===config.team&&<em>玩家　{config.slot} 号</em>}
          </div>)}
          {comparison?<><LineupRadar robots={robots}/><small>上场阵容对比　·　各项合计占比</small></>:<b>VS</b>}
        </div>
        {!comparison&&<Sweep cup/>}
      </>}
      {segment.kind==='team'&&<div className={'walk-squad side-'+segment.team}>
        <strong><SquadPhoto team={segment.team} robots={robots} images={crew.images}/>{PLAYER_TEAM_NAMES[segment.team]}</strong><Roster {...crew} team={segment.team}/>
      </div>}
      {segment.kind==='robot'&&unit&&<div className={'walk-spec side-'+unit.team}>
        <div>{teamTitle(unit.team)}　/　{roleTitle(unit)}　·　{mode(unit,config)}</div>
        <b>{String(unit.slot).padStart(2,'0')}</b>
        <h2>{unit.design_name}</h2>
        <p>{unit.design_focus}</p>
        <dl>
          {unit.role!=='aerial'&&<div><dt>生命上限</dt><dd>{unit.max_hp}</dd></div>}
          {unit.mass_kg!==undefined&&<div><dt>{tr('整机质量','整機質量','Mass','機体質量')}</dt><dd>{unit.mass_kg} kg</dd></div>}
          {unit.speed_reference_mps!==undefined&&<div><dt>{tr('参考速度','參考速度','Speed','参考速度')}</dt><dd>{unit.speed_reference_mps} m/s</dd></div>}
        </dl>
        <small>{segment.index+1}　/　{segment.count}</small>
      </div>}
      {segment.kind==='faceoff'&&<div className="walk-face">{sides.map(team=><Roster {...crew} key={team} team={team}/>)}<b>VS</b></div>}
      {segment.kind!=='open'&&(segment.kind!=='robot'||segment.index===0)&&<Sweep/>}
    </div>
    <div className="walk-foot">
      <div><strong>{Math.ceil(stage.remaining)} s</strong>
        <progress aria-label="阵容展示进度" max={stage.duration} value={stage.duration-stage.remaining}/>
      </div>
      <button className="cer-skip" disabled={paused||stage.skipped} onClick={onSkip}>{stage.skipped?tr('等待其他玩家','等待其他玩家','Waiting for players','他のプレイヤーを待機中'):tr('跳过展示','跳過展示','Skip intro','スキップ')} <ChevronsRight size={18}/></button>
    </div>
  </div>;
}

// The referee clock drives the panel cuts through pause and reconnect.
export function LaunchCue({stage}:{stage?:Prematch}){
  if(!stage)return <div className="soul-go" role="status"><span>比赛开始</span></div>;
  const count=Math.max(1,Math.ceil(stage.remaining-1e-6));
  return <div className="soul-count" role="status" aria-label={'开赛倒计时 '+count}>
    <SplitClock count={count}/>
  </div>;
}
