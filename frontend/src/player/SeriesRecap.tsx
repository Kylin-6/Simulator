import {useState} from 'react';
import type {Frame,TeamId} from '../types';
import type {Formation} from './transport';
import {chargePause,confirmRulings,finishRound,nextFormation,seriesScore,startSeries,type Decision,type LeagueSeries} from './leagueSeries';
import './seriesRecap.css';

const sideName={red:'红方',blue:'蓝方'};
export function SeriesRecap({config,series,frame,pause,disabled,launch}:{config:Formation;series:LeagueSeries;frame:Frame;
  pause?:TeamId;disabled:boolean;launch:(formation:Formation)=>void}){
  const [calls,setCalls]=useState<Decision[]>([]),[loss,setLoss]=useState<TeamId>();
  const result=finishRound(series,frame,pause);
  if(result===series)return <div className="league-recap">
    <p>本局未计入比分</p>
    <button className="bay-action" disabled={disabled} onClick={()=>launch({...config,rmul_series:chargePause(series,pause)})}>重开本局</button>
  </div>;
  const next=confirmRulings(result,calls,loss),score=seriesScore(next);
  const plan=nextFormation(config,next);
  const again=()=>launch(startSeries({...config,...series.initial},series.format));
  return <div className="league-recap">
    <strong>{series.format==='bo2'?'小组 BO2':'淘汰 BO3'}　红方 {score.red} – {score.blue} 蓝方</strong>
    <p>{score.over?(score.winner?sideName[score.winner]+'赢得本场':'本场平局'):score.extra?'本局平局，立即加赛':'第 '+result.rounds.length+' 局结束'}
      {loss&&' · '+sideName[loss]+'当场判负'}</p>
    <details>
      <summary>局次记录与裁判确认</summary>
      <p>{result.rounds.map((w,i)=>(i+1)+' 局 '+(w?sideName[w]+'胜':'平局')).join('　')}</p>
      <p>技术暂停剩余　红方 {2-next.pauses.red} 次　蓝方 {2-next.pauses.blue} 次</p>
      {!seriesScore(result).over&&frame.robots.map(r=><label key={r.id}>
        {sideName[r.team]} {r.slot} 号
        <select disabled={disabled||!!loss} value={calls.find(c=>c.team===r.team&&c.slot===r.slot)?.kind??''}
          onChange={e=>{
            const value=e.target.value;
            const list=calls.filter(c=>c.team!==r.team||c.slot!==r.slot);
            if(value==='suspended'||value==='banned')list.push({team:r.team,slot:r.slot,kind:value});
            setCalls(list);
          }}>
          <option value="">无跨局处罚</option>
          <option value="suspended">严重冲撞 · 下局禁赛</option>
          <option value="banned">赛前或操作手罚下 · 整场禁赛</option>
        </select>
      </label>)}
      <label>当场判负
        <select value={loss??''} disabled={disabled} onChange={e=>{
          const value=e.target.value;setLoss(value==='red'||value==='blue'?value:undefined);
        }}><option value="">无</option><option value="red">红方整场判负</option><option value="blue">蓝方整场判负</option></select>
      </label>
    </details>
    {score.over?<button className="bay-action" disabled={disabled} onClick={again}>再来一场</button>:plan?
      <button className="bay-action" disabled={disabled} onClick={()=>launch(plan)}>
        {score.extra?'进入加赛':'进入下一局'}　{sideName[plan.team]} {plan.slot} 号</button>:
      <p>没有可用的驾驶席或一方已无上场机器人，请核对裁判记录。</p>}
  </div>;
}
