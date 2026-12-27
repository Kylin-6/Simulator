import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Signature,Wordmark,Orbit} from '../frontend/src/player/Identity';
import {ArrowDownToLine,ChevronRight,ChevronLeft,ArrowUpRight,ArrowUp,Monitor,Smartphone,Play,Users,Maximize2,X,Keyboard,Gamepad2} from 'lucide-react';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {newer,verify} from '../scripts/online/update.cjs';
import {Header,HomeGuide,Library,Handbook} from './handbook';
import {createHash} from 'node:crypto';
import localMobile from '../scripts/android-release.json';
import pkg from '../package.json';


const out = 'build/pages/';
const repo = pkg.homepage;
const home = 'https://snowstain.github.io/Simulator/';
const play = './play/';
const room = 'https://111.170.46.186:62719/';
const official = 'https://space.bilibili.com/zh-Hans/645940972';
const models = [
  ['2774','四轴越隧哨兵','东北大学 · TDT','折展云台，穿过隧道'],
  ['2734','主动悬挂步兵','南京理工大学','轮组外展，降低车身'],
  ['2735','串联腿平衡步兵','华东理工大学 · ORIGIN','双轮平衡，起跳越阶'],
];
const guide = [
  ['驾驶视角','用第一视角开车','点击场地锁定鼠标，WASD 移动，鼠标转向，左键开火，O 购弹。手机横屏后，左手推摇杆，右手滑动瞄准。'],
  ['单人训练','选边、选车，和 AI 打一局','进入「单人训练」，选择红方或蓝方。第一次可以选自带 300 发弹丸的 7 号哨兵，再点「开始比赛」。重装负责取矿装配，6 号指挥手可以调度无人机。'],
  ['多人联机','和队友加入同一间云房','打开云房间，输入房间密码，和队友各选一个机位。也可以在观众席切换视角，看队友如何争夺控制点。'],
];

