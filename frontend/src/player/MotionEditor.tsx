import {useEffect,useRef,useState} from 'react';
import {Play,Pause,RotateCcw} from 'lucide-react';
import {isAimControl,isTdt,tdtPreview} from './privateOptics';
import {motionKeys,motionLabel,type Motion,type Rig} from './privateRig';
import {options} from './options';

const tdtTracks=[
  ['Turret','大偏航'],['GunPitch','枪管俯仰'],['TdtPitchDrive','俯仰驱动'],['TdtPitchLink','俯仰连杆'],
  ['TdtPitchOutput','俯仰输出'],['TdtRollInput','横滚输入'],['Roll','横滚输出'],['TrimYaw','小偏航']
] as const;

function TdtTracks({rig,values,oblique,toggle}:{rig:Rig;values:number[];oblique:boolean;toggle:()=>void}){
  const start=tdtPreview(rig,oblique?20:0,oblique?30:0,0),end=tdtPreview(rig,0,0,1);
  return <section className="rig-track-list" aria-label="收低关节联动">
    <header><strong>联动关节</strong><button onClick={toggle} aria-pressed={oblique}>{oblique?'恢复水平起姿':'从偏航 30°、俯仰 20° 试动'}</button></header>
    <div className="rig-track-head"><b>机构 / 局部角度</b><b>起始</b><b>当前</b><b>收低</b></div>
    {tdtTracks.map(([name,label])=>{
      const i=rig.links.findIndex(l=>l.joint.name===name);
      if(i<0)return null;
      const j=rig.links[i].joint;
      const zero=j.rpy.reduce((v,x,k)=>v+x*j.axis[k],0);
      const angle=(v:number)=>Math.round((v+zero)*180/Math.PI)+'°';
      const manual=rig.motions?.some(m=>m.targets.some(t=>t.joint===name));
      const range=end[i]-start[i];
      const progress=range?Math.max(0,Math.min(1,(values[i]-start[i])/range)):0;
      return <div key={name} data-joint={name}>
        <b>{label}<small>{name}</small></b>
        <span>{angle(start[i])}</span><strong>{angle(values[i])}</strong><span>{manual||j.source!=='template'&&j.source!=='zero'?'自定':angle(end[i])}</span>
        {!manual&&!!range&&<i style={{width:100*progress+'%'}}/>}
      </div>;
    })}
    <p>起姿只用于预览。实车试驾从当前云台角度收低，挂点随机构运动。</p>
  </section>;
}

