import {RMUL_MAP,SEASON_MAPS} from '../types';
import {tr} from './options';

export function CompetitionPicker({league,disabled,onChange}:{league:boolean;disabled:boolean;onChange:(league:boolean)=>void}){
  return <select className="competition-picker" aria-label={tr('比赛模式','比賽模式','Competition','試合形式')}
    disabled={disabled} value={league?RMUL_MAP:SEASON_MAPS['2027']} onChange={event=>onChange(event.target.value===RMUL_MAP)}>
    <option value={SEASON_MAPS['2027']}>RMUC · 5V5</option>
    <option value={RMUL_MAP}>RMUL · 3V3</option>
  </select>;
}
