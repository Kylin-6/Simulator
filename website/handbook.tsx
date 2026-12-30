import mediaFile from './media.cjs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Search, ChevronLeft, ChevronRight, ArrowUpRight, X, Menu, Github, Play} from 'lucide-react';
import {Mark,Signature} from '../frontend/src/player/Identity';
import {MatchGuide,RosterGuide} from './matchGuide';
import {StartGuide,ControlsGuide} from './playGuide';
import {OnlineGuide,ReplayGuide} from './teamGuide';
import {Field,Score} from './field';
import pkg from '../package.json';
import fs from 'node:fs';

const repo=pkg.homepage;
const groups=['认识比赛','上场与复盘','查阅与开发'];
export function Video(){
  return <figure className="film"><video controls playsInline preload="none" poster={mediaFile('ready.png')} src={mediaFile('gameplay.mp4')} aria-label="Windows 0.9.1 从机库进入高校联盟赛，选择红方 3 号步兵并开始比赛"/>
    <figcaption>Windows v0.9.1 · 联盟赛出车　4K / 60 fps　12 秒　<a href={mediaFile('gameplay.mp4')} download>下载无声片段</a></figcaption></figure>
}

function Demo(){
  return <>
    <section id="watch"><h2>12 秒进入联盟赛</h2>
      <p>在机库点「开始游戏」，选择「RMUL · 3V3」。选中红方 3 号步兵，确认底栏的机号后，点「开始比赛」。</p>
      <Video/>
      <p>片中用电脑端最高画质演示，略去了加载和部分倒计时。自检后点击「进入倒计时」，开局后点击场地锁定鼠标，用 WASD 移动。</p>
    </section>
    <section id="hud"><h2>从一帧图传读懂战况</h2>
      <img src={mediaFile('drive.png')} loading="lazy" alt="网页版超级对抗赛驾驶视角"/>
      <ul><li><strong>顶部看比赛。</strong>确认剩余时间和双方控制度。红蓝两侧的长血条对应基地，旁边是前哨站。</li>
        <li><strong>中间看目标。</strong>先看装甲板的队色，再认机号。跟车时给前方队友留出转向空间。</li>
        <li><strong>下方看自己。</strong>左下角确认机号和血量，开火时留意准星附近的可发射量。</li></ul>
      <h3>换成手机，怎么边开车边看路？</h3>
      <img src={mediaFile('touch.png')} loading="lazy" alt="红方 7 号横屏驾驶，左侧摇杆，右侧开火和姿态按钮"/>
      <p>左手拇指管底盘，右手滑动转向。先只练边走边看队友，再加上按住开火和拖动瞄准。<a href="./controls.html#touch">查看触屏操作</a></p>
    </section>
    <section id="overview"><h2>切到全场，看看队友在哪儿</h2>
      <img src={mediaFile('overview.png')} loading="lazy" alt="联盟赛场中央和两侧控制区"/>
      <p>联盟赛每队三台车，视野拉远就能同时观察两侧路线。复盘时先看谁进了中路，再看边路空出来的那几秒有没有队友能赶上。</p>
      <p><a href="./match.html#map">对照赛场标注</a>　<a href="./replay.html#views">练习三个复盘视角</a></p>
    </section>
  </>;
}
function Glossary(){
  return <>
    <section id="zones"><h2>报点与计分</h2>
      <h3>上卡、守卡、丢点</h3><p>「卡」是场地上的感应区域。开到区域内并激活叫上卡，留在这里维持状态叫守卡。战队丢掉控制权时就会说丢点。一个控制点会关联两张卡，换防时得看另一张有没有对手。</p>
      <h3>前哨站、前哨控制点、控制度</h3><p>前哨站是有血量的建筑。前哨控制点的归属会影响基地保护。控制度是队伍累计获得的分数，守住两个同类控制点才开始涨。<a href="./match.html#positions">看计分算例</a></p>
    </section>
    <section id="drive"><h2>底盘、云台和图传</h2>
      <h3>底盘和云台</h3><p>底盘带动车体移动，云台决定瞄准方向。练车时先让视野盯住一处固定的装甲板，再左右移动底盘，练习把准星留在目标上。</p>
      <h3>图传、装甲板和自瞄</h3><p>图传是操作手看到的第一视角画面。机体上显示阵营和机号的装甲板也是判定命中的部位。辅助瞄准会跟踪目标，能否命中仍取决于目标移动、遮挡和弹丸飞行。</p>
      <h3>热量与允许发弹量</h3><p>允许发弹量决定还能打多少发。热量反映连续开火积累的负担，停火后会冷却。有弹但无法连续开火时，先检查热量提示和发射机构状态。步兵开局没有弹，可以在己方补给区按 <kbd>O</kbd> 购弹。</p>
    </section>
    <section id="economy"><h2>资源和增益</h2>
      <h3>金币与远程补给</h3><p>金币是全队共用的。队友兑换弹丸会影响你能用的钱。离开补给区后用 <kbd>H</kbd> 查看远程补给，订单生效和物资送达之间有时间差。</p>
      <h3>能量单元和能量机关</h3><p>重装从资源岛取的是能量单元，用来完成科技装配。步兵或哨兵打亮靶激活的是能量机关，成功后全队获得限时增益。听到「去打机关」时，不需要把重装开去取矿。</p>
      <h3>雷达信息波</h3><p>按住 <kbd>Tab</kbd> 查看战况时，敌方位置和弹量等信息来自雷达。数据缺失会显示横线。横线不能说明对手已经没有弹药。</p>
    </section>
  </>
}
function Dev(){
  return <>
    <section id="choose"><h2>选一个能验证你改动的入口</h2>
      <p>网页单人训练把 Rust 引擎编译为 WebAssembly，在浏览器的 Worker 中推进对局。Windows 完整版在本机运行播放器，管理对局与历史记录。云房间把比赛放到服务器上推进，多人共享同一份裁判结果。</p>
      <p>调整操作界面，可以在浏览器里练一局。要验证回放，启动本机完整版。调整联机逻辑时，至少用两名玩家测试入座、重连和退出。</p>
    </section>
    <section id="source"><h2>从源码启动</h2>
      <p>准备 Git、Node.js、Bun 1.3.14 或更高版本、Rust stable 和 C 编译器。Windows 编译环境见<a href={repo+'#启动'}>完整安装说明</a>。</p>
      <pre><code>{['git clone '+repo+'.git ARTINX_Soul','cd ARTINX_Soul','bun run setup','bun run start'].join('\n')}</code></pre>
      <p>玩家服务会打印本机访问地址，游戏期间保留窗口。Windows 也可以双击 <code>Play-ARTINX-Soul.cmd</code>。要找模型和规则，先看<a href={repo+'/tree/main/config'}>配置目录</a>与<a href={repo+'/blob/main/docs/RULES_2027_IMPLEMENTATION.md'}>规则对应说明</a>。</p>
    </section>
    <section id="build"><h2>在本机检查网页发布包</h2>
      <pre><code>{['rustup target add wasm32-unknown-unknown','bun run build:pages','node scripts/website_smoke.cjs','python -m http.server 65424 --bind 127.0.0.1 --directory build/pages'].join('\n')}</code></pre>
      <p>在浏览器打开 <code>http://127.0.0.1:65424/</code>，从首页进入单人训练。下载信息来自 GitHub Release。维护者可以通过<a href={repo+'/actions/workflows/pages.yml'}>网页发布工作流</a>重新部署。<a href={repo+'/blob/main/website/PAGES.md'}>发布检查清单</a></p>
    </section>
    <section id="issues"><h2>反馈问题和查阅来源</h2>
      <p>请在<a href={repo+'/issues'}>问题反馈</a>里注明运行版本、浏览器或设备、阵营、机位、机型、发生时间和复现步骤。联机问题请另写清玩家还是房主、是否掉线重连。请勿附上房间密码、证书或私人邀请。</p>
      <p><a href={repo+'/blob/main/docs/ARTINX_VIS.md'}>视觉与文案规范</a>　<a href={repo+'/blob/main/docs/WORKLOG.md'}>项目工作日志</a>　<a href="./notices.txt">第三方声明</a></p>
    </section>
  </>
}

