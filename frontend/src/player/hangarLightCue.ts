// Rest at the end of every cue. The latch fires at mechanical contact even
// when a selection was reversed halfway through a change.
export function lightCue(){
  let pulse=0,active=false;
  const state={entry:0,seat:1,lift:0,turn:0,energy:0,running:false};
  return Object.assign(state,{
    advance(dt:number,trigger:number,progress:number,reduced:boolean){
      const step=Math.min(.08,dt);
      const moving=progress>0&&progress<1;
      if(reduced){
        active=false;pulse=trigger;
        state.entry=state.seat=1;
        state.turn=state.energy=state.lift=0;
        state.running=false;
        return;
      }
      if(trigger!==pulse){state.entry=0;pulse=trigger;}
      if(active&&!moving)state.seat=0;
      if(moving)state.seat=1;
      active=moving;
      state.entry=Math.min(1,state.entry+step/1.16);
      state.seat=Math.min(1,state.seat+step/.52);
      const t=Math.min(progress,1-progress)*3.4;
      state.lift=t>=1?1:t*t*(3-2*t);
      const entry=1-state.entry,contact=1-state.seat;
      state.energy=Math.max(entry*(2-entry),contact,state.lift*.7);
      state.turn+=step*(state.energy*2.7+state.lift*1.2);
      state.running=state.entry<1||state.seat<1||moving;
    },
  });
}
