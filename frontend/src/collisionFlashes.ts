export class CollisionFlashes {
  private last = new Map<string,number>();
  clear(){this.last.clear();}
  start(robot:string,tick:number,dt:number){
    const previous=this.last.get(robot);
    if(previous!==undefined && tick<=previous)return false;
    // Refresh on every strong impulse so sustained pressure never retriggers.
    this.last.set(robot,tick);
    return previous===undefined || (tick-previous)*dt>=.25;
  }
}