export function MotionEditor({rig,body,values,update,preview}:{
  rig:Rig;body:boolean;values:number[];update:(r:Rig)=>void;preview:(v:number[])=>void;
}){
  const actions=rig.motions??[];
  const timer=useRef(0);
  const [playing,play]=useState<Motion>();
  const [cursor,seek]=useState<{action:Motion;p:number;pose:number[]}>();
  const tdt=isTdt(rig);
  const [oblique,setOblique]=useState(false);
  const mounted=new Set<string>();
  for(const plate of Object.values(rig.mounts??{})){
    if(!plate)continue;
    for(let i=plate.link;i>=0;i=rig.links[i].joint.parent)if(!isAimControl(rig,rig.links[i].joint))mounted.add(rig.links[i].joint.name);
  }
  function stop(){
    cancelAnimationFrame(timer.current);
    play(undefined);
  }
  useEffect(()=>()=>cancelAnimationFrame(timer.current),[]);
  // The shared viewer also has a reset button outside this panel.
  useEffect(()=>{
    if(playing&&cursor&&cursor.pose!==values)stop();
  },[playing,cursor,values]);
  function pose(action:Motion,p:number,offset=oblique&&action.body){
    const frame=tdt?tdtPreview(rig,offset?20:0,offset?30:0,action.body?p:0):rig.links.map(l=>l.joint.bias);
    for(const t of action.targets){
      const index=rig.links.findIndex(l=>l.joint.name===t.joint);
      if(index<0||t.start>=t.end)continue;
      const j=rig.links[index].joint;
      const value=j.bias+(t.value-j.bias)*Math.max(0,Math.min(1,(p-t.start)/(t.end-t.start)));
      frame[index]=j.kind==='continuous'?value:Math.max(j.min,Math.min(j.max,value));
    }
    seek({action,p,pose:frame});
    preview(frame);
  }
  function start(action:Motion,from:number){
    stop();
    if(action===playing)return;
    const begin=performance.now(),duration=action.body?2000:Math.max(50,action.seconds*1000);
    pose(action,from);
    play(action);
    const tick=(now:number)=>{
      const p=Math.min(1,from+Math.max(0,now-begin)/duration);
      pose(action,p);
      if(p<1)timer.current=requestAnimationFrame(tick);
      else play(undefined);
    };
    timer.current=requestAnimationFrame(tick);
  }
  const occupied=new Set([...Object.values(options.keys),'KeyP','KeyI','KeyJ','KeyY']);
  for(const {joint} of rig.links){
    occupied.add(joint.source);
    if(joint.reverse)occupied.add(joint.reverse);
  }
  const available=motionKeys.filter(k=>!occupied.has(k)&&!actions.some(a=>a.key===k));
  const movable=rig.links.filter(l=>l.joint.kind!=='fixed');
  const unused=movable.filter(l=>!actions.some(a=>a.targets.some(t=>t.joint===l.joint.name)));
  function set(motions:Motion[]){
    stop();
    if(cursor&&cursor.pose===values){
      const i=actions.indexOf(cursor.action);
      if(i>=0&&motions.length===actions.length)pose(motions[i],cursor.p);
      else if(!motions.includes(cursor.action)){
        seek(undefined);
        preview(tdt?tdtPreview(rig,0,0,0):rig.links.map(l=>l.joint.bias));
      }
    }
    update({...rig,motions});
  }
  function add(low:boolean){
    set([...actions,{name:low?'收低过洞':'动作 '+(actions.length+1),body:low,key:'',seconds:.8,targets:[]}]);
  }
  return <div className="rig-motions">
    <h3>自定义动作</h3>
    <div className="rig-fields">
      {body&&<button disabled={actions.length>=5||actions.some(a=>a.body)} onClick={()=>add(true)}>添加收低 / 复位动作</button>}
      <button disabled={!unused.some(l=>!mounted.has(l.joint.name))||actions.length>=5} onClick={()=>add(false)}>添加关节动作</button>
    </div>
    <p>按一次执行，再按一次复位。最多 5 个动作，同一关节只分给一个动作。已占用的键不会出现在列表里。</p>
    {actions.map((a,i)=>{
      const p=cursor?.action===a&&cursor.pose===values?cursor.p:0;
      const active=playing===a;
      const linked=a.body&&tdt;
      const degrees=(joint:string)=>Math.round((values[rig.links.findIndex(l=>l.joint.name===joint)]??0)*180/Math.PI);
      const change=(patch:Partial<Motion>)=>set(actions.map((m,n)=>i===n?{...m,...patch}:m));
      const target=(index:number,patch:Partial<Motion['targets'][number]>)=>change({targets:a.targets.map((t,n)=>n===index?{...t,...patch}:t)});
      return <article key={i}>
        <div className="rig-fields">
          <label>动作名<input value={a.name} maxLength={40} onChange={e=>change({name:e.target.value})}/></label>
          <label>动作键<select value={a.key} onChange={e=>change({key:e.target.value})}>
            <option value="" disabled>选一个键</option>
            {motionKeys.filter(k=>k===a.key||available.includes(k)).map(k=><option key={k} value={k}>{motionLabel(k)}</option>)}
          </select></label>
          {!a.body&&<label>时长 / 秒<input type="number" min=".05" max="30" step=".05" value={a.seconds} onChange={e=>change({seconds:Number(e.target.value)})}/></label>}
          <button onClick={()=>set(actions.filter((_,n)=>n!==i))}>移除动作</button>
        </div>
        {a.body?<p>随基础机型收低和复位，受碰撞与净空限制。未单独配置的同名关节自动跟随。其他模型请添加关节目标。</p>:
          <p>只控制模型姿态，碰撞不变。用开始、结束百分比安排各关节先后顺序。</p>}
        <select aria-label={a.name+' 添加关节'} value="" onChange={e=>{
          const joint=e.target.value,index=rig.links.findIndex(l=>l.joint.name===joint);
          change({targets:[...a.targets,{joint,value:values[index],start:0,end:1}]});
        }}><option disabled value="">添加关节 · 取当前试动值</option>{unused.map(({joint:j})=><option key={j.name} value={j.name} disabled={mounted.has(j.name)}>{j.name}{mounted.has(j.name)?' · 模块挂点联动':''}</option>)}</select>
        {a.targets.map((t,k)=>{
          const j=rig.links.find(l=>l.joint.name===t.joint)!.joint;
          return <div className="rig-fields" key={t.joint}>
            <label>{t.joint} / {j.kind==='prismatic'?'m':'rad'}<input type="number" step="any" defaultValue={t.value} onChange={e=>target(k,{value:Number(e.target.value)})}/></label>
            <label>开始 %<input type="number" min="0" max="99" value={Math.round(100*t.start)} onChange={e=>target(k,{start:Number(e.target.value)/100})}/></label>
            <label>结束 %<input type="number" min="1" max="100" value={Math.round(100*t.end)} onChange={e=>target(k,{end:Number(e.target.value)/100})}/></label>
            <button aria-label={'移除 '+t.joint} onClick={()=>change({targets:a.targets.filter((_,n)=>n!==k)})}>×</button>
          </div>;
        })}
        {(linked||!!a.targets.length)?<div className="rig-playback">
          <div><strong>{a.body?'收低预览 · 2 秒演示':'动作预览 · '+a.seconds+' 秒'}</strong>
            <output>{Math.round(100*p)}%</output></div>
          <input type="range" min="0" max="100" aria-label={a.name+' 试动进度'} value={Math.round(100*p)}
            onChange={e=>{stop();pose(a,Number(e.target.value)/100);}}/>
          <div>
            <button className="rig-play" onClick={()=>start(a,p>=1?0:p)}>{active?<Pause/>:<Play/>}{active?'暂停':'播放动作'}</button>
            <button onClick={()=>{stop();pose(a,0);}}><RotateCcw/>复位</button>
            {linked&&<span>横滚 {degrees('Roll')}°　小偏航 {degrees('TrimYaw')}°</span>}
          </div>
        </div>:a.body?<p>原机联动请进入试驾查看。添加关节目标后可在此试动。</p>:null}
        {linked&&<TdtTracks rig={rig} values={values} oblique={oblique} toggle={()=>{
          stop();setOblique(!oblique);pose(a,0,!oblique);
        }}/>}
      </article>;
    })}
  </div>;
}
