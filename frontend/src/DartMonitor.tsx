import {useEffect,useId,useLayoutEffect,useMemo,useRef} from 'react';
import type {HangarGimbal} from './commandView';
import {DartCamera} from './dartCamera';
import {dartFeeds,dartTargets,isGuidedDart,type DartFeed,type DartState} from './dartScene';
import type {MatchEvent,TeamId} from './types';
import './dartMonitor.css';

function Lens({camera,flight,time,filter}:{camera:DartCamera;flight:DartFeed;time:number;filter:string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const phase=useRef<HTMLSpanElement>(null);
  const target=useRef<HTMLDivElement>(null),pitch=useRef<HTMLOutputElement>(null),heading=useRef<HTMLOutputElement>(null);
  const dart=useRef<SVGPathElement>(null),pointer=useRef<SVGPathElement>(null);
  // Update with the captured image, including intermediate render frames
  // between snapshots. Keep the detection box outside the optical filter.
  useLayoutEffect(()=>camera.connect(flight.fired,canvas.current!,filter,(elevation,bearing,mark)=>{
    dart.current!.setAttribute('transform',`rotate(${-elevation})`);
    pointer.current!.setAttribute('transform',`rotate(${bearing})`);
    pitch.current!.value=elevation.toFixed(1)+'°';
    heading.current!.value=(Math.round(bearing*10)%3600/10).toFixed(1)+'°';
    if(phase.current)phase.current.textContent=(elevation>0?'上升':'俯冲')+(filter?' · 520 nm':'');
    const box=target.current!;
    box.hidden=!mark;
    if(mark){
      box.style.left=mark.x*100+'%';
      box.style.top=mark.y*100+'%';
      box.style.width=mark.width*100+'%';
      box.style.height=mark.height*100+'%';
    }
  }),[camera,flight.fired,filter]);
  useLayoutEffect(()=>{
    if(flight.decision)camera.finish(flight.decision);
  },[camera,flight.decision]);
  return <figure>
    <canvas ref={canvas} width={640} height={400} aria-label={filter?'制导飞镖第一视角':'固定靶镖第一视角'}/>
    <svg className="dart-crosshair" viewBox="-10 -10 20 20" aria-hidden="true">
      <path d="M-10 0H-4M4 0H10M0-10V-4M0 4V10" vectorEffect="non-scaling-stroke"/>
    </svg>
    <div ref={target} className="dart-target" aria-label="飞镖装甲模块识别框" hidden/>
    <div className="dart-attitude">
      <div>
        <svg viewBox="-24 -24 48 48" aria-hidden="true">
          <circle r="22"/>
          <path d="M-23 0H23M0-22v4M0 22v-4M15-15l-2 2M15 15l-2-2"/>
          <path ref={dart} fill="currentColor" d="M19 0 9-2.6H-7L-15-7H-18L-16 0-18 7H-15L-7 2.6H9Z"/>
        </svg>
        <div>俯仰<output ref={pitch} aria-label="俯仰角"/></div>
      </div>
      <div>
        <div>航向<output ref={heading} aria-label="航向角"/></div>
        <svg viewBox="-24 -24 48 48" aria-hidden="true">
          <circle r="22"/>
          <path d="M-22 0h5M22 0h-5M0-22v5M0 22v-5M15-15l-2 2M15 15l-2-2M-15-15l2 2M-15 15l2-2"/>
          <path ref={pointer} fill="currentColor" d="M16 0-11-9-6 0-11 9Z"/>
        </svg>
      </div>
    </div>
    <figcaption>
      <b>{dartTargets[flight.target]}</b>
      {flight.result?<strong role="status" data-hit={flight.result==='命中'}>
        {flight.result}{flight.detail&&<small>{flight.detail}</small>}
      </strong>:
        <><span ref={phase}/><time>{Math.max(0,flight.due-time).toFixed(2)} s</time></>}
    </figcaption>
  </figure>;
}

export function DartMonitor({gimbal,team,darts,events,time}:{
  gimbal:HangarGimbal;team:TeamId;darts:DartState;events:MatchEvent[];time:number;
}){
  const camera=useMemo(()=>new DartCamera(team),[team]);
  const id=useId();
  // Compile the 520 nm pass once when the station mounts. A small solid
  // swatch exercises the same filter without rendering or reading the court.
  useEffect(()=>{
    const sample=document.createElement('canvas');
    sample.width=64;sample.height=40;
    const ctx=sample.getContext('2d',{alpha:false});
    if(!ctx||!('filter' in ctx))return;
    ctx.filter='url(#'+id+')';
    ctx.fillStyle='#00ff00';
    ctx.fillRect(0,0,sample.width,sample.height);
    ctx.getImageData(0,0,1,1);
  },[id]);
  useLayoutEffect(()=>{
    gimbal.dartCamera=camera;
    return ()=>{delete gimbal.dartCamera;};
  },[camera,gimbal]);
  const feeds=dartFeeds(team,darts.flights,events,time);
  return <>
    {/* Approximate the 520 nm filter on the rendered RGB image. Require green
        to exceed both red and blue, then bloom only that signal. A weak green
        exposure preserves a trace of the surrounding geometry. */}
    <svg width="0" height="0" style={{position:'absolute'}} aria-hidden="true">
      <defs><filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feColorMatrix in="SourceGraphic" result="gr" values="0 0 0 0 0  -3 3 0 0 -.24  0 0 0 0 0  0 0 0 1 0"/>
        <feColorMatrix in="SourceGraphic" result="gb" values="0 0 0 0 0  0 3 -3 0 -.24  0 0 0 0 0  0 0 0 1 0"/>
        <feBlend in="gr" in2="gb" mode="darken" result="signal"/>
        {/* At the apex the 55 mm emitter spans only a few sensor pixels.
            Spread its visible return before downscaling simultaneous feeds. */}
        <feMorphology operator="dilate" radius="2"/>
        <feGaussianBlur stdDeviation="3" result="halo"/>
        <feComposite in="signal" in2="halo" operator="arithmetic" k2="1" k3="4" result="light"/>
        <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 .12 0 0 0  0 0 0 0 0  0 0 0 1 0"/>
        <feBlend in2="light" mode="screen"/>
      </filter></defs>
    </svg>
    {!!feeds.length&&<aside className="command-dart-monitor" aria-label="飞镖图传">
      <header>飞镖第一视角<span>余 {darts.remaining} 枚</span></header>
      <div>{feeds.map(f=><Lens key={f.fired} camera={camera} flight={f} time={time}
        filter={isGuidedDart(f.target)?'url(#'+id+')':''}/>)}</div>
    </aside>}
  </>;
}
