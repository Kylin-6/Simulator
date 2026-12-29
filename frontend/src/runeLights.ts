export interface RuneLightState {
  status:string;
  mode?:string;
  active_until?:number;
  relight_at?:number;
  rounds?:number;
  activated_arms?:number[];
  lit?:number[];
  targets?:{arm:number;hit?:boolean;lit?:boolean}[];
}

export function runeActive(state:RuneLightState,time:number){
  return state.status==='active'&&(state.active_until===undefined||time<state.active_until);
}

// Figs. 5-18 to 5-22. A physical contact alone never lights a panel.
// The first hit of a large pair drops its arrows and rejoins the other
// progress bars. Only a completed group advances these bars.
export function runeArmLight(state:RuneLightState,arm:number,time:number){
  if(runeActive(state,time))return 'active';
  if(state.status!=='activating'||state.relight_at!=null)return 'off';
  const target=state.targets?.find(t=>t.arm===arm);
  if(target?.lit||state.lit?.includes(arm))return 'target';
  if(state.mode!=='large'&&(target?.hit||state.activated_arms?.includes(arm)))return 'hit';
  return 'off';
}

export function runeProgress(state:RuneLightState){
  return state.status==='activating'&&state.mode==='large'&&state.relight_at==null
    ?Math.min(4,state.rounds??0)/5:0;
}
