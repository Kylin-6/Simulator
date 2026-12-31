import {useState} from 'react';
import {Html,Line} from '@react-three/drei';
import {Quaternion,Vector3} from 'three';
import {isTdt,localPose,mountNames,reparent,tdtPreview} from './privateOptics';
import {mountKeys,type MountKey,type Plate,type Rig} from './privateRig';

const colors={aim:'#64e5ff',vt03:'#b9ff60',speed:'#ffb968'};
const format=(n:number)=>String(Number(n.toFixed(2)));
const mm=(v:Vector3)=>[v.x,-v.z,v.y].map(x=>format(1000*x)).join(' / ');
const direction=(v:Vector3)=>[v.x,-v.z,v.y].map(format).join(' / ');

export function MountMarkers({rig,values,focus}:{rig:Rig;values:number[];focus:boolean}){
  return <>{mountKeys.map(k=>{
    const p=rig.mounts?.[k];
    if(!p)return null;
    const {center,forward}=localPose(rig,p,values);
    const length=k==='speed'?.105:k==='aim'?.08:.14;
    const tip=center.clone().addScaledVector(forward,length);
    const color=colors[k];
    return <group key={k}>
      <mesh position={center} renderOrder={90}><sphereGeometry args={[.007,18,12]}/><meshBasicMaterial color={color} depthTest={false} transparent/></mesh>
      <Line points={[center,tip]} color={color} lineWidth={2} depthTest={false} transparent renderOrder={89}/>
      <mesh position={tip} quaternion={new Quaternion().setFromUnitVectors(new Vector3(0,1,0),forward)} renderOrder={90}>
        <coneGeometry args={[.009,.023,12]}/><meshBasicMaterial color={color} depthTest={false} transparent/>
      </mesh>
      {focus&&<Html position={center} style={{pointerEvents:'none'}} zIndexRange={[3,1]}>
        <span className={'mount-pin pin-'+k} style={{color}}>{mountNames[k]}</span>
      </Html>}
    </group>;
  })}</>;
}

export function MountEditor({rig,values,preview,pick,choose,update}:{
  rig:Rig;values:number[];preview:(a:number[])=>void;pick?:MountKey;choose:(key?:MountKey)=>void;
  update:(next:Rig)=>void;
}){
  const [key,select]=useState<MountKey>('aim');
  const p=rig.mounts?.[key],name=mountNames[key];
  const count=mountKeys.filter(k=>rig.mounts?.[k]).length;
  function assign(p?:Plate){
    const mounts={...rig.mounts};
    if(p)mounts[key]=p;
    else delete mounts[key];
    update({...rig,mounts});
    choose();
  }
  function adjust(axis:'yaw'|'pitch'|'roll',angle:number){
    if(!p)return;
    const f=new Vector3(...p.normal),u=new Vector3(...p.up);
    const around=axis==='yaw'?u:axis==='pitch'?f.clone().cross(u).normalize():f;
    const q=new Quaternion().setFromAxisAngle(around,angle*Math.PI/180);
    assign({...p,normal:f.applyQuaternion(q).normalize().toArray(),up:u.applyQuaternion(q).normalize().toArray()});
  }
  return <div className="mount-editor">
    <h3>模块定位　{count} / 3</h3>
    <p>车体坐标 · 前 / 左 / 上（mm）　箭头表示朝向</p>
    {mountKeys.map(k=>{
      const pos=rig.mounts?.[k],joint=pos&&rig.links[pos.link].joint;
      const pose=pos&&localPose(rig,pos,values);
      return <button key={k} className="mount-row" data-mount={k} aria-pressed={key===k}
        onClick={()=>{select(k);choose();}}>
        <b style={{color:colors[k]}}>{mountNames[k]}</b><span>{joint?.name||(joint?'根连杆':'未标定')}</span>
        <strong>{pose?mm(pose.center):'沿用基础机型'}</strong>
      </button>;
    })}
    {rig.mounts?.aim&&rig.mounts.vt03&&rig.mounts.aim.link===rig.mounts.vt03.link&&
      rig.mounts.aim.xyz.every((x,i)=>x===rig.mounts!.vt03!.xyz[i])&&<p>当前两路共用光心。如有独立自瞄相机，请单独标定。</p>}
    {isTdt(rig)&&<div className="rig-plates mount-poses">
      <button onClick={()=>preview(tdtPreview(rig,0,0,0))}>水平 0°</button>
      <button onClick={()=>preview(tdtPreview(rig,25,0,0))}>俯仰 +25°</button>
      <button onClick={()=>preview(tdtPreview(rig,0,45,0))}>大 Yaw 45°</button>
      <button onClick={()=>preview(tdtPreview(rig,0,0,1))}>收低</button>
      <button onClick={()=>preview(rig.links.map(l=>l.joint.bias))}>文件初姿</button>
    </div>}
    <div className="rig-plates">
      <button aria-pressed={!!pick} onClick={()=>choose(pick?undefined:key)}>{pick?'取消点选':'点选'+name+(key==='speed'?'出口':'光心')}</button>
      {p?<button onClick={()=>assign()}>沿用基础机型</button>:
        <button onClick={()=>assign({link:0,xyz:[0,0,0],normal:[1,0,0],up:[0,0,1]})}>从根坐标填写</button>}
    </div>
    {pick&&<p className="rig-bindings">在模型上点{key==='speed'?'测速管出口端面':'镜头正面'}，随后校正局部坐标和朝向。</p>}
    {p&&<div className="mount-calibration">
      <label>挂点关节 · 切换时保持当前位姿（mm）<select aria-label="模块挂点" value={p.link} onChange={e=>assign(reparent(rig,p,Number(e.target.value),values))}>
        {rig.links.map(({joint},i)=><option key={i} value={i}>{joint.name||'根连杆'}</option>)}
      </select></label>
      <div className="rig-fields" key={key+p.link}>
        {p.xyz.map((v,i)=><label key={i}>{'XYZ'[i]}<input type="number" aria-label={name+' 局部 '+'XYZ'[i]} step=".1"
          key={v} defaultValue={format(v*1000)} onBlur={e=>{
            if(e.target.value===''||!Number.isFinite(e.target.valueAsNumber)){e.target.value=format(v*1000);return;}
            if(e.target.value!==format(v*1000))assign({...p,xyz:p.xyz.map((x,k)=>k===i?e.target.valueAsNumber/1000:x) as Plate['xyz']});
          }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>)}
        {key==='speed'&&<label>弹心前移<input type="number" min="0" max="100" step=".1" value={format((rig.exitOffset??0)*1000)}
          onChange={e=>update({...rig,exitOffset:Number(e.target.value)/1000})}/></label>}
      </div>
      <p>车体朝向　{direction(localPose(rig,p,values).forward)}{key==='speed'&&<>　弹心　{mm(localPose(rig,p,values).center.addScaledVector(localPose(rig,p,values).forward,rig.exitOffset??0))}</>}</p>
      <details><summary>调整模块朝向</summary>
        <div className="rig-plates">{(['yaw','pitch','roll'] as const).map((axis,i)=><label key={axis}>{['偏航','俯仰','横滚'][i]}增量（°）
          <input type="number" step="1" defaultValue="0" onBlur={e=>{const x=e.target.valueAsNumber;if(Number.isFinite(x)&&x)adjust(axis,x);e.target.value='0';}}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>)}</div>
      </details>
    </div>}
    <p>局部坐标沿所选关节轴。点选给出表面位置，光心或空心管出口需要按图纸校正。未标定项沿用基础机型。</p>
  </div>;
}
