import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {useReducedMotion} from '../RobotPreview';

import {characterNames} from './crew';
import wave from './guide/wave.webp';
import present from './guide/present.webp';
import nod from './guide/nod.webp';
import idle from './guide/idle.webp';
import still from './guide/still.webp';
import waveHD from './guide/wave-hd.webm';
import presentHD from './guide/present-hd.webm';
import nodHD from './guide/nod-hd.webm';
import idleHD from './guide/idle-hd.webm';
import stillHD from './guide/still-hd.webp';
import restHD from './guide/rest-hd.webp';

const gestures=[wave,present,nod,idle,present,idle,present,nod,nod,present,idle,present,nod,idle,present,nod];
const duration=new Map([[wave,2350],[present,2250],[nod,1570]]);
const largeClips=new Map([[wave,waveHD],[present,presentHD],[nod,nodHD],[idle,idleHD]]);

// Some WebViews support VP9 but discard its alpha plane. Verify a transparent
// corner before showing a frame, leaving the sharp still in place on failure.
function hasAlpha(video:HTMLVideoElement){
  const sample=document.createElement('canvas');
  sample.width=sample.height=1;
  try{
    const ctx=sample.getContext('2d');
    if(!ctx)return false;
    ctx.drawImage(video,0,0,1,1,0,0,1,1);
    return ctx.getImageData(0,0,1,1).data[3]===0;
  }catch{return false;}
}

// Each gesture is rendered from the same resting pose. Finish lowering the
// arm before changing clips, even when several pages are turned in a row.
export function GuideCharacter({step,last,large=false}:{step:number;last:boolean;large?:boolean}){
  const reduced=useReducedMotion();
  const image=useRef<HTMLImageElement>(null);
  const [hd,setHD]=useState<boolean|null>(large?null:false);
  const [clip,setClip]=useState(wave),[loaded,setLoaded]=useState('');
  const pending=useRef<string>(idle),shown=useRef(0);
  const [failed,setFailed]=useState(false);
  const playing=hd&&!reduced&&!failed;
  const movie=playing?largeClips.get(clip):undefined;
  const source=hd===null?undefined:hd?(playing?restHD:stillHD):(reduced||failed?still:clip);
  const next=()=>{
    setClip(pending.current);
    pending.current=idle;
  };
  // Measure before requesting a clip. The briefing height varies across
  // landscape and portrait layouts. The match HUD always uses the small set.
  useLayoutEffect(()=>{
    const img=image.current;
    if(!large||!img){setHD(false);return;}
    const measure=()=>setHD(img.clientHeight*window.devicePixelRatio>640);
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(img);
    return()=>observer.disconnect();
  },[large]);
  useEffect(()=>{
    if(shown.current===step)return;
    shown.current=step;
    pending.current=last?nod:gestures[step]??idle;
    if(clip===idle){
      setClip(pending.current);
      pending.current=idle;
    }else if(clip===pending.current)pending.current=idle;
  },[step,last,clip]);
  useEffect(()=>{
    const ms=duration.get(clip);
    if(hd||reduced||failed||loaded!==clip||!ms)return;
    const id=setTimeout(next,ms);
    return()=>clearTimeout(id);
  },[clip,hd,loaded,reduced,failed]);
  // Keep a single active decoder. Each motion starts and finishes on the same
  // pose as restHD, which covers the gap while the next clip is loaded.
  const visible=movie&&loaded===movie;
  return <>
    <img ref={image} className="guide-pilot" src={source} alt={characterNames.mecha}
      draggable={false} style={visible?{opacity:0}:undefined}
      onLoad={()=>{if(!hd)setLoaded(clip);}} onError={()=>setFailed(true)}/>
    {movie&&<video className="guide-pilot" src={movie} aria-hidden
      muted playsInline autoPlay loop={clip===idle} disablePictureInPicture
      style={{opacity:visible?1:0,filter:'none'}}
      onLoadStart={()=>setLoaded('')}
      onLoadedData={e=>{if(hasAlpha(e.currentTarget))setLoaded(movie);else setFailed(true);}}
      onError={()=>setFailed(true)} onEnded={next}/>}
  </>;
}
