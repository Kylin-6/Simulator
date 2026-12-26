import type {Frame,MatchEvent,RenderFeed,ServerState} from './types';

// Snapshots behind the live pace slope. Twenty-four is about 1.2 s of stream: long enough for the
// slope's arrival noise to fall under a percent, short enough to follow a real speed change.
const PACE_WINDOW=24;
export type PaceMark={t:number;tick:number};

// A control change or a reconnect can deliver another snapshot of the same
// physics tick. Keep the two distinct poses and their original arrival clock.
export function liveSnapshotFeed(current:RenderFeed,state:ServerState,events:MatchEvent[],marks:PaceMark[],now:number):RenderFeed{
  const {frame,speed}=state,generation='live:'+state.match_id;
  const prior=!current.replay&&current.generation===generation?current.frame:null;
  const paused=state.paused||frame.status!=='running';
  const rolling=!!prior&&!paused&&!current.paused;
  const repeat=rolling&&prior.tick===frame.tick;
  if(repeat&&speed===current.speed&&!events.length)return current;
  if(!rolling||speed!==current.speed)marks.length=0;
  if(!paused&&!repeat){
    marks.push({t:now,tick:frame.tick});
    if(marks.length>PACE_WINDOW)marks.shift();
  }
  // A skipped snapshot spans several ticks. Measure milliseconds per engine
  // tick over the window so the playhead keeps its rate across the gap.
  const first=marks[0],last=marks[marks.length-1];
  const pace=marks.length>2&&last.tick>first.tick
    ?Math.min(400,Math.max(8,(last.t-first.t)/(last.tick-first.tick)))
    :(frame.dt??.05)*1000/speed;
  const previous=repeat?current.previous:prior&&frame.tick>prior.tick?prior:null;
  return {frame,previous,received:repeat?current.received:now,speed,paused,
    events:repeat&&!events.length?current.events:events,generation,replay:false,pace,jitterMs:state.jitterMs};
}

// See rmuc_arena/lan_wire.py. A reset needs no dictionary: all indices
// refer to the previous projected frame on this ordered connection only.
export function unpackPose(previous:Frame,changes:Record<string,unknown[]>):Partial<Frame>{
  const result:Record<string,unknown>={};
  for(const [field,packet] of Object.entries(changes)){
    if(!['robots','outposts','runes','projectiles','radar'].includes(field))throw Error('pose field');
    const bytes=atob(packet[0] as string);
    let pos=0,literal=1;
    function uint(){
      let n=0;
      for(let factor=1;factor<=2**49&&pos<bytes.length;factor*=128){
        const b=bytes.charCodeAt(pos++);
        n+=(b&127)*factor;
        if(b<128&&Number.isSafeInteger(n))return n;
      }
      throw Error('pose integer');
    }
    function patch(base:any):unknown{
      const array=Array.isArray(base),keys=array?null:Object.keys(base).sort();
      const copy=array?base.slice():{...base};
      let index=0;
      for(let tag=uint();tag;tag=uint()){
        index+=Math.floor(tag/8);
        const code=tag%8;
        if(index>=(keys?keys.length:base.length)||code<1||code>5)throw Error('pose index');
        const key=keys?keys[index]:index,old=base[key];
        index++;
        if(code===1)copy[key]=packet[literal++];
        else if(code===2)copy[key]=patch(old);
        else{
          const scale=code===3?10000:code===4?1000:100;
          const read=(v:number)=>{
            const n=uint(),delta=n%2?-(n+1)/2:n/2;
            return (Math.floor(v*scale+.5)+delta)/scale;
          };
          copy[key]=Array.isArray(old)?old.map(read):read(old);
        }
      }
      return copy;
    }
    result[field]=patch(previous[field as keyof Frame]);
    if(pos!==bytes.length||literal!==packet.length)throw Error('pose length');
  }
  return result;
}

// One subscription per mounted mode. A new connection must receive its own
// static frame, even when both rooms happen to be idle with a null match id.
export function subscribeSnapshots(path:string,accept:(state:ServerState)=>void,onConnection:(online:boolean)=>void,
  subscription?:{hello:object;expired:()=>void}):()=>void{
  let socket:WebSocket|undefined,retry:number|undefined,disposed=false;
  const connect=()=>{
    const stream=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}${path}`);
    socket=stream;
    let cached:{match_id:string|null;frame:Partial<Frame>}|undefined;
    let online=false,base:ServerState|undefined,offered=false,packed=false;
    if(subscription)stream.onopen=()=>{if(!disposed)stream.send(JSON.stringify(subscription.hello));};
    stream.onmessage=event=>{
      if(disposed||stream!==socket)return;
      const message=JSON.parse(event.data);
      if(message.type==='static'){cached=message.state;offered=message.pose_version===1;return;}
      if(message.type!=='snapshot')return;
      const state:ServerState=message.state;
      if(subscription){
        state.wireChars=event.data.length;
        if(message.input_ack)state.input_ack=message.input_ack;
        if(state.base_revision!==undefined){
          if(!base||base.revision!==state.base_revision||base.match_id!==state.match_id){stream.close();return;}
          state.metadata=base.metadata;
          if(message.state.pose){
            try{
              state.frame={...base.frame,...state.frame,...unpackPose(base.frame,message.state.pose)};
              state.events??=state.frame.events;
              delete message.state.pose;
            }catch{stream.close();return;}
          }else{
            if(base.frame.robots.length!==state.frame.robots.length){stream.close();return;}
            const robots=base.frame.robots.map((robot,i)=>{
              const change=message.state.frame.robots[i];
              return change.replace??{...robot,...change.patch};
            });
            state.frame={...base.frame,...state.frame,robots};
          }
        }
        // Keep a pristine wire baseline apart from local presentation overrides.
        base={...state};
        state.frame={...state.frame,robots:state.frame.robots.map(robot=>({...robot}))};
      }
      if(!state.frame.arena){
        // A new match can start between the server's static and live reads.
        // Never render it against the previous map. Reconnect for the full pair.
        if(!cached||cached.match_id!==state.match_id||!cached.frame.arena){stream.close();return;}
        state.frame={...state.frame,...cached.frame};
      }
      accept(state);
      if(subscription&&state.busy&&stream.readyState===WebSocket.OPEN){
        stream.send(JSON.stringify(packed?state.revision:
          offered?{seen:state.revision,packed:true}:{seen:state.revision}));
        packed=offered;
      }
      if(subscription&&!state.busy){
        // A completed LAN session must not follow a new match into another lobby.
        disposed=true;stream.close();return;
      }
      if(!online){online=true;onConnection(true);}
    };
    stream.onerror=()=>stream.close();
    stream.onclose=event=>{
      if(disposed||stream!==socket)return;
      if(subscription&&event.code===1008){subscription.expired();return;}
      onConnection(false);
      retry=window.setTimeout(connect,1500);
    };
  };
  connect();
  return()=>{disposed=true;window.clearTimeout(retry);socket?.close();};
}

