import {useCallback,useEffect,useRef,useState} from 'react';
import {ArenaScene} from './ArenaScene';
import {ControlScore} from './ControlScore';
import {applySkins} from './customModels';
import {liveSnapshotFeed,subscribeSnapshots,type PaceMark} from './liveSnapshot';
import {applyPlayerModels,clock,roleTitle,teamTitle} from './player/formation';
import {PLAYER_TEAM_NAMES,type CameraMode,type Frame,type RenderFeed} from './types';
import './watch.css';

const noop=()=>{};
const views:[CameraMode,string][]=[['ghost','幽灵'],['orbit','环绕'],['top','俯视'],['follow','跟随'],['fpv','第一视角']];
export default function HostWatch({match,onExit}:{match:string;onExit?:()=>void}){
  const [mode,setMode]=useState<CameraMode>('ghost'),[focus,setFocus]=useState('');
  const [frame,setFrame]=useState<Frame>(),[online,setOnline]=useState(false),[ready,setReady]=useState(false);
  const [ended,setEnded]=useState('');
  const remote=!!onExit;
  const feed=useRef<RenderFeed>({frame:null,previous:null,received:0,speed:1,paused:true,events:[],generation:'initial',replay:false});
  useEffect(()=>{
    const marks:PaceMark[]=[];
    return subscribeSnapshots(remote?'/api/lan/watch':'/api/host/watch',next=>{
      if(next.match_id!==match)return;
      applySkins(next.frame,next.metadata);
      applyPlayerModels(next.frame);
      feed.current=liveSnapshotFeed(feed.current,next,next.events,marks,performance.now());
      feed.current.prematch=next.prematch;
      setFrame(next.frame);
      if(!next.busy)setEnded('本局已结束');
    },setOnline,remote?{hello:{match_id:match},expired:()=>setEnded('观战席已满或比赛已结束，请返回房间查看')} : undefined);
  },[match,remote]);
  const onReady=useCallback(()=>setReady(true),[]);
  const selected=focus||frame?.robots[0]?.id||'';
  const stage=feed.current.prematch;
  return <section className={'watch'+(remote?' watch-remote':'')}>
    <nav aria-label="观战视角">{views.map(([id,title])=><button key={id} aria-pressed={mode===id} onClick={()=>setMode(id)}>{title}</button>)}
      <select aria-label="观战目标" value={selected} onChange={e=>setFocus(e.target.value)}>
        {frame?.robots.map(r=><option key={r.id} value={r.id}>{teamTitle(r.team)} {r.slot} 号{roleTitle(r)}</option>)}
      </select>
      <small role="status">{ended||(!online?'正在连接战场':ready?'实况画面':'正在加载场地')}</small>
      {remote&&frame&&<div className="watch-score">
        <b>{PLAYER_TEAM_NAMES.red}　{Math.round(frame.bases.red.hp)}</b>
        <strong>{stage?(stage.stage==='countdown'?'倒计时 ':'自检 ')+Math.ceil(stage.remaining):clock(Math.ceil(frame.remaining))}</strong>
        <b>{Math.round(frame.bases.blue.hp)}　{PLAYER_TEAM_NAMES.blue}</b>
      </div>}
      {onExit&&<button className="watch-exit" onClick={onExit}>返回房间</button>}
    </nav>
    <div className="viewport" id="viewport">
      {frame&&<ArenaScene frame={frame} feed={feed} mode={mode} selected={selected}
        onSelect={mode==='ghost'?noop:setFocus} onCanvas={noop} onRender={noop} onReady={onReady}/>}
      {frame&&!stage&&<ControlScore frame={frame}/>}
      {mode==='ghost'&&<div className="ghost-guide">
        <b>点击画面</b> 鼠标转向　<b>WASD</b> 穿行　<b>E / Q</b> 升降　<b>Shift</b> 加速　<b>R</b> 复位　<b>Esc</b> 释放鼠标
      </div>}
    </div>
  </section>;
}
