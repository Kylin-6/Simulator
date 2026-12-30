import {advanceSprites,appendSprites,copyPage,spritePage,transfers,type SpriteInput,type SpriteJob} from './spriteVertices';

// One page stays readable throughout the job. If the worker misses the next
// draw, advance that page locally and recycle the late reply without using it.
export class SpriteRenderer {
  readonly stats={submitted:0,used:0,late:0,vertices:0,errors:0};
  private current:SpriteJob;
  private spare?:SpriteJob;
  private pending=false;
  private ready=false;
  private worker?:Worker;
  constructor(worker:Worker,glow:number,smoke:number){
    const make=()=>({glow:spritePage(glow),smoke:spritePage(smoke),dt:0});
    this.current=make();this.spare=make();
    this.worker=worker;
    worker.onmessage=({data}:MessageEvent<SpriteJob>)=>{
      this.spare=data;
      this.ready=this.pending;
    };
    worker.onerror=worker.onmessageerror=(event:Event)=>{
      event.preventDefault();
      this.stats.errors++;
      this.dispose();
    };
  }
  dispose(){
    this.worker?.terminate();
    this.worker=undefined;
  }
  clear(){
    this.ready=this.pending=false;
    const {glow,smoke}=this.current;
    glow.prior=glow.count=smoke.prior=smoke.count=0;
  }
  draw(dt:number,glow:SpriteInput[],smoke:SpriteInput[]){
    if(this.ready){
      const prev=this.current;
      this.current=this.spare!;this.spare=prev;
      this.stats.used++;
      this.stats.vertices+=this.current.glow.count+this.current.smoke.count;
    }else{
      if(this.pending)this.stats.late++;
      advanceSprites(this.current);
    }
    this.pending=this.ready=false;
    const page=this.current;
    appendSprites(page.glow,glow);appendSprites(page.smoke,smoke);
    page.dt=dt;
    // Tiny pools cost less locally than one browser message. Don't wake a
    // worker on pause, and never queue another job behind a late one.
    if(this.worker&&this.spare&&dt>0&&page.glow.count+page.smoke.count>=16){
      const job=this.spare;
      copyPage(job.glow,page.glow);copyPage(job.smoke,page.smoke);job.dt=dt;
      try{
        this.worker.postMessage(job,transfers(job));
        this.spare=undefined;this.pending=true;
        this.stats.submitted++;
      }catch{this.stats.errors++;this.dispose();}
    }
    return page;
  }
}

export const spriteRenderStats=new WeakMap<HTMLCanvasElement,SpriteRenderer['stats']>();
