import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Mark,Signature,Wordmark,Orbit} from '../frontend/src/player/Identity';
import {ArrowDownToLine,ChevronRight,ChevronLeft,ArrowUpRight,ArrowUp,Monitor,Smartphone,Play,Users,Github,Maximize2,X,Menu,Keyboard,Gamepad2} from 'lucide-react';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import desktop from '../scripts/desktop-release.json';
import mobile from '../scripts/android-release.json';
import pkg from '../package.json';


const out = 'build/pages/';
const repo = pkg.homepage;
const home = 'https://snowstain.github.io/Simulator/';
const play = './play/';
const room = 'https://111.170.46.186:62719/';
const official = 'https://space.bilibili.com/zh-Hans/645940972';
const packages = [
  ['Windows 完整版', 'Windows x64', '单人游戏、局域网联机', 'ARTINX-Soul.zip', pkg.version, 'ZIP'],
  ['Windows 线上版', 'Windows x64', '云房间专用，需要房间密码', 'ARTINX-Soul-Online.exe', desktop.version, 'EXE'],
  ['macOS 线上版', 'Apple 芯片与 Intel', '云房间专用，未签名、未公证', 'ARTINX-Soul-Online.app.zip', desktop.version, 'ZIP'],
  ['Android', 'Android 8.0 及以上', '离线训练、局域网和云房间', 'ARTINX-Soul-mobile.' + mobile.versionCode + '.apk', mobile.versionName, 'APK'],
];
const models = [
  ['2774','四轴越隧哨兵','东北大学 · TDT','折展云台，穿过隧道'],
  ['2734','主动悬挂步兵','南京理工大学','轮组外展，降低车身'],
  ['2735','串联腿平衡步兵','华东理工大学 · ORIGIN','双轮平衡，起跳越阶'],
];
const guide = [
  ['驾驶视角','用第一视角开车','点击场地锁定鼠标，WASD 移动，鼠标转向，左键开火，O 购弹。手机横屏后，左手推摇杆，右手滑动瞄准。'],
  ['单人训练','选边、选车，和 AI 打一局','进入「单人训练」，选择红方或蓝方。第一次可以选 3 号或 4 号步兵，点「开始比赛」。重装负责取矿装配，6 号指挥手可以调度无人机。'],
  ['多人联机','和队友加入同一间云房','打开云房间，输入房间密码，和队友各选一个机位。也可以在观众席切换视角，看队友如何争夺控制点。'],
];

