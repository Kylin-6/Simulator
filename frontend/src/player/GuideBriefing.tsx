import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Bot,Castle,Crosshair,Flag,RadioTower,Shield,Users,Wrench} from 'lucide-react';
import {touch} from '../mobile/device';
import {Backdrop,TeamLogo,Wordmark} from './Identity';
import {GuideCharacter} from './GuideCharacter';
import {characterNames} from './crew';
import {movement} from './options';
import './guideBriefing.css';

const pages=[
  {name:'intro',title:'欢迎来到 ARTINX-Soul',line:'南方科技大学ARTINX战队队娘，简称小南娘QwQ'},
  {name:'simulator',title:'坐上驾驶席',line:'瞄准、开火，都由你亲手操作！先开红方 3 号步兵，跟着场上标记开，到交接点再换机位。'},
  {name:'match',title:'红蓝两队，分工推进',line:'和队友一起拿下据点！遇到拦路的对手，瞄准两条灯之间的装甲板，打车壳可不扣血。'},
  {name:'field',title:'选好路线，带着增益上场',line:'走哪条路也有讲究哦。限时内按箭头依次压过地上的识别卡，才能拿到增益。'},
  {name:'victory',title:'怎样才算赢？',line:'记得看计分板！时间到，依次比控制度、攻击伤害、存活地面机体总血量。哪项先分出高低就看哪项，全相同才打平。'},
] as const;

function Route({kind}:{kind:'road'|'hill'|'tunnel'}){
  const tunnel=kind==='tunnel';
  const height=kind==='hill'?15:31;
  return <svg viewBox="0 0 180 65" fill="none" aria-hidden>
    <path d="M6 52H174" stroke="#d5c4ff66"/>
    <path d={tunnel?'M52 51V31A37 25 0 0 1 126 31V51H114V33A25 15 0 0 0 64 33V51Z':
      'M6 52H64L94 '+height+'H174V63H6Z'} fill="#8053d36b" stroke="#c4aafa" strokeWidth="1.8"/>
    <g fill="var(--signal)">
      <rect x="18" y="49" width="26" height="5" rx="2"/>
      {tunnel&&<rect x="76" y="49" width="26" height="5" rx="2"/>}
      <rect x="135" y={tunnel?49:height-3} width="26" height="5" rx="2"/>
    </g>
    <g stroke="var(--signal)" strokeWidth="2.5">
      <path className="brief-route" strokeDasharray="7 5" d={tunnel?'M21 39H154':'M21 41H55L88 '+(height-10)+'H154'}/>
      <path d="M148 -5L156 0L148 5" transform={'translate(0 '+(tunnel?39:height-10)+')'}/>
    </g>
  </svg>;
}

function Board({name}:{name:typeof pages[number]['name']}){
  switch(name){
    case 'intro':return <div className="brief-word">
      <Wordmark/><strong>RoboMaster 机器人比赛模拟器</strong>
      <p>跟我从第一视角打完一场，攻防的关键时刻都交给你。</p>
    </div>;
    case 'simulator':return <>
      <div className="brief-rows">
        <div><Bot/><strong>单人对局</strong><span>选好机体，和 AI 队友练走位、射击与配合。</span></div>
        <div><Users/><strong>联机对战</strong><span>创建或加入房间，和队友分配机位再开赛。</span></div>
      </div>
      <div className="brief-inputs">{touch?
        <><kbd>摇杆</kbd>移动<kbd>拖动</kbd>瞄准<kbd>开火</kbd>射击</>:
        <><kbd>{movement()}</kbd>移动<kbd>右键</kbd>辅助瞄准<kbd>左键</kbd>开火</>}
      </div>
    </>;
    case 'match':return <div className="brief-roles">
      <div><Crosshair/><strong>步兵</strong><span>17 mm 压制，抢点、打机关</span></div>
      <div><Wrench/><strong>重装</strong><span>取矿、兑矿，装配后打 42 mm</span></div>
      <div><Shield/><strong>哨兵</strong><span>守住要道，掩护队友推进</span></div>
      <div><RadioTower/><strong>指挥手</strong><span>五人赛派无人机侦察、调度火力</span></div>
    </div>;
    case 'field':return <div className="brief-terrain">
      <div><Route kind="road"/><strong>3 秒内上公路</strong><span>防御 +25% · 5 秒</span></div>
      <div><Route kind="hill"/><strong>5 秒内上高地</strong><span>防御 +25% · 30 秒</span></div>
      <div><Route kind="tunnel"/><strong>3 秒内穿隧道</strong><span>冷却 ×1.5 · 120 秒</span></div>
    </div>;
    case 'victory':return <div className="brief-rows brief-goals">
      <div><Castle/><strong>摧毁敌方基地</strong><span>拆前哨解除无敌，占阵地、站堡垒开装甲，再打基地。控制两处前哨阵地每秒加 1 点控制度。</span></div>
      <div><Flag/><strong>耗尽敌方控制度</strong><span>双方各 600 点。独占中央或高地 5 秒拿下据点，每处每秒扣对手 1 点。己方每阵亡一台扣 10 点。</span></div>
    </div>;
  }
}

