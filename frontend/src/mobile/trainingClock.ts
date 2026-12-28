// Keep the 20 Hz referee on its own time grid. A late UI task should not
// permanently add its delay to every subsequent tick or cause a long burst.
export class TrainingClock {
  private next=0;
  constructor(private readonly period:number){}
  reset(now:number){this.next=now+this.period;}
  delay(now:number){return Math.max(0,this.next-now);}
  take(now:number,limit:number){
    if(now<this.next-.5)return 0;
    const due=Math.max(1,1+Math.floor((now-this.next)/this.period));
    const count=Math.min(due,limit);
    this.next=due>limit?now+this.period:this.next+count*this.period;
    return count;
  }
}