type Asset = {name:string, size:number, digest:string, browser_download_url:string, state:string};
async function downloads(){
  // Resolve each link once at publication. The public page makes no GitHub API calls.
  const tag = 'v'+desktop.version;
  const endpoint = 'https://api.github.com/repos/SnowStain/Simulator/releases/tags/'+tag;
  const release = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2],'utf8')) :
    await fetch(endpoint,{headers:{Accept:'application/vnd.github+json',
      ...(process.env.GITHUB_TOKEN ? {Authorization:'Bearer '+process.env.GITHUB_TOKEN} : {})}})
    .then(r=>{assert.ok(r.ok,'GitHub Release '+tag+' HTTP '+r.status);return r.json()});
  assert.equal(release.tag_name, tag);
  assert.equal(release.draft,false);
  assert.equal(release.prerelease,false);
  return packages.map(([,,,name])=>{
    const file:Asset = release.assets.find((asset:Asset)=>asset.name===name);
    assert.ok(file && file.state==='uploaded' && file.size>0, 'Missing release asset '+name);
    assert.match(file.digest,/^sha256:[0-9a-f]{64}$/);
    assert.equal(file.browser_download_url,repo+'/releases/download/'+tag+'/'+name);
    return {size:file.size, hash:file.digest.slice(7), href:file.browser_download_url};
  });
}
const assets=await downloads();
const description='ARTINX-Soul 是面向 RMUC 2027 的 5v5 机器人对抗模拟器。在浏览器里选车、驾驶、与 AI 对战，或加入云房间和队友联机。';
function GitHub(){return <a className="github" href={repo}><Github size={19}/>GitHub<ArrowUpRight size={15}/></a>}
function Page(){return <html lang="zh-CN"><head>
  <meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>ARTINX-Soul · 机器人对抗模拟器</title>
  <meta name="theme-color" content="#0f091f"/><meta name="description" content={description}/>
  <meta property="og:title" content="ARTINX-Soul · 机器人对抗模拟器"/><meta property="og:description" content={description}/>
  <meta property="og:image" content={home+'game0.png'}/><link rel="canonical" href={home}/>
  <link rel="icon" href="favicon.svg"/><link rel="stylesheet" href="site.css"/><script defer src="site.js"/>
</head><body id="top">
  <header><div className="wrap bar">
    <a href="#top" className="brand" aria-label="ARTINX 首页"><Mark/><Signature/></a>
    <nav id="links" aria-label="主导航">
      <a href="#intro">玩法介绍</a><a href="#download">下载游戏</a><a href="#guide">常见问题</a>
      <a href={repo+'/blob/main/docs/RULES_2027_IMPLEMENTATION.md'}>比赛规则<ArrowUpRight size={14}/></a>
    </nav>
    <GitHub/>
    <button className="menu" aria-label="导航菜单" aria-expanded="false" aria-controls="links"><Menu/><X/></button>
  </div></header>
  <main>
    <section className="cover"><div className="rays"/><div className="wrap hero">
      <div className="pitch">
        <div className="eyebrow"><i/>ROBOMASTER <span>/</span> RMUC 2027</div>
        <h1><span className="sr">ARTINX-Soul </span><Wordmark/>机器人对抗模拟器</h1>
        <p>在浏览器里打一场 5v5。<br/>亲自驾驶地面机器人，或坐上 6 号指挥席。</p>
        <div className="actions">
          <a className="primary" href={play}><Play size={20} fill="currentColor"/>开始游戏</a>
          <a className="secondary" href="#download"><ArrowDownToLine size={19}/>下载客户端</a>
        </div>
        <div className="support"><Keyboard size={17}/>键鼠<Smartphone size={15}/>触控<span/>网页版 · 单人训练</div>
        <a className="roomlink" href="#online"><Users size={17}/>加入云房间<ChevronRight size={16}/></a>
      </div>
      <div className="bay" role="region" aria-label="机体展示">
        <Orbit/><div className="base"/><div className="shadow"/>
        <div aria-live="polite">{models.map(([id,title,school,focus],i)=>
          <figure key={id} hidden={i!==0}>
            <img src={id+'.webp'} width="1300" height="1050" alt={school+' '+title+'，'+focus} fetchPriority={i?'low':'high'}/>
            <figcaption><div><small>{school}</small><strong>{title}</strong><em>GPT6.3 Astra 识图生成</em></div></figcaption>
          </figure>)}</div>
        <div className="switch">
          <button data-dir="-1" aria-label="上一台机体"><ChevronLeft/></button>
          <div className="ticks">{models.map(([id,title],idx)=><button key={id} data-index={idx} aria-label={title} aria-pressed={!idx}/>)}</div>
          <button data-dir="1" aria-label="下一台机体"><ChevronRight/></button>
        </div>
      </div>
    </div></section>
    <section id="intro" className="wrap section">
      <div><div className="eyebrow"><i/>GAMEPLAY</div><h2>第一场比赛</h2>
        <div className="modes">{guide.map(([caption,title,body],i)=>
          <button key={caption} aria-pressed={!i} data-mode={i}><b>{title}</b><ChevronRight size={18}/><span>{body}</span></button>
        )}</div>
      </div>
      <div className="shots">{guide.map(([caption],i)=>
        <figure key={caption} hidden={!!i}>
          <button aria-label={'放大'+caption+'截图'}><img src={'game'+i+'.png'} alt={'安卓游戏画面 · '+caption} loading="lazy"/><Maximize2 size={19}/></button>
          <figcaption><Gamepad2 size={18}/>游戏实录　/　{caption}</figcaption>
        </figure>)}</div>
      <dialog aria-label="游戏实录"><form method="dialog"><button aria-label="关闭大图"><X/></button></form><img alt=""/></dialog>
    </section>
    <section id="download"><div className="wrap">
      <div className="eyebrow"><i/>DOWNLOAD</div>
      <div className="title-row"><h2>下载游戏</h2><a href={repo+'/releases'}>版本记录<ArrowUpRight size={16}/></a></div>
      <p>Windows 完整版内含游戏资源。解压整个 ZIP，双击 <strong>Play-ARTINX-Soul.cmd</strong> 开始游戏。</p><div className="downloads">{packages.map(([name,os,note,file,version,type],i)=>{
        const {size,hash,href}=assets[i];
        return <article key={file}>
          <div className="platform">{type==='APK'?<Smartphone/>:<Monitor/>}<h3>{name}</h3></div>
          <div className="version">v{version}</div><p>{os}<br/>{note}</p>
          <a className="get" aria-label={'下载 '+name+' '+type} href={href} download={file}><ArrowDownToLine size={18}/>下载 {type}<small>{(size/1e6).toFixed(1)} MB</small></a>
          <details><summary>SHA-256 校验值</summary><code>{hash}</code></details>
        </article>
      })}</div>
      <div id="online"><div><h3>云房间联机</h3><p>需要房间密码。云房间使用自签发证书，浏览器会提示证书风险。可使用上方客户端连接。</p></div>
        <a className="secondary" href={room} rel="noreferrer">打开云房间<ArrowUpRight size={18}/></a></div>
    </div></section>
    <section className="wrap help" id="guide"><div><div className="eyebrow"><i/>FAQ</div><h2>常见问题</h2></div><div>
      <details><summary>网页版需要安装或登录吗？</summary><p>直接点「开始游戏」进入机库，无需账号。浏览器需要支持 WebGL 2 和 WebAssembly。首次进入会加载模型、场地和音频，建议使用 Wi-Fi。手机请横屏操作。</p></details>
      <details><summary>网页单人训练能联机或保存回放吗？</summary><p>网页单人训练在本机计算对局，使用简易 AI，不保存比赛回放。联机请进入<a href="#online">云房间</a>。本地回放与导出功能见<a href={repo+'#单人游戏'}>源码版说明</a>。</p></details>
      <details><summary>怎么判断一局比赛的胜负？</summary><p>先摧毁对方基地即可获胜。双方基地都在时，时间到先比较控制度。<a href={repo+'/blob/main/docs/RULES_2027_IMPLEMENTATION.md'}>查看 2027 赛季规则说明</a></p></details>
      <details><summary>画面卡顿或加载失败怎么办？</summary><p>请检查浏览器是否开启图形加速，关闭其他占用显卡的应用后刷新。仍然无法进入时，请在<a href={repo+'/issues'}> GitHub Issues </a>附上设备型号、浏览器版本和出错画面。</p></details>
    </div></section>
  </main>
  <footer><div className="wrap"><Signature/><span>南方科技大学 ARTINX 战队</span>
    <a href={official}>战队 B 站<ArrowUpRight size={15}/></a><a href="notices.txt">第三方声明</a><a href="#top" aria-label="返回顶部"><ArrowUp size={19}/></a></div>
  </footer>
</body></html>}
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(out+'index.html','<!doctype html>'+renderToStaticMarkup(<Page/>));
for(const ext of ['js','css']) fs.copyFileSync('website/pages.'+ext,out+'site.'+ext);
fs.copyFileSync('frontend/public/favicon.svg',out+'favicon.svg');
fs.copyFileSync('THIRD_PARTY_NOTICES.md',out+'notices.txt');
for(const file of [...models.map(([id])=>id+'.webp'),...guide.map((_,i)=>'game'+i+'.png')]) fs.copyFileSync('website/media/'+file,out+file);
fs.writeFileSync(out+'files.json',JSON.stringify(Object.fromEntries(packages.map((pkg,i)=>[pkg[3],assets[i].hash]))));