type Asset = {name:string, size:number, digest:string, browser_download_url:string, state:string};
async function readRelease(){
  // Resolve each link once at publication. The public page makes no GitHub API calls.
  const endpoint = 'https://api.github.com/repos/SnowStain/Simulator/releases/latest';
  const release = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2],'utf8')) :
    await fetch(endpoint,{headers:{Accept:'application/vnd.github+json',
      ...(process.env.GITHUB_TOKEN ? {Authorization:'Bearer '+process.env.GITHUB_TOKEN} : {})}})
    .then(r=>{assert.ok(r.ok,'GitHub Release HTTP '+r.status);return r.json()});
  assert.equal(release.draft,false);
  assert.equal(release.prerelease,false);
  assert.match(release.tag_name,/^v[0-9]+\.[0-9]+\.[0-9]+$/);
  return {release:release.assets as Asset[],tag:release.tag_name as string};
}
const {release,tag}=await readRelease();
function assetInfo(name:string){
  const file = release.find(asset=>asset.name===name);
  assert.ok(file && file.state==='uploaded' && file.size>0, 'Missing release asset '+name);
  assert.match(file.digest,/^sha256:[0-9a-f]{64}$/);
  assert.equal(file.browser_download_url,repo+'/releases/download/'+tag+'/'+name);
  return {size:file.size, hash:file.digest.slice(7), href:file.browser_download_url};
}
async function manifest(name:string,local?:string){
  const {href,hash,size}=assetInfo(name);
  assert.ok(size<=4096,name);
  const raw=local?fs.readFileSync(local):await fetch(href).then(async r=>{
    assert.ok(r.ok,name+' HTTP '+r.status);
    return Buffer.from(await r.arrayBuffer());
  });
  assert.equal(createHash('sha256').update(raw).digest('hex'),hash);
  return JSON.parse(raw.toString('utf8'));
}
const desktop=await manifest('desktop-release.json',process.argv[4]);
assert.equal('v'+verify(desktop),tag,'Desktop signature and release tag must match');
const mobile=await manifest('android-release.json',process.argv[3]);
assert.equal(mobile.package,localMobile.package);
assert.ok(Number.isSafeInteger(mobile.versionCode)&&mobile.versionCode>0);
assert.equal(mobile.versionName,desktop.version+'-mobile.'+mobile.versionCode);
const apkName='ARTINX-Soul-mobile.'+mobile.versionCode+'.apk';
const apk=assetInfo(apkName);
if(tag!=='v0.8.3'||mobile.apk){
  assert.equal(mobile.apk.name,apkName);
  assert.equal(mobile.apk.size,apk.size);
  assert.equal(mobile.apk.digest,'sha256:'+apk.hash);
}
const packages = [
  ['Windows 完整版', 'Windows x64', tag==='v0.8.3'?'单人游戏、局域网联机':'单人游戏、局域网和云房间', 'ARTINX-Soul.zip', desktop.version, 'ZIP'],
  ['Windows 线上版', 'Windows x64', '云房间专用，需要房间密码', 'ARTINX-Soul-Online.exe', desktop.version, 'EXE'],
  ['macOS 线上版', 'Apple 芯片与 Intel', '云房间专用，未签名、未公证', 'ARTINX-Soul-Online.app.zip', desktop.version, 'ZIP'],
  ['Android', 'Android 8.0 及以上', '离线训练、局域网和云房间', apkName, mobile.versionName, 'APK'],
];
const assets=packages.map(([,,,name])=>assetInfo(name));
const archive='ARTINX-Soul-Web.tar.gz';
// Manual web previews never change the public installer or update manifests.
const previewId=process.env.PLAY_ASSET, requested=process.env.PLAY_VERSION;
assert.equal(!!previewId,!!requested,'Supply both the web asset ID and version');
const preview=!!previewId&&!!requested&&newer(requested,desktop.version);
const playVersion=preview?requested:desktop.version;
if(process.env.GITHUB_OUTPUT){
  const output=(key:string,value:string)=>fs.appendFileSync(process.env.GITHUB_OUTPUT!,key+'='+value+'\n');
  output('play_version',playVersion);
  if(preview){
    assert.match(previewId,/^[0-9]+$/);
    const url='https://api.github.com/repos/SnowStain/Simulator/releases/assets/'+previewId;
    const response=await fetch(url,{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+process.env.GITHUB_TOKEN}});
    assert.ok(response.ok,'Web release asset HTTP '+response.status);
    const asset=await response.json();
    assert.equal(asset.name,archive);
    assert.equal(asset.state,'uploaded');
    assert.match(asset.digest,/^sha256:[0-9a-f]{64}$/);
    output('web_url',url);
    output('web_hash',asset.digest.slice(7));
  }else if(release.some(a=>a.name===archive)){
    const {href,hash}=assetInfo(archive);
    output('web_url',href);
    output('web_hash',hash);
  }
}
const description='ARTINX-Soul 是面向 RMUC 2027 的 5v5 机器人对抗模拟器。在浏览器里选车、驾驶、与 AI 对战，或加入云房间和队友联机。';
function Page(){return <html lang="zh-CN"><head>
  <meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>ARTINX-Soul · 机器人对抗模拟器</title>
  <meta name="theme-color" content="#0f091f"/><meta name="description" content={description}/>
  <meta property="og:title" content="ARTINX-Soul · 机器人对抗模拟器"/><meta property="og:description" content={description}/>
  <meta property="og:image" content={home+'game0.png'}/><link rel="canonical" href={home}/>
  <link rel="icon" href="favicon.svg"/><link rel="stylesheet" href="site.css"/><script defer src="site.js"/>
</head><body id="top">
  <Header/>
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
        <div className="support"><Keyboard size={17}/>键鼠<Smartphone size={15}/>触控<span/>网页试玩 v{playVersion}</div>
        <a className="roomlink" href="#online"><Users size={17}/>创建或加入线上房间<ChevronRight size={16}/></a>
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
    <HomeGuide/>
    <section id="intro" className="wrap section">
      <div><div className="eyebrow"><i/>GAMEPLAY</div><h2>手机上怎么玩</h2>
        <div className="modes">{guide.map(([caption,title,body],i)=>
          <button key={caption} aria-pressed={!i} data-mode={i}><b>{title}</b><ChevronRight size={18}/><span>{body}</span></button>
        )}</div>
      </div>
      <div className="shots">{guide.map(([caption],i)=>
        <figure key={caption} hidden={!!i}>
          <button aria-label={'放大'+caption+'截图'}><img src={'game'+i+'.png'} alt={'安卓游戏画面 · '+caption} loading="lazy"/><Maximize2 size={19}/></button>
          <figcaption><Gamepad2 size={18}/>游戏实录　/　{caption}</figcaption>
        </figure>)}</div>
      <dialog className="viewer" aria-label="游戏实录"><form method="dialog"><button aria-label="关闭大图"><X/></button></form><img alt=""/></dialog>
    </section>
    {playVersion==='0.8.3'&&<p className="wrap">当前公开试玩为 0.8.3。指南与演示使用 0.8.4 的同屏选车界面，旧版在「编辑阵容与外观」中换车。</p>}
    <Library/>
    <section id="download"><div className="wrap">
      <div className="eyebrow"><i/>DOWNLOAD</div>
      <div className="title-row"><h2>下载游戏</h2><a href={repo+'/releases'}>版本记录<ArrowUpRight size={16}/></a></div>
      {preview&&<p>当前网页试玩为 v{playVersion}，以下可下载的正式版为 v{desktop.version}。</p>}
      <p>Windows 完整版内含游戏资源。解压整个 ZIP，双击 <strong>Play-ARTINX-Soul.cmd</strong> 开始游戏。</p><div className="downloads">{packages.map(([name,os,note,file,version,type],i)=>{
        const {size,hash,href}=assets[i];
        return <article key={file}>
          <div className="platform">{type==='APK'?<Smartphone/>:<Monitor/>}<h3>{name}</h3></div>
          <div className="version">v{version}</div><p>{os}<br/>{note}</p>
          <a className="get" aria-label={'下载 '+name+' '+type} href={href} download={file}><ArrowDownToLine size={18}/>下载 {type}<small>{(size/1e6).toFixed(1)} MB</small></a>
          <details><summary>SHA-256 校验值</summary><code>{hash}</code></details>
        </article>
      })}</div>
      <div id="online"><div><h3>云房间联机</h3><p>用房间密码登录。空房时，选机位点「创建」，也可以当观众或裁判开房。<a href="./online.html">查看联机步骤</a></p><p>服务器使用自签发证书，浏览器会提示证书风险。也可使用上方线上版客户端。</p></div>
        <a className="secondary" href={room} rel="noreferrer">打开云房间<ArrowUpRight size={18}/></a></div>
    </div></section>
    <section className="wrap help" id="guide"><div><div className="eyebrow"><i/>FAQ</div><h2>常见问题</h2></div><div>
      <details><summary>单人训练需要安装或登录吗？</summary><p>直接点「开始游戏」进入机库，无需账号。浏览器需要支持 WebGL 2 和 WebAssembly。首次进入会加载模型、场地和音频，建议使用 Wi-Fi。手机竖着打开也会自动排成横屏。把手机横过来，两手就能分别操作摇杆和开火键。</p></details>
      <details><summary>怎样和队友联机？单人训练会保存回放吗？</summary><p>网页单人训练在本机运行，使用简易 AI，不保存比赛回放。在机库点「线上房间」即可<a href="#online">创建房间或加入对局</a>。本地回放与导出功能见<a href="./replay.html">回放指南</a>。</p></details>
      <details><summary>怎么判断一局比赛的胜负？</summary><p>先摧毁对方基地即可获胜。双方基地都在时，时间到先比较控制度。<a href="./match.html">查看 2027 赛季规则说明</a></p></details>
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
for(const file of [...models.map(([id])=>id+'.webp'),...guide.map((_,i)=>'game'+i+'.png'),'gameplay.mp4','menu.png','ready.png','drive.png','touch.png','overview.png']) fs.copyFileSync('website/media/'+file,out+file);
fs.writeFileSync(out+'files.json',JSON.stringify(Object.fromEntries(packages.map((pkg,i)=>[pkg[3],assets[i].hash]))));
Handbook(out,home);
for(const [name,info] of [['android',mobile],['desktop',desktop]] as const){
  const json=JSON.stringify(info);
  fs.writeFileSync(out+name+'-release.json',json);
  const dir=out+'api/room/'+name+'/';
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(dir+'release.json',json);
}
