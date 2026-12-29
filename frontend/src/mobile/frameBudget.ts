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

// Balanced and high draw at the display's pixel density. Only an explicit
// performance preference opts into a smaller backing store. The competition
// feed multiplier is applied separately by the camera.
export function handsetDpr(density:number,quality:'performance'|'balanced'|'high'){
  return quality==='performance'?Math.min(.8,density):density;
}

// Wait for the first complete image of a new scene, without blocking JS.
// After that WebView owns presentation and backpressure. Polling a GPU
// fence every frame can discard a valid animation callback on ANGLE.
export class MobileFrames {
  readonly stats=new DrawSample();
  private pending:{gl:WebGL2RenderingContext;fence:WebGLSync;generation:string}|null=null;
  private device:WebGLRenderingContext|WebGL2RenderingContext|null=null;
  private elapsed=0;
  drawing=false;
  drawDelta=0;
  prepared='';
  completed='';

  plan(gl:WebGLRenderingContext|WebGL2RenderingContext,dt:number,hidden:boolean){
    if(hidden){
      this.stats.reset();
      this.drawing=false;
      this.elapsed=this.drawDelta=0;
      return;
    }
    this.drawing=this.begin(gl);
    this.elapsed+=dt;
    if(!this.drawing)return;
    this.drawDelta=this.elapsed;
    this.elapsed=0;
  }
  begin(gl:WebGLRenderingContext|WebGL2RenderingContext){
    if(this.device&&this.device!==gl)this.reset();
    if(gl.isContextLost()){this.reset();return false;}
    const item=this.pending;
    if(!item)return true;
    const result=item.gl.clientWaitSync(item.fence,0,0);
    if(result===item.gl.TIMEOUT_EXPIRED)return false;
    item.gl.deleteSync(item.fence);
    this.pending=null;
    if(result!==item.gl.WAIT_FAILED)this.completed=item.generation;
    return true;
  }
  submitted(gl:WebGLRenderingContext|WebGL2RenderingContext){
    if(!this.prepared||this.completed===this.prepared||this.pending)return;
    this.device=gl;
    if('fenceSync' in gl){
      const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(fence){
        this.pending={gl,fence,generation:this.prepared};
        gl.flush();
        return;
      }
    }
    if(!gl.isContextLost())this.completed=this.prepared;
  }
  reset(){
    this.stats.reset();
    const item=this.pending;
    if(item&&!item.gl.isContextLost())item.gl.deleteSync(item.fence);
    this.pending=null;
    this.device=null;
    this.prepared=this.completed='';
    this.drawing=false;
    this.elapsed=this.drawDelta=0;
  }
}
