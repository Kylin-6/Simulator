import {formatControl,frameSeason,isLeague,type Frame,type TeamId} from './types';
import './controlScore.css';

export function teamDamage(frame:Frame,team:TeamId){
  const state=frame.teams[team],value=state.attack_damage??state.score;
  return Number.isFinite(value)?Math.floor(value):null;
}

export const controls=[['red_highland','红高地'],['central','中央'],['blue_highland','蓝高地']] as const;
export const heldPoints=(frame:Frame,team:TeamId)=>controls.filter(([id])=>frame.zones[id]?.owner===team).length;

// Both progress counters are authoritative. A side may still own a point
// while its progress drops from five, and a contested point does not advance.
export function LeagueProgress({frame,team}:{frame:Frame;team:TeamId}){
  return <div className={'league-progress '+team} aria-label={(team==='red'?'红方':'蓝方')+'占领进度'}>
    {controls.map(([id,name])=>{
      const point=frame.zones[id],value=point?.capture?.[team];
      return <span key={id} data-held={point?.owner===team} data-contested={!!point?.contested}>
        <i style={{width:(value??0)*20+'%'}}/>{name} <b>{value??'—'}/5</b>{point?.contested?' 争夺':point?.owner===team?' 占领':''}
      </span>;
    })}
  </div>;
}

export function ControlScore({frame}:{frame:Frame}){
  if(frameSeason(frame)!=='2027')return null;
  return <div className="control-score" role="group" aria-label={isLeague(frame)?'剩余控制度，左红方，右蓝方':'累计控制度，左红方，右蓝方'}>
    <b>{formatControl(frame.teams.red.control)}</b>
    <span>控制度</span>
    <b>{formatControl(frame.teams.blue.control)}</b>
  </div>;
}
