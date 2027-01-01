import {ArrowLeft,Home,X} from 'lucide-react';
import type {ReactNode} from 'react';
import {tr} from './options';

export function MenuBar({className,title,back,busy,children}:{
  className:string;title:string;back:()=>void;busy?:boolean;children?:ReactNode;
}){
  return <header className={'menu-bar '+className}>
    <button type="button" className="menu-back" data-sound="back" disabled={busy} onClick={back}>
      <ArrowLeft size={17}/>{tr('返回首页','返回首頁','Home','ホーム')}
    </button>
    <h1>{title}</h1>
    {children}
  </header>;
}

export function MenuHeading({id,title,category,home,close,busy,homeLabel}:{
  id?:string;title:string;category:string;home?:()=>void;close?:()=>void;busy?:boolean;homeLabel?:string;
}){
  return <header className="bay-dialog-head">
    <div><div className="bay-overline"><i/>{category}</div><h2 id={id}>{title}</h2></div>
    {home&&<button type="button" disabled={busy} aria-label={homeLabel} onClick={home}>
      <Home size={16}/>{tr('回到主页','回到主頁','Home','ホーム')}
    </button>}
    {close&&<button type="button" className="menu-close" aria-label={tr('关闭','關閉','Close','閉じる')} onClick={close}><X size={18}/></button>}
  </header>;
}
