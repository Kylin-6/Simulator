import React from 'react';
import rules from '../config/rules.json';

const map=rules.maps.rmuc2027;
const markers=[
  ['base','基地','双方基地分居场地两端。先看顶部的基地血条和保护状态，己方完全控制自家前哨时，基地有无敌保护。'],
  ['outpost','前哨站','建筑在中央高地的两角。抢占前哨站卡或同侧中央高地卡，都能改变对应前哨控制点的归属。'],
  ['central','中央卡','两张中央高地卡分列装配台两侧。想抢对方前哨控制点，留意另一张关联卡上有没有对手。'],
  ['fortress','堡垒','堡垒卡和同侧基地卡对应同一基地控制点。进攻方满足时间与前哨条件后，可以通过堡垒卡展开敌方基地装甲。'],
  ['assembly','装配区','重装带着能量单元来到场地中央完成装配。步兵可以先看两侧坡道，给正在装配的队友留出操作空间。'],
  ['resource','资源岛','红方在左下角，蓝方在右上角。重装从这里取得能量单元，附近的工作台用于安装发射模块。'],
  ['high_point','制高点','红方在左上角，蓝方在右下角。制高点靠近基地，中央高地在场地中部，队内报点时要分清。'],
];
export function Field(){
  return <div className="field" data-field="">
    <svg viewBox={'0 0 '+map.width+' '+map.height} role="img" aria-label="2027 赛场俯视图，红方在左，蓝方在右。点击图下按钮定位双方对应区域。">
      <defs><pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M0 1V0H1" stroke="#cfbaff" opacity=".16" fill="none" strokeWidth=".035"/></pattern></defs>
      <rect width={map.width} height={map.height} fill="url(#grid)"/>
      <path d="M14 0V15" stroke="#b49af8" opacity=".36" strokeDasharray=".14 .18" strokeWidth=".04"/>
      {map.terrain.map(t=><polygon key={t.id} points={t.polygon.map(([x,y])=>x+','+y).join(' ')} stroke="#9579dc" strokeOpacity=".6" strokeWidth=".035" fill={t.kind==='ramp'?'#493476':'#362955'} fillOpacity=".8"/>)}
      {map.zones.map(z=> <circle key={z.id} cx={z.x} cy={z.y} r={Math.min(z.radius,.45)} fill={z.owner==='red'?'#ff776e':'#69c3ff'} opacity=".33"/>)}
      {markers.map(([kind,title],i)=><g key={kind} data-spot={kind} className={i?'':'chosen'}>
        {map.zones.filter(z=>z.kind===kind).map(z=><g key={z.id} transform={'translate('+z.x+' '+z.y+')'} color={z.owner==='red'?'#ff897e':'#73caff'}>
          <circle r=".68" fill="#10091e" stroke="currentColor" strokeWidth=".08"/><text textAnchor="middle" fill="currentColor" y=".265" fontWeight="bold" fontSize=".82">{i+1}</text>
        </g>)}
      </g>)}
    </svg>
    <div className="legend"><b>红方 ARTINX</b><span>28 m × 15 m　位置示意</span><b>蓝方 BRTINX</b></div>
    <div className="places">{markers.map(([kind,label],i)=><button key={kind} data-place={kind} aria-pressed={!i}><span>{i+1}</span>{label}</button>)}</div>
    <div aria-live="polite">{markers.map(([kind,label,body],i)=><p key={kind} hidden={!!i}><strong>{label}</strong>　{body}</p>)}</div>
  </div>
}

export function Score(){
  return <div className="calc">
    <h3>算算还差几秒</h3>
    <p>假设对手暂时不得分，你们一直守住下方选中的两座或四座控制点。拖动滑块，看什么时候可以反超。</p>
    <label>落后 <output id="gap">18</output> 点<input type="range" min="1" max="120" defaultValue="18" aria-label="控制度分差"/></label>
    <label><input type="checkbox" value="1" defaultChecked/> 同时控制两方前哨</label>
    <label><input type="checkbox" value="3"/> 同时控制两方基地</label>
    <p role="status">每秒增加 1 点，18 秒追平，守满 19 秒后领先。</p>
  </div>
}
