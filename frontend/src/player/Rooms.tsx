import {useState} from 'react';
import {ArrowRight,ChevronLeft,LockKeyhole,Plus,Settings2,Users} from 'lucide-react';
import {RMUL_MAP} from '../types';
import './rooms.css';

export type Channel={id:string;name:string;locked:boolean;busy:boolean;league:boolean;players:number;watching:number;reserved:boolean;mine?:boolean;code?:string};
type Props={rooms?:Channel[];channel?:Channel;pending:boolean;error:string;send:(body:object)=>Promise<boolean>};

export function Rooms({rooms,channel,pending,error,send}:Props){
  const [edit,setEdit]=useState(false),[name,setName]=useState(channel?.name??''),[locked,setLocked]=useState(channel?.locked??false);
  const [league,setLeague]=useState(false),[selected,setSelected]=useState(''),[code,setCode]=useState('');
  const target=rooms?.find(r=>r.id===selected);
  const full=(rooms?.length??0)>=10;
  const form=<form className="room-form" onSubmit={async e=>{
    e.preventDefault();
    if(await send({directory:channel?'edit':'create',id:channel?.id,name:name.trim(),locked,...(league?{map:RMUL_MAP}:{})}))setEdit(false);
  }}>
    <h3>{channel?'房间设置':'创建房间'}</h3>
    <label>房间名<input required maxLength={24} placeholder="输入房间名" value={name} onChange={e=>setName(e.target.value)}/></label>
    {!channel&&<div className="room-mode">{['RMUC  5V5','RMUL  3V3'].map((t,i)=><button key={t} type="button" aria-pressed={league===!!i} onClick={()=>setLeague(!!i)}>{t}</button>)}</div>}
    <label className="room-check"><input type="checkbox" checked={locked} onChange={e=>setLocked(e.target.checked)}/>需要邀请码</label>
    <small>{locked?'系统生成六位数字，房主可查看并分享。':'大厅里的玩家可以直接加入。'}</small>
    <button className="room-go" disabled={pending||!name.trim()||(!channel&&full)}>{channel?'保存设置':full?'房间已满':'创建房间'}<Plus size={16}/></button>
  </form>;
  if(channel)return <section className="rooms">
    <div className="room-bar">
      <button disabled={pending} onClick={()=>void send({directory:'exit',id:channel.id})}><ChevronLeft size={16}/>房间列表</button>
      <strong>{channel.name}</strong>
      {channel.locked&&<span><LockKeyhole size={15}/>{channel.code?'邀请码 '+channel.code:'邀请加入'}</span>}
      {channel.mine&&<button onClick={()=>{setName(channel.name);setLocked(channel.locked);setEdit(!edit)}}><Settings2 size={16}/>{edit?'取消':'房间设置'}</button>}
    </div>
    {edit&&channel.mine&&form}
    {error&&<p role="alert">{error}</p>}
  </section>;
  return <section className="rooms">
    <div className="room-bar"><h1>云房间</h1><span>{rooms?.length} / 10 间</span></div>
    {error&&<p role="alert">{error}</p>}
    <div className="room-layout"><div>
      {!rooms?.length&&<div className="room-empty"><Users size={30}/><strong>还没有房间</strong>创建一间房，邀请队友加入。</div>}
      {rooms?.map(r=><div key={r.id} className="room-row">
        <div><small>{r.league?'RMUL  3V3':'RMUC  5V5'}　·　{r.busy?'比赛中':r.reserved?'房主选席中':'备战中'}</small>
          <strong>{r.name} {r.locked&&<LockKeyhole size={15} aria-label="需要邀请码"/>}</strong></div>
        <span><Users size={15}/>{r.players} / {r.league?6:10}　观战 {r.watching}/4</span>
        <button disabled={pending} onClick={()=>{if(r.locked){setSelected(r.id);setCode('')}else void send({directory:'enter',id:r.id})}}>{r.locked?'输入邀请码':'进入'}<ArrowRight size={15}/></button>
        {target===r&&<form className="room-pin" onSubmit={e=>{e.preventDefault();void send({directory:'enter',id:r.id,code})}}>
          <input autoFocus aria-label="邀请码" inputMode="numeric" maxLength={6} placeholder="六位邀请码" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
          <button className="room-go" disabled={pending||code.length!==6}>加入</button>
          <button type="button" onClick={()=>setSelected('')}>取消</button>
        </form>}
      </div>)}
    </div>{form}</div>
  </section>
}