export const chapters=[
  ['match','赛场与胜负','看地图找出两座前哨，算一算落后时还要守多久。',0,MatchGuide],
  ['roster','机位与机型','从 1 号重装到 7 号哨兵，按任务选车、换阵容。',0,RosterGuide],
  ['demo','实战演示','看一段联盟赛出车实录，读懂准星周围的数字和战术地图。',0,Demo],
  ['start','新手第一局','从进入机库到完成自检，开出自己的第一台车。',1,StartGuide],
  ['controls','操作手册','查键鼠和手机操作，练习过洞、登阶和无人机指挥。',1,ControlsGuide],
  ['online','多人联机','创建云房间或局域网房间，和队友选边、准备、观战。',1,OnlineGuide],
  ['replay','比赛回放','定位一次交手，用不同的视角还原队伍的走位。',1,ReplayGuide],
  ['glossary','术语速查','查控制度、图传、热量、远程补给和能量机关。',2,Glossary],
  ['dev','源码与发布','从源码运行游戏，了解网页、桌面和云房间的区别。',2,Dev],
] as const;
export function Header({doc=false}){
  return <header><div className="wrap bar">
    <a href={doc?'./':'#top'} className="brand" aria-label="ARTINX 首页"><Mark/><Signature/></a>
    <nav id="links" aria-label="主导航">
      <a href="./match.html">认识比赛</a><a href="./demo.html">实战演示</a><a href="./start.html">新手指南</a>
      <a href={doc?'./#intro':'#intro'}>玩法介绍</a><a href={doc?'./#download':'#download'}>下载游戏</a>
    </nav>
    <button className="find" aria-label="搜索指南"><Search size={18}/><span>搜索</span><kbd>Ctrl K</kbd></button>
    {doc?<a className="mini-play" href="./play/"><Play size={15} fill="currentColor"/>开始游戏</a>:<a className="github" href={repo}><Github size={19}/>GitHub<ArrowUpRight size={15}/></a>}
    <button className="menu" aria-label="导航菜单" aria-expanded="false" aria-controls="links"><Menu/><X/></button>
    <dialog className="search" aria-label="搜索玩家指南">
      <div><Search size={20}/><input type="search" placeholder="输入关键词，如「登阶」「购弹」" aria-label="关键词"/><button aria-label="关闭搜索"><X/></button></div>
      <div className="results" aria-live="polite"/>
    </dialog>
  </div></header>
}

