import {gimbals,type Catalog} from './formation';
import {tr} from './options';
import './gimbalPicker.css';

function Rollers({three}:{three:boolean}){
  const wheels=three?[[8,9],[24,9],[16,23]]:[[7,16],[25,16]];
  return <svg viewBox="0 0 32 32" aria-hidden="true">
    {wheels.map(([x,y],i)=><g key={i}>
      <circle cx={x} cy={y} r="5.7" fill="none" stroke="currentColor" strokeWidth="2.5"/>
      <path d={`M${x-2.5} ${y}h5M${x} ${y-2.5}v5`} stroke="currentColor" strokeWidth="1.6"/>
    </g>)}
    <circle cx="16" cy={three?14:16} r="2" fill="currentColor"/>
  </svg>;
}

export function GimbalPicker({catalog,id,skin,choose}:{
  catalog:Catalog;id:number;skin?:string;choose:(id:string)=>void;
}){
  const heads=gimbals[id];
  if(!heads||!catalog.builtin_skins?.some(s=>s.base_model===id&&s.id===heads.three))return null;
  const three=skin===heads.three;
  const label=id===305?tr('平衡步兵云台','平衡步兵雲台','Balance gimbal','バランス歩兵ジンバル')
    :tr('哨兵云台','哨兵雲台','Sentry gimbal','哨兵ジンバル');
  return <div className="gimbal-picker" role="group" aria-label={label} data-three={three}>
    <div>
      <button aria-pressed={!three} onClick={()=>choose(heads.two)}>
        <Rollers three={false}/>{tr('二摩擦','二摩擦','Dual','2輪')}
      </button>
      <button aria-pressed={three} onClick={()=>choose(heads.three)}>
        <Rollers three/>{tr('三摩擦','三摩擦','Triple','3輪')}
      </button>
    </div>
    <small key={skin} aria-live="polite">{three?tr('散布半角减小 1/3','散布半角減小 1/3','⅓ less spread','散布半角を⅓縮小'):
      tr('标准散布','標準散布','Standard spread','標準散布')}</small>
  </div>;
}
