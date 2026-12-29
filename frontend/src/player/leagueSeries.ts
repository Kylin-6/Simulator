import {RMUL_MAP,type Frame,type TeamId} from '../types';
import type {Formation} from './transport';

export type SeriesFormat='single'|'bo2'|'bo3';
type Bans=Record<TeamId,number[]>;
export type LeagueSeries={
  format:Exclude<SeriesFormat,'single'>;
  rounds:(TeamId|null)[];
  pauses:Record<TeamId,number>;
  banned:Bans;
  suspended:Bans;
  initial:{slot:number;modes:Formation['modes']};
  loss?:TeamId;
};
export type Decision={kind:'suspended'|'banned';team:TeamId;slot:number};
const empty=():Bans=>({red:[],blue:[]});
const other=(side:TeamId)=>side==='red'?'blue':'red';

// A series belongs to this local fixture. Never write temporary exclusions
// into the player's saved formation, nor carry them to a new opponent.
export function startSeries(config:Formation,format:SeriesFormat):Formation{
  if(config.players||config.map!==RMUL_MAP||format==='single')return config;
  return {...config,rmul_series:{format,rounds:[],pauses:{red:0,blue:0},banned:empty(),suspended:empty(),
    initial:{slot:config.slot,modes:config.modes}}};
}
export function seriesScore(s:LeagueSeries){
  const red=s.rounds.filter(w=>w==='red').length,blue=s.rounds.filter(w=>w==='blue').length;
  const over=!!s.loss||(s.format==='bo2'?s.rounds.length===2:Math.max(red,blue)===2);
  const winner:TeamId|null=over&&red!==blue?(red>blue?'red':'blue'):null;
  const extra=s.format==='bo3'&&s.rounds.at(-1)===null;
  return {red,blue,over,winner,extra};
}
export function liveRound(s:LeagueSeries){
  const {red,blue,extra}=seriesScore(s);
  return (extra?'加赛':s.format==='bo2'?'BO2':'BO3')+'  '+red+' – '+blue;
}
export function chargePause(s:LeagueSeries,pause?:TeamId):LeagueSeries{
  if(!pause||s.pauses[pause]>=2)return s;
  const pauses={...s.pauses};
  pauses[pause]++;
  return {...s,pauses};
}
export function finishRound(s:LeagueSeries,frame:Pick<Frame,'winner'|'reason'|'status'>,pause?:TeamId):LeagueSeries{
  if(seriesScore(s).over||frame.status!=='finished'||frame.reason==='stopped')return s;
  // §3.3.7. A tied knockout round adds no win. Count each extra game
  // independently, including another tie, until one side has two wins.
  return {...chargePause(s,pause),rounds:[...s.rounds,frame.winner],suspended:empty()};
}
export function confirmRulings(s:LeagueSeries,decisions:Decision[],loss?:TeamId):LeagueSeries{
  if(loss){
    // §6, table 6-2. A match forfeit applies to all rounds.
    return {...s,loss,rounds:[other(loss),other(loss)]};
  }
  const copy=(a:Bans)=>({red:[...a.red],blue:[...a.blue]});
  const next={...s,banned:copy(s.banned),suspended:copy(s.suspended)};
  for(const d of decisions){
    const list=next[d.kind][d.team];
    if(!list.includes(d.slot))list.push(d.slot);
  }
  return next;
}
export function nextFormation(config:Formation,s:LeagueSeries):Formation|undefined{
  if(seriesScore(s).over)return;
  const modes={red:{...s.initial.modes.red},blue:{...s.initial.modes.blue}};
  const side=config.team;
  for(const team of ['red','blue'] as const){
    for(const slot of [...s.banned[team],...s.suspended[team]])modes[team][slot]='off';
    if([1,3,7].every(n=>modes[team][n]==='off'))return;
  }
  const slot=[s.initial.slot,1,3].find(n=>modes[side][n]!=='off');
  if(!slot)return;
  delete modes[side][slot];
  return {...config,slot,modes,rmul_series:s};
}
