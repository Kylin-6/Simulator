import type {MatchEvent,Robot} from './types';

// Player hardware IDs, not field positions. Keep the two folding mechanisms
// distinct even though they share the same progress field.
const machines:Partial<Record<number,InterfaceCue>>={
  2711:'tool',2712:'twin',305:'balance',2733:'slide',2734:'njust',2735:'origin',2771:'linkage',2773:'dualYaw',2774:'tdt',
  2736:'taurus',2737:'rail',2738:'swing',2775:'taurusGuard',2776:'chaserGuard',
  2761:'quadBay',2762:'armoredBay',2763:'tripleBay'
};
export const modelSound=(model:number):InterfaceCue=>machines[model]??'select';

export function mechanismSound(previous:Robot|undefined,now:Robot,events:MatchEvent[],previousTick:number):InterfaceCue|null{
  if(!previous||previous.id!==now.id||previous.model_slot!==now.model_slot||
      !previous.alive||!now.alive||now.red_card)return null;
  const a=previous.transform_progress,b=now.transform_progress;
  if(now.transform_allowed&&a!=null&&b!=null){
    const dual=now.model_slot===2773||now.model_slot===2774||now.model_slot===2775;
    if(a<1-1e-8&&b>=1-1e-8)return dual?'yawFold':'fold';
    if(a>1e-8&&b<=1e-8)return dual?'yawOpen':'unfold';
  }
  // Only newly received referee events can trigger these. Firing, hits, ore
  // pickup, exchange, takeoff and assembly already have their own match voices.
  for(const e of events){
    // Engine::event stamps the start of the step, before the published tick
    // increments. An event at previousTick belongs to the new frame.
    if(e.robot!==now.id||e.tick<previousTick)continue;
    switch(e.type){
      case 'jump':return 'jump';
      case 'step_climb':return now.model_slot===2771?'paw':'step';
      case 'self_righted':return 'latch';
      case 'launcher_installed':return 'mount';
      case 'unit_returned':if(e.reason==='station')return 'release';break;
      case 'posture':return now.model_slot===2773||now.model_slot===2774||now.model_slot===2775?'yawLock':'stance';
    }
  }
  return null;
}

