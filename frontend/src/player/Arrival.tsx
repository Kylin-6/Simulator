import {Component,lazy,Suspense,useEffect,useMemo,useState,type ReactNode} from 'react';
import {ChevronRight} from 'lucide-react';
import {robotImage} from '../thumbnails';
import sheet from './lineupArt.webp';
import {portraitAsset} from './ModelStrip';
import {gameUrl,offline,playerWindow,touch} from '../mobile/device';
import type {SoulAudio} from '../media';
import {gimbals,sides,type Catalog,type Plan} from './formation';
import {TeamCover} from './Identity';
import {tr} from './options';

const WarmCourt=lazy(()=>import('../CourtScene').then(m=>({default:m.WarmCourt})));

class StartupBoundary extends Component<{children:ReactNode;failed:boolean},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    return this.props.failed||this.state.failed?<div className="bay-wait intro-error" role="alert">
      {tr('资源加载失败','資源載入失敗','Loading failed','読み込み失敗')}
      <button onClick={()=>playerWindow().location.reload()}>{tr('重新加载','重新載入','Reload','再読み込み')}</button>
    </div>:this.props.children;
  }
}

function lineup(catalog:Catalog,plan:Plan){
  const urls=new Set<string>();
  for(const team of sides){
    const squad=plan.squads[plan.season][team];
    for(const slot of catalog.seasons[plan.season].slots){
      const model=catalog.models[squad.lineup[slot]];
      const url=portraitAsset(catalog,squad,model);
      urls.add(url);
      if(model.drone_count)urls.add(url.replace('/robot-','/drone-'));
      const heads=gimbals[model.slot];
      if(heads){urls.add(heads.base);urls.add(heads.alternate);}
    }
  }
  return [...urls];
}

export function Arrival({catalog,plan,audio,sound,drawn,connected,reduced,finish,exit}:{
  exit:(duration:number)=>void;
  catalog?:Catalog;plan?:Plan;audio:SoulAudio;sound:boolean;drawn:boolean;connected:boolean;reduced:boolean;finish:()=>void;
}){
  const robots=useMemo(()=>catalog&&plan?lineup(catalog,plan):null,[catalog,plan]);
  const [media,setMedia]=useState(false),[court,setCourt]=useState(false),[failed,setFailed]=useState(false);
  const [cards,setCards]=useState(touch);
  useEffect(()=>{
    if(!court||!catalog||!plan||touch)return;
    let active=true;
    async function prepareCards(data:Catalog,selection:Plan){
      for(const team of sides){
        const squad=selection.squads[selection.season][team];
        for(const slot of data.seasons[selection.season].slots){
          await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
          if(!active)return;
          const asset=portraitAsset(data,squad,data.models[squad.lineup[slot]]);
          await robotImage(asset,team,'card',slot).catch(()=>undefined);
        }
      }
      if(active)setCards(true);
    }
    void prepareCards(catalog,plan);
    return()=>{active=false;};
  },[court,catalog,plan]);
  const [skip,setSkip]=useState(false),[elapsed,setElapsed]=useState(false),[reveal,setReveal]=useState(false);
  useEffect(()=>{
    if(!catalog)return;
    let active=true;
    const images=['/assets/artinx-mascot.webp','/assets/artinx-laboratory.png',sheet].map(path=>{
      const img=new Image();img.src=gameUrl(path);return img.decode();
    });
    Promise.all([...images,document.fonts.ready,import('./PlayerMatch'),offline?import('../mobile/localMatch').then(m=>m.prepareTraining()):null,
      sound?audio.prepareMenu():null]).then(()=>{if(active)setMedia(true);},()=>{if(active)setFailed(true);});
    return()=>{active=false;};
  },[audio,sound,catalog]);
  useEffect(()=>{
    const timer=setTimeout(()=>setElapsed(true),3800);
    const key=(e:KeyboardEvent)=>{
      if(!(e.target instanceof HTMLButtonElement)&&['Escape','Enter',' '].includes(e.key)){e.preventDefault();setSkip(true);}
    };
    window.addEventListener('keydown',key);
    return()=>{clearTimeout(timer);window.removeEventListener('keydown',key);};
  },[]);
  useEffect(()=>{
    if(!drawn||!media)return;
    const timer=setTimeout(()=>setReveal(true),reduced||skip?0:2350);
    return()=>clearTimeout(timer);
  },[drawn,media,reduced,skip]);
  const ready=connected&&media&&drawn&&court&&cards;
  const exiting=ready&&(reduced||skip||elapsed&&reveal);
  useEffect(()=>{
    if(!exiting)return;
    const duration=reduced?0:skip?220:720;
    exit(duration);
    const timer=setTimeout(finish,duration);
    return()=>clearTimeout(timer);
  },[exiting,finish,reduced,skip,exit]);
  const progress=[!!catalog,connected,media,drawn,court&&cards].filter(Boolean).length;
  const label=ready?tr('机库就绪','機庫就緒','Hangar ready','格納庫準備完了'):
    !catalog?tr('连接机库','連接機庫','Connecting','接続中'):
    !drawn?tr('装载机体','裝載機體','Loading robot','機体を準備中'):
    !court||!connected?tr('准备比赛场地','準備比賽場地','Preparing arena','競技場を準備中'):
    !cards?tr('生成机体头像','生成機體頭像','Rendering portraits','機体画像を作成中'):
    tr('准备影音资源','準備影音資源','Preparing media','映像と音声を準備中');
  return <StartupBoundary failed={failed}>
    {robots&&<Suspense fallback={null}><WarmCourt robots={robots} complete={setCourt}/></Suspense>}
    <div className={'bay-wait soul-arrival'+(drawn&&media?' showing':'')+(exiting?' leaving':'')+(skip?' fast':'')}>
      <TeamCover/>
      <div className="intro-status" role="status">
        <span>{label}</span><b>0{progress} / 05</b>
        <div><i style={{transform:'scaleX('+progress/5+')'}}/></div>
      </div>
      {!reduced&&!skip&&!exiting&&<button className="soul-skip" onClick={()=>setSkip(true)}>{tr('跳过片头','跳過片頭','Skip intro','スキップ')}<ChevronRight size={16}/></button>}
    </div>
  </StartupBoundary>;
}