// Schematic objective emblems, separate from the live court and its HUD.
function Objective({league}:{league:boolean}){
  return <svg className="brief-emblem" viewBox="0 0 320 144" fill="none" aria-hidden>
    <g stroke="currentColor" strokeWidth="1.2">
      <path d="M22 102L160 52L298 102L160 143Z" fill="currentColor" fillOpacity=".08"/>
      <path d="M60 106L160 68L260 106M88 114L160 86L232 114M118 125L160 107L202 125" opacity=".45"/>
      <ellipse cx="160" cy="100" rx="96" ry="29" strokeDasharray="3 5"/>
      <ellipse cx="160" cy="100" rx="76" ry="24"/>
      <ellipse cx="160" cy="100" rx="57" ry="16" fill="currentColor" fillOpacity=".17" strokeWidth="3"/>
    </g>
    {league?<g stroke="currentColor" strokeWidth="4" strokeLinejoin="round">
      <path d="M138 99V14L180 15L176 23H202L195 37L202 53H165L169 46H138" fill="#251549"/>
      <path d="M138 17H177L170 42H138" fill="currentColor"/>
      <path d="M120 102H156M112 68L98 82L112 96M204 68L218 82L204 96"/>
    </g>:<g stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="#251549">
      <path d="M121 98L132 69V39L160 29L188 39V69L199 98L160 110Z"/>
      <path d="M121 98L140 74V50L160 55L180 50V74L199 98M140 74L160 81L180 74M160 55V110"/>
      <path d="M114 32L160 47L206 32V49L160 64L114 49ZM114 32L160 17L206 32L160 47Z"/>
      <path d="M127 32L160 21L193 32L160 42ZM141 88L154 92V102L134 96ZM179 88L166 92V102L186 96Z" fill="currentColor"/>
      <path d="M94 40V21H114M226 40V21H206M94 80V99H114M226 80V99H206" strokeWidth="3" fill="none"/>
    </g>}
  </svg>;
}

export function GuideBriefing({choose}:{
  choose:(league:boolean)=>void;
}){
  const [index,setIndex]=useState(0);
  const page=pages[index];
  const next=useRef<HTMLButtonElement>(null),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    (next.current??heading.current)?.focus({preventScroll:true});
  },[index]);
  const back=<button className="brief-back" data-sound="back" onClick={()=>setIndex(index-1)}>
    <ArrowLeft size={17}/>{page?'上一页':'回看规则'}
  </button>;
  return <div className="guide-briefing" data-page={page?.name??'choose'}>
    <Backdrop/>
    <div className="brief-brand"><TeamLogo/><span>{page?'赛前讲解':'实战教学'}</span></div>
    {page?<><div className="brief-host"><GuideCharacter large step={index} last={index===pages.length-1}/></div>
      <div className="brief-main">
        <div className="brief-board" key={page.name} aria-live="polite">
          <h2>{page.title}</h2>
          <Board name={page.name}/>
        </div>
        <div className="brief-dialogue">
          <div className="brief-speaker"><strong>{characterNames.mecha}</strong>
            <span>{String(index+1).padStart(2,'0')} / {String(pages.length).padStart(2,'0')}</span>
          </div>
          <p aria-live="polite">{page.line}</p>
          <div className="brief-nav">
            {index>0&&back}
            <button className="brief-next bay-action" ref={next} data-sound="confirm" onClick={()=>setIndex(index+1)}
              onKeyDown={event=>{if(event.repeat)event.preventDefault();}}>
              {index===pages.length-1?'选择赛制':index===0?'认识模拟器':'下一页'}<ArrowRight size={18}/>
            </button>
          </div>
        </div>
      </div>
    </>:<div className="brief-choice">
      <h2 tabIndex={-1} ref={heading}>选择你的第一场比赛</h2>
      <div className="brief-modes">
        {[false,true].map(league=><button key={String(league)} className={league?'brief-ul':'brief-uc'}
          data-sound="confirm" onClick={()=>choose(league)}>
          <span className="brief-format"><b>{league?'RMUL':'RMUC'}</b>{league?'3 对 3 · 5 分钟':'5 对 5 · 7 分钟'}</span>
          <Objective league={league}/>
          <strong>{league?'联盟赛':'超级对抗赛'}</strong>
          <span>{league?'抢中央和两侧高地，让对手控制度归零。':'拆前哨、占阵地、开装甲，摧毁敌方基地。'}</span>
          <span className="brief-enter">{league?'练习控点':'练习攻坚'}<ArrowRight size={19}/></span>
        </button>)}
      </div>
      <div className="brief-review">{back}<span>上方为正式赛时，本局只体验关键操作。</span></div>
    </div>}
  </div>;
}
