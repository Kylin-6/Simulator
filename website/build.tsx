import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Mark,Signature,Wordmark,Orbit} from '../frontend/src/player/Identity';
import {ArrowDownToLine, ChevronRight, ChevronLeft, ArrowUpRight, ArrowUp, Monitor, Smartphone, Check, Copy, TvMinimalPlay, Gamepad2} from 'lucide-react';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import game from '../package.json';
import desktop from '../scripts/desktop-release.json';
import mobile from '../scripts/android-release.json';

const out='build/site/';
const official='https://space.bilibili.com/zh-Hans/645940972';
const [first,online,full,apk]=process.argv.slice(2);
if(!full || path.basename(full)!=='ARTINX-Soul.zip') throw new Error('请指定 package_full.py 生成的 ARTINX-Soul.zip');
const published=first==='--published' ? JSON.parse(fs.readFileSync(online,'utf8')) : null;
const android=published?apk:first;
if(!android) throw new Error('请提供本轮重新签名的 Android 安装包');
execFileSync('python',['-B','android/build_apk.py','--verify-release',android],{stdio:'inherit'});
const files=[
 {name:'Windows 完整版',os:'Windows x64',note:'单人游戏 · 局域网联机',file:'ARTINX-Soul.zip',version:game.version,source:full},
 {name:'Windows 线上版',os:'Windows x64',note:'云房间专用 · 需要房间密码',file:'ARTINX-Soul-Online.exe',version:desktop.version},
 {name:'macOS 线上版',os:'Apple 芯片 / Intel',note:'云房间专用 · 未签名及公证',file:'ARTINX-Soul-Online.app.zip',version:desktop.version},
 {name:'Android',os:'Android 8.0 及以上',note:'离线训练 · 局域网 · 云房间',file:`ARTINX-Soul-mobile.${mobile.versionCode}.apk`,version:mobile.versionName,source:android},
];
function downloadInfo(file:string,source?:string) {
 if(published && !source){
  const entry=published[file];
  if(!entry || !/^[a-f0-9]{64}$/.test(entry.hash) || !Number.isSafeInteger(entry.size) || entry.size<=0) throw new Error(file);
  return entry;
 }
 const content=fs.readFileSync(source??path.join(online,file));
 return {hash:createHash('sha256').update(content).digest('hex'),size:content.length};
}
const models=[
 ['2734','主动悬挂步兵','南京理工大学','轮组外展、瞄具侧收，降低车身穿过低矮通道。'],
 ['2735','串联腿平衡步兵','华东理工大学 · ORIGIN','双轮平衡行驶，调整起跳时机越过台阶。'],
 ['2774','四轴越隧哨兵','东北大学 · TDT','联动双偏航、横滚和俯仰轴，折展云台通过隧道。'],
];
const digests:Record<string,string>={};
function Team(){return <a className="team" href={official} target="_blank" rel="noopener noreferrer"><TvMinimalPlay size={19}/>战队 B 站<ArrowUpRight size={16}/></a>}
function Heading({n,en,children}){return <><div className="eyebrow"><i/>{n}　/　{en}</div><h2>{children}</h2></>}
function Page(){return <html lang="zh-CN"><head>
<meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="theme-color" content="#0f091f"/>
<title>ARTINX-Soul · 机器人对抗模拟器</title><meta name="description" content="选择机体，在第一视角练习机动，与队友加入同一场机器人对抗。下载 Windows、macOS 和 Android 版。"/>
<link rel="icon" href="favicon.svg"/><link rel="stylesheet" href="site.css"/><script defer src="site.js"/></head>
<body id="top"><div className="cover"><div className="rays"/><header className="wrap">
<a href="#top" className="brand" aria-label="ARTINX"><Mark/><Signature/></a>
<nav><a href="#intro">游戏介绍</a><a href="#download">下载游戏</a></nav><Team/></header>
<main className="wrap hero"><div className="pitch">
<div className="eyebrow"><i/>ROBOMASTER <span>/</span> RMUC 2027</div>
<h1><span className="sr">ARTINX-Soul</span><Wordmark/>机器人对抗模拟器</h1>
<p>从机库选车，到赛场交手。<br/>用第一视角练习操控，和队友一起打配合。</p>
<div className="actions"><a className="cta" href="#download"><ArrowDownToLine size={21}/>下载游戏</a><a className="more" href="#intro">了解玩法<ChevronRight size={17}/></a></div>
</div>
<div className="bay" role="region" aria-label="机体展示"><Orbit/><div className="base"/><div className="shadow"/>
{models.map(([id,title,school,focus],idx)=><figure key={id} hidden={!!idx}><img src={id+'.webp'} alt={school+' '+title+' · GPT6.3 Astra 识图生成'} fetchPriority={idx?'low':'high'}/><figcaption><small>{school}</small><strong>{title}</strong><span>{focus}</span><em>GPT6.3 Astra 识图生成</em></figcaption></figure>)}
<div className="switch"><button data-dir="-1" aria-label="上一台机体"><ChevronLeft/></button>
<div className="ticks">{models.map(([id,title],idx)=><button key={id} data-index={idx} aria-label={title} aria-pressed={!idx}/>)}</div>
<button data-dir="1" aria-label="下一台机体"><ChevronRight/></button></div></div>
</main></div>
<section id="intro" className="wrap section">
<div><Heading n="01" en="GAMEPLAY">进入驾驶舱</Heading>
<div className="modes">{[
 ['第一视角操控','左手控制底盘，右手拖动瞄准。开启自瞄后，按住开火才追踪目标，松开就能自由瞄准。'],
 ['单人训练','在 Windows 完整版或安卓版里选择双方阵容，和 AI 练习登阶、过洞和机动。换一台机体，再试同一条路线。'],
 ['多人联机','用房间密码加入云房间，红蓝双方选择机位、准备开赛。也可以坐上观众席，切换到队友的第一视角。']
].map(([h,t],i)=><button key={h} aria-pressed={!i} data-mode={i}><b>{h}</b><ChevronRight size={18}/><span>{t}</span></button>)}</div></div>
<div className="shots">{['驾驶视角','离线训练','云房间'].map((caption,i)=><figure key={caption} hidden={!!i}><img src={'game'+i+'.png'} alt={'安卓实机画面 · '+caption} loading="lazy"/><figcaption><Gamepad2 size={18}/> 游戏实录　/　{caption}</figcaption></figure>)}</div>
</section>
<section id="download"><div className="wrap"><Heading n="02" en="DOWNLOAD">下载游戏</Heading>
<p>Windows 完整版已包含游戏资源。解压整个 ZIP，双击 <strong>Play-ARTINX-Soul.cmd</strong> 即可开始单人游戏或局域网联机。</p>
<p>桌面线上版首次登录会准备约 {Math.round(Object.values(JSON.parse(fs.readFileSync("frontend/dist/release.json","utf8")).files).reduce<number>((total:number,item:any)=>total+item[1],0)/1e6)} MB 游戏资源。已有完整版可复用本地资源。</p>
<div className="downloads">{files.map(({name,os,note,file,version,source})=>{
 const {hash,size}=downloadInfo(file,source);
 digests[file]=hash;
 return <article key={file}>
 <div className="platform">{file.endsWith('.apk')?<Smartphone/>:<Monitor/>}<h3>{name}</h3></div>
 <div className="version">v{version}</div><p>{os}<br/>{note}</p>
 <a className="get" href={'download/'+file} download={file} aria-label={'下载 '+name+' '+file}><ArrowDownToLine size={18}/>下载 {path.extname(file).slice(1).toUpperCase()}<small>{(size/1e6).toFixed(1)} MB</small></a>
 <details><summary>SHA-256 校验值</summary><code>{hash}</code></details></article>})}</div>
 <div className="notes"><a href="notices.txt">第三方声明</a></div>
</div></section>
<footer className="wrap"><div><Signature/><strong>南方科技大学 ARTINX 战队</strong></div><Team/><a href="#top" aria-label="返回顶部"><ArrowUp size={19}/></a></footer></body></html>}
fs.writeFileSync(out+'index.html','<!doctype html>'+renderToStaticMarkup(<Page/>));
for(const f of ['site.js','site.css'])fs.copyFileSync('website/'+f,out+f);
fs.copyFileSync('frontend/public/favicon.svg',out+'favicon.svg');
fs.rmSync(out+'license.txt',{force:true});
fs.copyFileSync('THIRD_PARTY_NOTICES.md',out+'notices.txt');
['drive','offline','rooms'].forEach((n,i)=>fs.copyFileSync('build/phone/'+n+'.png',out+'game'+i+'.png'));
fs.writeFileSync(out+'files.json',JSON.stringify(digests));
