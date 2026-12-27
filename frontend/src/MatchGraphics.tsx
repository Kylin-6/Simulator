import type {CSSProperties} from 'react';
import type {Robot,TeamId} from './types';
import {TEAMS} from './matchStats';
import {Mark} from './player/Identity';
import './matchGraphics.css';

// A cutaway lives inside the incoming shot. It never advances the clock,
// starts a second camera, captures input or waits for an animation callback.
export function Sweep({cup=false}:{cup?:boolean}){
  return <div className={'match-sweep'+(cup?' trophy':'')} aria-hidden>
    <div/><div/>
    {cup?<svg viewBox="0 0 220 260" fill="currentColor">
      <path d="M16 10 77 45 110 8 143 45 204 10 176 101 121 147 118 191 150 207 70 207 102 191 99 147 44 101Z" fill="#bd7725"/>
      <path d="m16 10 94 117-66-26zM110 8l33 37-33 82zM82 207l28-80 8 64 32 16z" fill="#ffdd89"/>
      <path d="m16 10 61 35 33 82zM110 127l94-117-28 91zM110 8 77 45l33 82z" fill="#fff3b0"/>
      <path d="M66 214h88l15 29H51z" fill="#cc8831"/><path d="M52 244h116v7H52zM67 214h86v5H67z" fill="#ffe5a1"/>
    </svg>:<Mark/>}
  </div>;
}

const axes=[
  ['生命上限','max_hp'],['功率上限','power_limit'],['整机质量','mass_kg'],
  ['热量上限','max_heat'],['冷却速率','cooling_rate'],['参考速度','speed_reference_mps'],
] as const;
const ray=(i:number,k:number)=>[Math.sin(i*Math.PI/3)*k,-Math.cos(i*Math.PI/3)*k];
const polygon=(values:number[])=>values.map((k,i)=>ray(i,k).join(',')).join(' ');

// Per-axis share of the two fielded rosters. Use physical quantities
// from this draw, never a made-up ranking or historical win rate.
export function LineupRadar({robots}:{robots:Robot[]}){
  const totals=TEAMS.map(team=>{
    const roster=robots.filter(r=>r.team===team);
    return axes.map(([,key])=>roster.reduce((sum,r)=>sum+(r[key]??0),0));
  });
  const both=axes.map((_,i)=>totals[0][i]+totals[1][i]);
  return <svg className="lineup-radar" viewBox="-236 -212 472 424" role="img" aria-label="双方上场阵容各项合计占比">
    {[36,72,108,144].map(r=><polygon key={r} points={polygon(axes.map(()=>r))} fill="#5262871a" stroke="#9aaacc54"/>)}
    {axes.map(([key],i)=>{
      const [x,y]=ray(i,144),[tx,ty]=ray(i,184);
      return <g key={key}><line x2={x} y2={y} stroke="#bcd5fd42"/>
        <text x={tx} y={ty-3}>{key}</text>
        <text x={tx} y={ty+16}>{both[i]>0?TEAMS.map((team,k)=><tspan key={team} fill={k?'#5bcfff':'#ff6e72'}>{k?'  ':''}{Math.round(100*totals[k][i]/both[i])}%</tspan>):'—'}</text>
      </g>;
    })}
    {TEAMS.map((team,k)=><polygon key={team} points={polygon(totals[k].map((n,i)=>both[i]?144*n/both[i]:0))}
      fill={k?'#1785ff55':'#fe385855'} stroke={k?'#50c3ff':'#ff475a'} strokeWidth="2.5"/>)}
  </svg>;
}

export function SquadPhoto({team,robots,images}:{team:TeamId;robots:Robot[];images:Record<string,string>}){
  const units=robots.filter(r=>r.team===team&&images[r.id]);
  return <div className={'squad-photo '+team} aria-hidden>
    {units.map((r,i)=><img key={r.id} alt="" src={images[r.id]} style={{
      '--order':i,'--place':(i+.5)/units.length,'--row':i%2,'--width':Math.min(82,155/units.length)+'%',
    } as CSSProperties}/>)}
  </div>;
}

export function SplitClock({count}:{count:number}){
  return <div className="match-clock" key={count} aria-hidden>
    <i/><i/><i/><i/><strong>{count}</strong>
  </div>;
}
