import {useEffect,useState,type RefObject} from 'react';
import type {DriverConnection} from './transport';
import './latency.css';

export type LinkSample={ms:number;peak:number;jitter:number|null;stale?:false}|{stale:true}|null;
type Link={label:string;host:boolean;name:string;ping?:LinkSample};
type Seat=RefObject<string|null>|(()=>string);

// This connection has no game commands or frame traffic. A blocked snapshot
// queue can be distinguished from a spike on the independent echo path.
function usePing(seat?:Seat){
  const [ping,setPing]=useState<LinkSample>(null);
  useEffect(()=>{
    let alive=true,socket:WebSocket|undefined,deadline=0,retry=0;
    function connect(){
      if(!alive)return;
      const ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/api/lan/ping`);
      socket=ws;
      function lost(){
        if(!alive||socket!==ws)return;
        socket=undefined;
        window.clearTimeout(deadline);
        setPing({stale:true});
        ws.close();
        retry=window.setTimeout(connect,1800);
      }
      deadline=window.setTimeout(lost,5500);
      ws.onclose=ws.onerror=lost;
      ws.onmessage=event=>{
        if(!alive||socket!==ws)return;
        try{
          const data=JSON.parse(event.data);
          if(typeof data.probe==='string'){
            const id=typeof seat==='function'?seat():seat?.current;
            ws.send(JSON.stringify({probe:data.probe,player_id:id??undefined}));
          }else if(Number.isFinite(data.ping?.ms)){
            window.clearTimeout(deadline);
            deadline=window.setTimeout(lost,4000);
            setPing(data.ping);
          }
        }catch{lost();}
      };
    }
    connect();
    return()=>{alive=false;window.clearTimeout(deadline);window.clearTimeout(retry);socket?.close();};
  },[seat]);
  return ping;
}
const current=(p?:LinkSample)=>!p?'待测':p.stale?'超时':p.ms+' ms';
const tone=(p?:LinkSample)=>!p?'':p.stale||p.ms>=240?'bad':p.ms>=150?'slow':'good';
const ms=(value?:number|null)=>value==null?'—':Math.round(value)+' ms';

export function PlayerPing({sample}:{sample?:LinkSample}){
  return <span className="br-ping" aria-label={`Ping ${current(sample)}`} data-link={tone(sample)}>{current(sample)}</span>;
}

export function RoomLatency({token,links=[],offline,hidden}:{token:RefObject<string|null>;links?:Link[];offline?:boolean;hidden?:boolean}){
  const ping=usePing(token);
  if(hidden)return null;
  const host=links.find(l=>l.host);
  const read=(l:Link)=>offline?{stale:true as const}:l.ping;
  return <details className="room-latency">
    <summary>
      <span>本机 ↔ 服务器　<b data-link={tone(ping)}>{current(ping)}</b></span>
      {host&&<span>房主 ↔ 服务器　<b data-link={tone(read(host))}>{current(read(host))}</b></span>}
      <em>实时 Ping · {links.length} 席</em>
    </summary>
    <div className="link-grid">
      <strong>服务器 ↔ 客户端</strong><span>当前</span><span>抖动</span><span>峰值</span>
      {[{label:'本机',host:false,name:'',ping},...links].map((l,i)=>{
        const p=i===0?ping:read(l);
        return <div key={i}>
          <strong>{l.host?'房主 · ':''}{l.label}　{l.name}</strong>
          <b data-link={tone(p)}>{current(p)}</b>
          <span>{ms(p&&!p.stale?p.jitter:null)}</span>
          <span>{ms(p&&!p.stale?p.peak:null)}</span>
        </div>;
      })}
    </div>
    <p>服务器每秒测一次往返时间。抖动为近 30 秒相邻样本的平均差值，峰值为这段时间内的最高延迟。</p>
  </details>;
}

export function DriveLatency({network,seat,offline,open}:{network:NonNullable<DriverConnection['network']>;seat?:()=>string;offline:boolean;open:boolean}){
  const ping=usePing(seat);
  const [stats,setStats]=useState(network.read);
  useEffect(()=>{
    const timer=window.setInterval(()=>setStats(network.read()),500);
    return()=>window.clearInterval(timer);
  },[network]);
  const issue=offline?'快照重连中':stats.issueAgeMs<4000?stats.lastIssue:
    (stats.snapshotAgeMs??0)>350?'快照等待 '+ms(stats.snapshotAgeMs):null;
  return <div className="drive-latency">
    <b data-link={tone(ping)}>Ping {current(ping)}</b>
    {issue&&<strong>{issue}</strong>}
    {(open||issue)&&<>
      <span>抖动 {ms(ping&&!ping.stale?ping.jitter:null)} · 峰值 {ms(ping&&!ping.stale?ping.peak:null)}</span>
      <span>指令 {ms(stats.rttMs)} · 重连 {stats.reconnects}</span>
      <span>过期 {stats.staleInputs} · 确认超时 {stats.inputTimeouts}</span>
    </>}
  </div>;
}
