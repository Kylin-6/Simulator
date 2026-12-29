import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Box,RotateCcw,SlidersHorizontal} from 'lucide-react';
import type {RobotHardware} from '../types';
import {touch} from '../mobile/device';
import {tr} from './options';
import {views,type Stage} from './hangarView';
import {shortcuts,travel,oreSteps,type Clip} from './showMotion';

export function stageHint(parts:boolean){
  if(touch)return parts?tr('拖动部件 · 拖空白转视角','拖動部件 · 拖空白轉視角','Drag parts · Orbit on empty space','部品をドラッグ · 余白で視点回転')
    :tr('拖动旋转与俯仰','拖曳旋轉與俯仰','Drag to orbit','ドラッグで視点移動');
  return parts?tr('左键点选部件 · 右键拖动视角','左鍵點選部件 · 右鍵拖曳視角','Left-click parts · Right-drag to orbit','左クリックで部品選択 · 右ドラッグで視点回転')
    :tr('右键拖动视角','右鍵拖曳視角','Right-drag to orbit','右ドラッグで視点回転');
}

function quickLabel(label:string){
  const names:Record<string,[string,string,string]>={
    '展臂':['展臂','Unfold','展開'],'双臂取矿':['雙臂取礦','Pick up','採取'],'安装模块':['安裝模組','Mount','装着'],
    '取矿':['取礦','Pick up','採取'],'兑矿':['兌礦','Exchange','交換'],'快换':['快換','Swap','換装'],
    '四级兑矿':['四級兌礦','Level 4','レベル4'],
    '机位 1 起降':['一號起降','Launch','離陸'],'平台升降':['平台升降','Lift','昇降'],'旋翼对转':['旋翼對轉','Rotors','ローター'],
    '过洞收展':['過洞收展','Fold','格納'],'四连杆悬挂':['四連桿懸掛','Suspension','サス'],
    '大跳':['大跳','Jump','ジャンプ'],'自行翻正':['自行翻正','Recover','復帰'],'云台横滚':['雲台橫滾','Roll','ロール'],
    '弹链传动':['彈鏈傳動','Feed','給弾'],'小轴微调':['小軸微調','Fine yaw','微調整'],
    '云台瞄准':['雲台瞄準','Aim','照準'],'云台俯仰':['雲台俯仰','Pitch','俯仰'],'底盘行驶':['底盤行駛','Drive','走行'],
    '云台偏航':['雲台偏航','Yaw','旋回'],'摩擦轮':['摩擦輪','Flywheels','ローラー'],'轮腿伸缩':['輪腿伸縮','Legs','脚伸縮'],
    '悬挂压缩':['懸掛壓縮','Suspension','サス'],'舵轮转向':['舵輪轉向','Steering','操舵'],'模块俯仰':['模組俯仰','Pitch','俯仰'],
    '腰部偏航':['腰部偏航','Waist','腰旋回'],'肩部偏航':['肩部偏航','Shoulder yaw','肩旋回'],'肩部抬升':['肩部抬升','Shoulder lift','肩昇降'],
    '基座偏航':['基座偏航','Base yaw','基部旋回'],'大臂俯仰':['大臂俯仰','Arm pitch','上腕俯仰'],'肘部齿轮':['肘部齒輪','Elbow gear','肘ギア'],
    '上臂旋转':['上臂旋轉','Arm roll','上腕回転'],'肘部屈伸':['肘部屈伸','Elbow','肘屈伸'],'前臂旋转':['前臂旋轉','Forearm','前腕回転'],
    '腕部俯仰':['腕部俯仰','Wrist pitch','手首俯仰'],'腕部旋转':['腕部旋轉','Wrist roll','手首回転'],
    '腕部带传动':['腕部帶傳動','Wrist belt','手首ベルト'],'夹爪开合':['夾爪開合','Gripper','グリッパー'],
  };
  return tr(label,...names[label]);
}

