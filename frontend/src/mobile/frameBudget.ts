// Time actual 3D submissions. Compositor refreshes, the HUD and callbacks
// skipped while the GPU is busy must not count towards this rate.
export class DrawSample {
  private start=0;
  private last=0;
  private intervals:number[]=[];
  reset(){this.last=this.start=0;this.intervals.length=0;}
  draw(now:number){
    if(!this.last){this.start=this.last=now;return;}
    this.intervals.push(now-this.last);
    this.last=now;
    const ms=now-this.start;
    if(ms<5000)return;
    const gaps=this.intervals.sort((a,b)=>a-b);
    const sample={frames:gaps.length,ms:Math.round(ms),fps:Math.round(10000*gaps.length/ms)/10,
      p95:Math.round(gaps[Math.ceil(.95*gaps.length)-1]),over100:gaps.filter(n=>n>100).length};
    gaps.length=0;
    this.start=now;
    return sample;
  }
}

// WebView's compositor and the game share a GPU queue. Never wait on that queue
// on the JS thread. Input, networking and HUD updates can run on skipped frames.
export class MobileFrames {
  readonly stats=new DrawSample();
  private readonly queue:{fence:WebGLSync;generation:string}[]=[];
  private device:WebGL2RenderingContext|null=null;
  private slow=0;
  private fast=0;
  private skipped=0;
  private elapsed=0;
  private misses=0;
  private time=0;
  private draws=0;
  drawing=false;
  drawDelta=0;
  prepared='';
  completed='';
  overloaded=false;

  sample(dt:number,hidden:boolean){
    if(hidden||dt<=0){this.slow=this.fast=0;return;}
    // Include repeated stalls above 250 ms, which the normal DPR loop discards.
    this.slow=dt>.08?this.slow+1:0;
    this.fast=dt<1/38?this.fast+1:0;
    if(this.slow>=3)this.overloaded=true;
    if(this.fast>=120){this.overloaded=false;this.misses=0;}
  }
  // Count intervals between GPU submissions, not callbacks. WebView can
  // deliver 60 callbacks/s even when only every third image is presented.
  plan(gl:WebGLRenderingContext|WebGL2RenderingContext,dt:number,hidden:boolean){
    if(hidden){
      this.stats.reset();
      this.drawing=false;
      this.drawDelta=0;
      this.elapsed=this.time=this.draws=this.misses=0;
      this.sample(0,true);
      return;
    }
    this.drawing=this.begin(gl);
    this.elapsed+=dt;
    if(!this.drawing)return;
    this.drawDelta=this.elapsed;
    this.elapsed=0;
    this.sample(this.drawDelta,false);
    if(this.drawDelta>.25){
      this.time=this.draws=this.misses=0;
      return;
    }
    this.time+=this.drawDelta;
    this.draws++;
    if(this.time>=.6){
      // Switch down before the 30 Hz floor. Leave headroom for the next
      // fight, and require 120 fast submissions before moving back up.
      this.misses=this.time/this.draws>1/33?this.misses+1:0;
      if(this.misses>=2)this.overloaded=true;
      this.time=this.draws=0;
    }
  }
  begin(gl:WebGLRenderingContext|WebGL2RenderingContext){
    if(this.device&&this.device!==gl)this.reset();
    if(gl.isContextLost()){this.reset();return false;}
    // ANGLE can report TIMEOUT_EXPIRED for two vsyncs even on an empty
    // queue. Pipeline at most three pictures after the first acknowledged
    // scene. Keep the loading gate strictly serial across match changes.
    const limit=this.prepared&&this.completed===this.prepared?3:1;
    while(this.device&&this.queue.length>=limit){
      const head=this.queue[0];
      const result=this.device.clientWaitSync(head.fence,0,0);
      if(result===this.device.TIMEOUT_EXPIRED){
        if(++this.skipped>=5)this.overloaded=true;
        return false;
      }
      this.device.deleteSync(head.fence);
      this.queue.shift();
      if(result!==this.device.WAIT_FAILED)this.completed=head.generation;
    }
    this.skipped=0;
    return true;
  }
  submitted(gl:WebGLRenderingContext|WebGL2RenderingContext){
    if('fenceSync' in gl){
      this.device=gl;
      const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(fence){
        this.queue.push({fence,generation:this.prepared});
        // Bootstrap serially. During play the WebView flushes the canvas
        // at the end of rAF, including our fence in that same submission.
        if(!this.prepared||this.completed!==this.prepared)gl.flush();
        return;
      }
    }
    if(!gl.isContextLost())this.completed=this.prepared;
  }
  reset(){
    this.stats.reset();
    if(this.device&&!this.device.isContextLost())for(const item of this.queue)this.device.deleteSync(item.fence);
    this.device=null;
    this.queue.length=0;
    this.prepared=this.completed='';
    this.slow=this.fast=this.skipped=0;
    this.drawing=false;
    this.elapsed=this.time=this.draws=this.drawDelta=this.misses=0;
    this.overloaded=false;
  }
}
