import {controls,heldPoints,teamDamage} from './ControlScore';
import {clock} from './media';
import {Mark} from './player/Identity';
import {PLAYER_TEAM_NAMES,formatControl,type Frame,type TeamId} from './types';
import './leagueHud.css';

const teams=['red','blue'] as const;
const labels={red:'红方',blue:'蓝方'};

function Side({frame,team,pilot,name}:{frame:Frame;team:TeamId;pilot:TeamId|null;name:string}){
  const state=frame.teams[team],amount=state.control;
  return <div className={'league-side '+team} aria-label={labels[team]+' '+name}>
    <div className="league-club">
      <Mark/>
      <div>
        <strong title={name}>{name}</strong>
        <div className="league-sub">
          <span>{pilot?(team===pilot?'我方':'对方'):labels[team]}</span>
          <span>占领 {heldPoints(frame,team)}</span>
        </div>
      </div>
    </div>
    <span className="league-control">控制度 <b>{formatControl(amount)}</b></span>
    <div className="league-meter" aria-hidden><i style={{width:Math.min(100,Math.max(0,(amount??0)/600*100))+'%'}}/></div>
  </div>;
}

// Ownership and a contested capture are independent referee states (§3.3.4).
function Position({frame,id,name}:{frame:Frame;id:string;name:string}){
  const point=frame.zones[id],owner=point?.owner;
  const status=!point?'—':owner?labels[owner]+'控制':'中立';
  return <div className="league-zone" data-owner={owner??'neutral'} data-contested={!!point?.contested}>
    <div className="league-zone-title"><strong>{name}</strong><span>{status}</span>{point?.contested&&<em>争夺</em>}</div>
    <div className="league-counters">
      {teams.map(team=>{
        const n=point?.capture?.[team];
        return <span key={team} className={team} aria-label={name+labels[team]+'占领进度 '+(n==null?'—':n+'/5')}>
          <b>{n??'—'}</b><i aria-hidden><i style={{width:(n??0)*20+'%'}}/></i>
        </span>;
      })}
    </div>
  </div>;
}

export function LeagueHud({frame,round,pilot=null,names=PLAYER_TEAM_NAMES}:{frame:Frame;round?:string;pilot?:TeamId|null;names?:Record<TeamId,string>}){
  return <div className="league-strip" role="group" aria-label="联盟赛战况，左红方，右蓝方">
    <div className="league-hud">
      <Side frame={frame} team="red" pilot={pilot} name={names.red}/>
      <div className="league-time"><span>{round&&round!=='Round 1/1'?round:'RMUL 2027 · 3V3'}</span><strong>{clock(frame.remaining)}</strong></div>
      <Side frame={frame} team="blue" pilot={pilot} name={names.blue}/>
      <div className="league-readings">
        {teams.map(team=>(!pilot||pilot===team)&&<div key={team} className={team} aria-label={labels[team]}>
          <span className="league-gold">金币 {Math.floor(frame.teams[team].resources)}</span>
          <span>DAMAGE {teamDamage(frame,team)??'—'}</span>
        </div>)}
      </div>
      <div className="league-zones">
        {controls.map(([id,name])=><Position key={id} frame={frame} id={id} name={name}/>)}
      </div>
    </div>
  </div>;
}