export function StageControls({model,stage,reduced,gallery,children}:{
  model:RobotHardware;stage:Stage;reduced:boolean;gallery:boolean;children?:ReactNode;
}){
  const {clips,pose,hover}=stage;
  const [expanded,expand]=useState(false);
  const [,refresh]=useState(0);
  const dial=useRef<HTMLInputElement>(null),value=useRef<HTMLOutputElement>(null);
  const steps=useRef<HTMLDivElement>(null);
  const hint=hover?[
    hover.x&&hover.x!==hover.y?'↔ '+quickLabel(hover.x.label):'',
    hover.y?'↕ '+quickLabel(hover.y.label):'',
  ].filter(Boolean).join('　'):'';
  useLayoutEffect(()=>{
    if(reduced&&pose.playing)pose.set(pose.active,pose.position,false);
  },[reduced,pose]);
  const operation=pose.active&&oreSteps[pose.active.label];
  useLayoutEffect(()=>{
    stage.changed=()=>refresh(n=>n+1);
    stage.readout=()=>{
      const n=Math.round(pose.position*1000);
      if(dial.current&&dial.current.valueAsNumber!==n)dial.current.valueAsNumber=n;
      const text=Math.round(n/10)+'%';
      if(value.current&&value.current.value!==text)value.current.value=text;
      if(steps.current&&operation&&pose.active){
        const time=pose.position*pose.active.duration;
        const index=operation.findIndex(([,end])=>time<=end+.001);
        const selected=steps.current.children[index];
        if(selected&&!selected.hasAttribute('aria-current')){
          steps.current.querySelector('[aria-current]')?.removeAttribute('aria-current');
          selected.setAttribute('aria-current','step');
        }
      }
    };
    stage.readout();
    return()=>{stage.changed=stage.readout=()=>{};};
  },[stage,pose,pose.active]);
  function choose(clip?:Clip){
    const same=clip===pose.active;
    if(clip&&(oreSteps[clip.label]||gallery&&clip.label==='弹链传动')){
      if(!same&&clip.label==='四级兑矿'&&stage.preset==='立体'&&!stage.detail)stage.select('工位');
      if(reduced)pose.set(clip,travel(clip).stop,false);
      else if(same&&pose.playing)pose.set(clip,pose.position,false);
      else pose.play(clip);
      stage.pulse++;stage.changed();stage.invalidate();
      return;
    }
    if(!clip||(!gallery&&same))pose.set(undefined,0,!reduced);
    else if(!gallery&&!reduced)pose.play(clip);
    else{
      const range=travel(clip);
      pose.set(clip,same&&pose.target>0?range.min:range.stop,!reduced);
    }
    stage.pulse++;
    stage.changed();stage.invalidate();
  }
  const button=(clip:Clip)=><button key={clip.label} aria-pressed={pose.active===clip} data-ore={!!oreSteps[clip.label]}
    onClick={()=>choose(clip)}>{gallery?clip.label:quickLabel(clip.label)}</button>;
  if(!gallery){
    const reset=tr('重置视角和姿态','重設視角與姿態','Reset view and pose','視点と姿勢をリセット');
    const actions=tr('机体动作','機體動作','Mechanisms','機構操作');
    const compact=!touch&&model.role!=='heavy';
    const clickTip=hover&&!reduced
      ?pose.playing&&pose.active===(hover.x??hover.y)?tr('单击暂停','點擊暫停','Click to pause','クリックで停止')
        :tr('单击播放','點擊播放','Click to play','クリックで再生'):'';
    return <div className="bay-quick" role="group" aria-label={actions}>
        {!!clips.length&&compact&&<button className="bay-toggle" title={actions} aria-label={actions} aria-expanded={expanded}
          onClick={()=>expand(!expanded)}><SlidersHorizontal size={16}/></button>}
        {!compact||expanded?shortcuts(clips).map(button):!!clips.length&&
          <span className="bay-drag-hint" data-active={!!hover||!!pose.active}>{hint||(pose.active?quickLabel(pose.active.label):
            stageHint(true))}{clickTip&&'　·　'+clickTip}</span>}
        <button title={reset} aria-label={reset} onClick={()=>{choose();stage.select('立体');}}><RotateCcw size={16}/></button>
      </div>;
  }
  return <>
    <div className="atlas-tools">
      <div role="group" aria-label="观察角度">{views.map(name=>
        <button key={name} aria-pressed={stage.preset===name} onClick={()=>stage.select(name)}>
          {name==='立体'&&<Box size={15}/>}{name}</button>)}
        {model.slot===2733&&<button aria-pressed={stage.coverOff} onClick={()=>stage.select(stage.coverOff?'立体':'拆盖')}>{stage.coverOff?'装回护盖':'拆盖查看'}</button>}
        {model.role==='heavy'&&<button aria-pressed={stage.preset==='工位'} onClick={()=>stage.select('工位')}>工位</button>}
      </div>
      <div role="group" aria-label="模型缩放">
        <button aria-label="缩小" disabled={stage.zoom<=.7} onClick={()=>stage.magnify(stage.zoom-.2)}>−</button>
        <button aria-label="还原大小" title="还原大小" onClick={()=>{stage.detail=undefined;stage.magnify(1);}}>{Math.round(stage.zoom*100)}%</button>
        <button aria-label="放大" disabled={stage.zoom>=3} onClick={()=>stage.magnify(stage.zoom+.2)}>＋</button>
      </div>
    </div>
    <section className="atlas-view">
      {children}
      {operation?<div ref={steps} className="atlas-steps" role="group" aria-label="装配步骤">
        {operation.map(([name,end])=><button key={name} onClick={()=>{
          const clip=pose.active!;
          pose.set(clip,end/clip.duration,false);stage.readout();stage.invalidate();
        }}>{name}</button>)}
      </div>:<small>{hint||stageHint(!!clips.length)}{!touch&&'　·　滚轮缩放'}　·　{stage.detail?'点倍率回到整车':'双击零件看特写'}</small>}
    </section>
    <section className="atlas-pose" aria-label="机构操控">
      <div className="pose-tools">
        <h3><SlidersHorizontal size={16}/>机构操控</h3>
        {pose.active?<label>
          <span>{pose.active.label}</span>
          <input type="range" data-sound="none" aria-label="调整姿态" min={travel(pose.active).min*1000} max="1000"
            defaultValue={Math.round(pose.position*1000)} ref={dial}
            onInput={e=>{
              const value=e.currentTarget.valueAsNumber/1000;
              if(pose.clock.held&&pose.active)pose.drag(pose.active,value);
              else pose.set(pose.active,value,false);
              stage.readout();stage.invalidate();
            }}/>
          <output ref={value}/>
        </label>:<small>直接拖动部件，或选动作调行程</small>}
        <button disabled={!pose.active} onClick={()=>choose()}><RotateCcw size={15}/>复位</button>
      </div>
      <div key={model.slot} className="pose-list">{clips.map(button)}</div>
    </section>
  </>;
}