// Offline in miniature: a damped metal impact, a bank of geared motor
// partials and filtered air. Each cue becomes a single cached mono buffer.
type Tools={
  tap:(ms:number,hz:number,level:number,span?:number)=>void;
  motor:(ms:number,span:number,from:number,to:number,level:number)=>void;
  air:(ms:number,span:number,level:number,cutoff?:number)=>void;
};
const shapes={
  hover:({tap})=>tap(0,1610,.25,22),
  click:({tap,air})=>{tap(0,720,.78,44);tap(9,1750,.34,24);air(0,16,.3);},
  select:({tap,motor})=>{tap(0,490,.56,50);motor(1,49,880,1430,.18);tap(36,1260,.46,34);},
  confirm:({air,tap,motor})=>{air(0,63,.23);motor(0,82,412,1260,.29);tap(0,368,.69,64);tap(67,1040,.65,77);},
  back:({motor,tap})=>{motor(0,80,835,262,.3);tap(3,925,.58,40);tap(62,320,.5,59);},
  open:({motor,air,tap})=>{tap(0,428,.62,70);air(4,101,.4);motor(4,102,230,718,.28);},
  success:({tap,motor})=>{motor(0,122,455,1430,.28);tap(102,690,.63,85);},
  error:({tap,air})=>{tap(0,194,.64,86);air(0,65,.25);tap(84,165,.55,91);},
  tool:({tap,motor,air})=>{tap(0,225,.8,106);motor(8,153,164,520,.28);air(94,102,.44);tap(159,365,.72,84);},
  twin:({tap,motor,air})=>{motor(0,154,142,362,.32);air(40,167,.45,1300);tap(77,215,.85,112);tap(167,183,.95,127);},
  balance:({tap,motor,air})=>{tap(0,584,.6,64);motor(4,120,256,932,.3);air(49,92,.41);tap(121,460,.43,55);},
  slide:({tap,motor,air})=>{air(0,147,.48);motor(0,128,1060,363,.24);tap(104,660,.65,64);tap(136,432,.62,57);},
  linkage:({tap,air})=>{tap(0,362,.73,92);tap(39,760,.32,39);air(20,140,.42,1400);tap(125,255,.85,116);tap(157,644,.38,50);},
  dualYaw:({tap,motor,air})=>{motor(0,147,210,704,.27);motor(68,128,1310,532,.21);air(29,163,.34);tap(186,715,.76,65);},
  // NJUST suspension pairs, ORIGIN gas strut and TDT roll lock.
  njust:({tap,motor,air})=>{motor(0,105,810,318,.29);air(12,99,.29,2100);tap(76,535,.66,62);tap(114,535,.53,68);},
  origin:({tap,motor,air})=>{tap(0,286,.68,79);air(11,178,.53,1550);motor(49,125,220,635,.23);tap(174,403,.72,84);},
  tdt:({tap,motor,air})=>{motor(0,152,188,444,.31);motor(61,113,1170,580,.22);air(95,98,.29);tap(163,864,.43,46);tap(196,294,.79,98);},
  taurus:({tap,motor})=>{motor(0,108,340,920,.24);tap(83,568,.69,60);tap(119,316,.65,82);},
  rail:({tap,air})=>{air(0,125,.4,1800);tap(27,935,.48,57);tap(112,416,.78,85);},
  swing:({tap,motor})=>{motor(5,120,591,212,.27);for(let i=0;i<4;i++)tap(84+i*18,352+i*29,.48,63);},
  taurusGuard:({tap,motor})=>{motor(0,145,279,650,.29);motor(64,113,952,447,.26);tap(162,329,.77,89);},
  chaserGuard:({tap,air,motor})=>{air(0,72,.34);motor(31,136,892,348,.28);tap(116,530,.71,64);tap(162,268,.78,111);},
  quadBay:tools=>bay(tools,4,850),
  tripleBay:tools=>bay(tools,3,660),
  armoredBay:tools=>bay(tools,2,466),
  jump:({tap,motor,air})=>{tap(0,157,.87,115);motor(0,112,187,730,.29);air(12,169,.64,1850);},
  step:({tap,air})=>{air(0,74,.41,1200);tap(31,251,.73,77);},
  paw:({tap,air})=>{tap(0,295,.72,76);tap(52,219,.78,78);air(17,87,.42,1400);},
  latch:({tap,air})=>{tap(0,346,.73,80);air(0,78,.37);tap(57,563,.56,59);},
  mount:({tap,air})=>{tap(0,301,.58,85);air(0,117,.6);tap(97,167,.96,165);tap(114,610,.51,74);},
  release:({tap,air})=>{tap(0,463,.74,82);air(0,127,.44);},
  stance:({tap,motor})=>{tap(0,390,.55,60);motor(5,69,225,509,.29);tap(68,279,.75,90);},
  yawLock:({tap,motor})=>{motor(0,91,409,910,.26);motor(28,68,1080,653,.16);tap(85,580,.7,49);},
  fold:({motor,tap})=>{motor(0,100,934,346,.3);tap(88,368,.8,90);},
  unfold:({motor,tap})=>{motor(0,101,325,911,.28);tap(86,724,.73,73);},
  yawFold:({motor,tap})=>{motor(0,118,727,221,.3);motor(35,97,1260,431,.19);tap(120,331,.81,90);},
  yawOpen:({motor,tap})=>{motor(0,108,223,698,.27);motor(24,112,430,1320,.21);tap(129,635,.73,68);}
} satisfies Record<string,(tools:Tools)=>void>;
export type InterfaceCue=keyof typeof shapes;

function bay({tap,motor,air}:Tools,count:number,speed:number){
  motor(0,245,133,speed,.27);
  air(7,245,.63,2350);
  for(let i=0;i<count;i++)tap(15+i*183/count,speed*.55,.56,54);
}

export function soundBuffer(context:BaseAudioContext,cue:InterfaceCue){
  const rate=24000,rad=2*Math.PI/rate;
  const pcm=new Float32Array(rate*.36);
  let length=0,seed=74137;
  function layer(start:number,span:number,sample:(i:number,x:number)=>number){
    const offset=start*24,n=span*24;
    length=Math.max(length,offset+n);
    for(let i=0;i<n;i++)pcm[offset+i]+=sample(i,i/n)*Math.min(1,i/19,(n-i-1)/60);
  }
  shapes[cue]({
    tap(start,hz,level,span=64){
      layer(start,span,(i,x)=>{
        const t=rad*i*hz;
        return level*Math.exp(-5.8*x)*(Math.sin(t)+.38*Math.sin(2.73*t)+.21*Math.sin(4.16*t));
      });
    },
    motor(start,span,from,to,level){
      let phase=0;
      layer(start,span,(i,x)=>{
        phase+=rad*(from+(to-from)*x)*(1+.014*Math.sin(i*rad*53));
        return level*Math.sin(Math.PI*x)*(.84*Math.sin(phase)+.26*Math.sin(phase*2.01)+.17*Math.sin(phase*4.05));
      });
    },
    air(start,span,level,cutoff=3200){
      let low=0,body=0;
      const k=1-Math.exp(-rad*cutoff);
      layer(start,span,(_,x)=>{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        low+=k*(seed/2147483648-1-low);body+=.082*(low-body);
        return level*(low-body)*Math.sin(Math.PI*x)*(1-.55*x);
      });
    }
  });
  const buffer=context.createBuffer(1,length,rate),out=buffer.getChannelData(0);
  for(let i=0;i<length;i++)out[i]=Math.tanh(pcm[i]*1.27);
  return buffer;
}
