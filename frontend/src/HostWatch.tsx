import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {CourtScene} from './CourtScene';
import {WatchScore} from './LeagueHud';
import {applySkins} from './customModels';
import {liveSnapshotFeed,subscribeSnapshots,type PaceMark} from './liveSnapshot';
import {applyPlayerModels,clock,roleTitle,teamTitle} from './player/formation';
import {PLAYER_TEAM_NAMES,isLeague,formatControl,type CameraMode,type Frame,type RenderFeed} from './types';
import {GhostCamera} from './ghostCamera';
import {touch} from './mobile/device';
import {Hold,LookPad,Stick} from './mobile/TouchControls';
import {SpectatorCockpit} from './pilot';
import {GimbalInstruments} from './CommanderStation';
import {sideNames,type HangarGimbal} from './commandView';
import {robotImage} from './thumbnails';
import {request} from './player/transport';
import './operatorHud.css';
import './watch.css';

const noop=()=>{};
export function GhostControls({ready,ghost}:{ready:boolean;ghost:()=>ReturnType<typeof GhostCamera.forCanvas>}){
  return <>
      {touch&&ready&&<div className="touch-controls">
        <LookPad label="滑动转动视角" look={(x,y)=>ghost()?.turn(x,y)}/>
        <Stick move={(x,y)=>ghost()?.move(x,y)}/>
        <div className="touch-motion">
          <Hold label="加速" action={down=>ghost()?.hold('ShiftLeft',down)}/>
          <Hold label="复位" tap={()=>ghost()?.center()}/>
        </div>
        <div className="touch-tools">
          <Hold label="上升" action={down=>ghost()?.hold('KeyF',down)}/>
          <Hold label="下降" action={down=>ghost()?.hold('KeyC',down)}/>
        </div>
      </div>}
      {!touch&&<div className="ghost-guide">
        <b>点击画面</b> 鼠标转向　<b>WASD</b> 穿行　<b>F / C</b> 升降　<b>Shift</b> 加速　<b>R</b> 复位　<b>Esc</b> 释放鼠标
      </div>}
  </>;
}
export const views:[CameraMode,string][]=[['ghost','幽灵'],['orbit','环绕'],['top','俯视'],['follow','跟随'],['fpv','第一视角']];
export default function HostWatch({match,onExit,thresholds}:{match:string;onExit?:()=>void;thresholds?:number[]}){
  const [mode,setMode]=useState<CameraMode>('ghost'),[focus,setFocus]=useState('');
  const [frame,setFrame]=useState<Frame>(),[online,setOnline]=useState(false),[ready,setReady]=useState(false);
  const [ended,setEnded]=useState('');
  const remote=!!onExit;
  const canvas=useRef<HTMLCanvasElement|null>(null);
  const mount=useCallback((node:HTMLCanvasElement)=>{canvas.current=node;},[]);
  const ghost=()=>GhostCamera.forCanvas(canvas.current);
  const section=useRef<HTMLElement>(null),viewport=useRef<HTMLDivElement>(null);
  const [scale,setScale]=useState(1),[full,setFull]=useState(false);
  const [levels,setLevels]=useState<number[]>([]),[portrait,setPortrait]=useState<string>();
  const [side,setSide]=useState(0);
  const gimbal=useRef<HangarGimbal>({mode:'hangar',yaw:0,pitch:-.17,side:0});
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      setScale(Math.max(.35,Math.min(width/1920,height/1020)));
    });
    observer.observe(viewport.current!);
    const change=()=>setFull(document.fullscreenElement===section.current);
    document.addEventListener('fullscreenchange',change);
    return ()=>{observer.disconnect();document.removeEventListener('fullscreenchange',change);};
  },[]);
  useEffect(()=>{
    if(!remote)return;
    const controller=new AbortController();
    void request<{experience:{thresholds:number[]}}>('/api/health',undefined,controller.signal)
      .then(data=>setLevels(data.experience.thresholds)).catch(noop);
    return ()=>controller.abort();
  },[remote]);
  const feed=useRef<RenderFeed>({frame:null,previous:null,received:0,speed:1,paused:true,events:[],generation:'initial',replay:false});
  useEffect(()=>{
    const marks:PaceMark[]=[];
    return subscribeSnapshots(remote?'/api/lan/watch':'/api/host/watch',next=>{
      if(next.match_id!==match)return;
      applySkins(next.frame,next.metadata);
      applyPlayerModels(next.frame);
      feed.current=liveSnapshotFeed(feed.current,next,next.events,marks,performance.now());
      feed.current.prematch=next.prematch;
      feed.current.hangarGimbal=gimbal.current;
      setFrame(next.frame);
      if(!next.busy)setEnded('本局已结束');
    },setOnline,remote?{hello:{match_id:match},expired:()=>setEnded('观战席已满或比赛已结束，请返回房间查看')} : undefined);
  },[match,remote]);
  const onReady=useCallback(()=>setReady(true),[]);
  const target=frame?.robots.find(r=>r.id===focus)??frame?.robots[0];
  const selected=target?.id??'';
  const fpv=mode==='fpv'?target:undefined;
  const air=fpv?.role==='aerial';
  useEffect(()=>{
    setPortrait(undefined);
    if(touch||!fpv?.model_asset||air)return;
    let active=true;
    void robotImage(fpv.model_asset,fpv.team,'card',fpv.slot).then(src=>{if(active)setPortrait(src);}).catch(noop);
    return ()=>{active=false;};
  },[fpv?.id,fpv?.model_asset,air]);
  useEffect(()=>{gimbal.current.team=fpv?.team;},[fpv?.team]);
  const stage=feed.current.prematch;
  return <section ref={section} className={'watch'+(remote?' watch-remote':'')}>
    <nav aria-label="观战视角">{views.map(([id,title])=><button key={id} aria-pressed={mode===id} onClick={()=>setMode(id)}>{title}</button>)}
      <select aria-label="观战目标" value={selected} onChange={e=>setFocus(e.target.value)}>
        {frame?.robots.map(r=><option key={r.id} value={r.id}>{teamTitle(r.team)} {r.slot} 号{roleTitle(r)}</option>)}
      </select>
      {air&&fpv.model_slot!==2764&&<select aria-label="机库云台" value={side} onChange={e=>{
        const next=Number(e.target.value);gimbal.current.side=next;setSide(next);
      }}>{sideNames.map((label,i)=><option key={label} value={i}>{label}</option>)}</select>}
      <small role="status">{ended||(!online?'正在连接战场':ready?'实况画面':'正在加载场地')}</small>
      {frame&&(stage||!isLeague(frame))&&<div className="watch-score">
        <b>{PLAYER_TEAM_NAMES.red}　{isLeague(frame)?formatControl(frame.teams.red.control):Math.round(frame.bases.red.hp)}</b>
        <strong>{stage?(stage.stage==='countdown'?'倒计时 ':stage.lineup?'准备 ':'自检 ')+Math.ceil(stage.remaining):clock(Math.ceil(frame.remaining))}</strong>
        <b>{isLeague(frame)?formatControl(frame.teams.blue.control):Math.round(frame.bases.blue.hp)}　{PLAYER_TEAM_NAMES.blue}</b>
      </div>}
      {document.fullscreenEnabled&&<button onClick={()=>void (full?document.exitFullscreen():section.current!.requestFullscreen()).catch(noop)}>{full?'退出全屏':'全屏'}</button>}
      {onExit&&<button className="watch-exit" onClick={onExit}>返回房间</button>}
    </nav>
    <div ref={viewport} className={'viewport'+(fpv?' pilot-active pilot-team-'+fpv.team+(air?' operator-air':' operator-ground')+(!fpv.alive&&!air?' pilot-dead':''):'')} id="viewport"
      style={{'--operator-scale':scale,'--instrument-scale':scale,'--hud-zoom':scale} as CSSProperties}>
      {frame&&<CourtScene frame={frame} feed={feed} mode={mode} selected={selected} pilot={fpv?.id}
        onSelect={mode==='ghost'||fpv?noop:setFocus} onCanvas={mount} onRender={noop} onReady={onReady}/>}
      {frame&&!stage&&<WatchScore frame={frame}/>}
      {frame&&fpv&&ready&&online&&!ended&&(air?
        <div className={'command-station '+fpv.team}><div className="command-gimbal">
          <GimbalInstruments frame={frame} hangar={fpv} side={side} gimbal={gimbal.current}
            maxHP={frame.robot_models?.[fpv.model_slot??fpv.slot]?.drone?.impact_integrity??Math.max(0,...(fpv.drones??[]).map(d=>d.integrity))}/>
        </div></div>:
        <SpectatorCockpit frame={frame} robot={fpv} thresholds={thresholds??levels} portrait={portrait}/>)}
      {mode==='ghost'&&<GhostControls ready={ready} ghost={ghost}/>}
    </div>
  </section>;
}