export function Library(){
  return <section id="handbook" className="wrap library">
    <div className="eyebrow"><i/>PLAYER GUIDE</div><h2>玩家指南</h2>
    <div className="shelves">{groups.map((name,group)=><div key={name}><h3>{name}</h3>
      {chapters.filter(c=>c[3]===group).map(([id,title,intro])=><a key={id} href={'./'+id+'.html'}><strong>{title}</strong><ChevronRight size={19}/><span>{intro}</span></a>)}
      {group===2&&<a href="#guide"><strong>常见问题</strong><ChevronRight size={19}/><span>确认设备要求、回放与加载问题。</span></a>}
    </div>)}</div>
  </section>
}
export function HomeGuide(){
  return <>
    <div className="wrap routes">{[3,0,5].map(i=>{
      const [id,title,intro]=chapters[i];
      return <a key={id} href={'./'+id+'.html'}><strong>{title}<ArrowUpRight size={19}/></strong><span>{intro}</span></a>
    })}</div>
    <section className="wrap spotlight"><div><div className="eyebrow"><i/>RMUL 2027　/　3V3</div><h2>先看一局怎么开</h2>
      <p>在机库点「开始游戏」，选「RMUL · 3V3」。点红方 3 号步兵，确认底栏的机号，再点「开始比赛」。</p>
      <p>自检后点「进入倒计时」。开局后点击场地锁定鼠标，用 WASD 移动，鼠标转向，左键开火。</p>
      <a href="./demo.html">图传里的数字怎么看<ChevronRight size={18}/></a>
    </div><Video/></section>
    <section className="wrap arena"><div className="eyebrow"><i/>RMUC 2027　/　5V5</div><h2>从两端的基地认路</h2>
      <div><div><p>红方在左，蓝方在右。沿着高地的对角线找两座前哨站，中央是重装要去的装配区。点选地图下的地名，可以同时看到两方对应的位置。</p>
        <h3>为什么还要抢点？</h3><p>先摧毁对方基地就能提前结束比赛。打满 7 分钟时，先比双方的控制度。比如同时守住两个前哨控制点，每过 1 秒就能拿 1 点。</p>
        <a href="./match.html#positions">试算反超需要的时间<ChevronRight size={18}/></a>
      </div><Field/></div>
    </section>
  </>
}

