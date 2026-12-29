import type {Frame,Robot,TeamId} from './types';
import type {AssemblySnapshot} from './pilotHud';

export type MechanismKind='outpost'|'assembly';
export interface MechanismProgress {label:string;detail:string;progress:number}
const fraction=(value:number)=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
const operations:Record<string,string>={unloading:'出仓',positioning:'核心就位',inserting:'插入',lifting:'抬升',flipping:'上翻',translating:'平移',rotating:'旋转',verifying:'确认',buffered:'缓冲确认',complete:'已确认'};
const blocked:Record<string,string>={chassis_unstable:'请停稳底盘',arm_out_of_reach:'机械臂未到位',arm_misaligned:'请对准核心姿态',engineer_absent:'工程未到装配区'};

const pickupSteps:Record<string,string>={approaching:'对准能量单元外壁',gripping:'夹爪侧向抱紧外壁',lifting:'沿对称轴取出',stowing:'收入弹仓'};
const unloadSteps=['机械臂伸向弹仓','夹紧能量单元','从弹仓取出'];
export type OreProgress=MechanismProgress&{kind:'pick'|'exchange'};

// Both the driver's instrument and the outside camera read the same referee frame.
// A unit in the gripper can be cargo or part of an exchange, even at 100% pickup.
export function heavyOreProgress(frame:Frame,robot:Robot):OreProgress|null {
  if(robot.role!=='heavy'||frame.court.name!=='rmuc2027'||!robot.alive||frame.status==='finished')return null;
  const core:AssemblySnapshot|undefined=frame.assemblies?.[robot.team];
  if(core?.stage==='unloading'||core?.stage==='moving'){
    const unload=core.stage==='unloading';
    return {kind:'exchange',label:unload?'兑矿 · 出仓':'兑矿 · 定位',
      detail:unload?unloadSteps[core.unload_step]:'核心到位后才能插入',progress:fraction(core.operation_progress)};
  }
  if(core?.stage==='inserting'){
    // Level four publishes a single total across both cores. Each side can be on a different step.
    const detail=core.cores?.map(c=>(core.difficulty===4?(c.core===0?'己方 ':'借用 '):'')+
      (operations[c.operation]??'')).join(' · ')||'';
    return {kind:'exchange',label:`${core.difficulty}级兑矿`,detail,progress:fraction(core.progress)};
  }
  const grab=robot.unit_pickup;
  if(!grab||grab.from_bay||!pickupSteps[grab.stage])return null;
  return {kind:'pick',label:'取矿',detail:pickupSteps[grab.stage],progress:fraction(grab.progress)};
}

// Live play and replay use the same authoritative progress; no wall-clock timers.
export function mechanismProgress(frame:Frame,team:TeamId,kind:MechanismKind):MechanismProgress|null {
  if(kind==='outpost'){
    const outpost=frame.outposts?.[team],hold=outpost?.rebuild;
    if(!outpost||outpost.hp>0||!hold||hold.required<=0)return null;
    return {label:'前哨站重建',detail:`${hold.robot.split('-')[1]}号 · ${hold.elapsed.toFixed(1)} / ${hold.required.toFixed(1)} s`,progress:fraction(hold.progress)};
  }
  const core=frame.assemblies?.[team];
  if(!core||!['unloading','moving','inserting','buffered'].includes(core.stage))return null;
  const units=core.difficulty===4?2:1,unit=Math.min(units,(core.inserted_units||0)+1);
  return {label:`${core.difficulty}级兑矿 · ${operations[core.operation]||'操作中'}`,
    detail:`第 ${unit}/${units} 单元${core.requirements?` · ${core.requirements.name} / ${(core.requirements.tip_tolerance_m*1000).toFixed(0)} mm / ${core.requirements.tool_tolerance_deg}°`:''} · ${blocked[core.blocked_reason]||`本步 ${Math.round(fraction(core.operation_progress)*100)}%`}${core.stage==='buffered'?` · 缓冲 ${Math.max(0,(core.buffer_until||core.ready_at)-frame.time).toFixed(1)}s`:''}`,
    // The unload pre-stage has no core step to count, so its own bar is the arm taking the ore out.
    progress:fraction(core.stage==='unloading'?(core.operation_progress??0):core.progress)};
}