export function Handbook(out:string,home:string){
  const search=[];
  for(const [index,[id,title,intro,group,Content]] of chapters.entries()){
    const parts=React.Children.toArray(Content().props.children) as React.ReactElement<any>[];
    if(id==='match')parts.unshift(<section id="map" key="map"><h2>先认清红蓝两边</h2>
      <p>点选图下的地名，找出场地两侧对应的目标。圆点表示位置，实际判定区域以游戏为准。</p><Field/></section>);
    const toc=parts.map(part=>{
      const {id:anchor,children}=part.props;
      const heading=React.Children.toArray(children)[0] as React.ReactElement<any>;
      if(!anchor||heading.type!=='h2')throw Error('Missing section heading in '+id);
      const text=heading.props.children;
      const body=renderToStaticMarkup(part).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
      search.push({title,text,body,href:'./'+id+'.html#'+anchor});
      return <a href={'#'+anchor} key={anchor}>{text}</a>
    });
    function links(){
      return groups.map((name,i)=><div key={name}><strong>{name}</strong>{chapters.filter(c=>c[3]===i).map(([slug,label])=>
        <a key={slug} href={'./'+slug+'.html'} aria-current={id===slug?'page':undefined}>{label}</a>)}</div>)
    }
    const page=<html lang="zh-CN"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
      <title>{title+' · ARTINX-Soul'}</title><meta name="description" content={intro}/><meta name="theme-color" content="#0f091f"/>
      <link rel="canonical" href={home+id+'.html'}/><link rel="icon" href="favicon.svg"/><link rel="stylesheet" href="site.css"/><script defer src="site.js"/>
    </head><body id="top" className="docs"><Header doc/>
      <main className="reader wrap"><aside className="index">{links()}<a href="./#guide">常见问题</a></aside>
        <div className="prose"><div className="crumb"><a href="./#handbook">玩家指南</a> / {groups[group]}</div>
          <h1>{title}</h1><p className="lead">{intro}</p>
          <details className="local"><summary>本页目录</summary>{toc}</details>
          {parts.map(part=><React.Fragment key={part.props.id}>{part}
            {id==='match'&&part.props.id==='positions'&&<Score/>}
            {id==='replay'&&part.props.id==='playback'&&<img src={mediaFile('overview.png')} loading="lazy" alt="联盟赛全场视角示例"/>}
            {id==='roster'&&part.props.id==='lineup'&&<img src={mediaFile('ready.png')} loading="lazy" alt="联盟赛备战中的红方 3 号步兵"/>}
          </React.Fragment>)}
          <div className="turn">{index>0&&<a href={'./'+chapters[index-1][0]+'.html'}><ChevronLeft/>{chapters[index-1][1]}</a>}
            {index+1<chapters.length?<a href={'./'+chapters[index+1][0]+'.html'}>{chapters[index+1][1]}<ChevronRight/></a>:<a href="./">返回官网<ChevronRight/></a>}</div>
          <div className="endnotes"><a href="./#handbook">全部指南</a><a href={repo+'/issues'}>问题反馈</a><a href="notices.txt">第三方声明</a><a href="#top">顶部 ↑</a></div>
        </div>
        <aside className="toc"><strong>本页内容</strong>{toc}</aside>
      </main>
      <dialog className="viewer" aria-label="查看大图"><form method="dialog"><button aria-label="关闭大图"><X/></button></form><img alt=""/></dialog>
    </body></html>;
    fs.writeFileSync(out+id+'.html','<!doctype html>'+renderToStaticMarkup(page));
  }
  fs.writeFileSync(out+'search.json',JSON.stringify(search));
}
