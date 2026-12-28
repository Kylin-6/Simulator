// WebView's compositor and the game share a GPU queue. Never wait on that queue
// on the JS thread. Input, networking and HUD updates can run on skipped frames.
export class MobileFrames {
  private fence:WebGLSync|null=null;
  private device:WebGL2RenderingContext|null=null;
  private pending='';
  private slow=0;
  private fast=0;
  private skipped=0;
  prepared='';
  completed='';
  overloaded=false;

  sample(dt:number,hidden:boolean){
    if(hidden||dt<=0){this.slow=this.fast=0;return;}
    // Include repeated stalls above 250 ms, which the normal DPR loop discards.
    this.slow=dt>.08?this.slow+1:0;
    this.fast=dt<.035?this.fast+1:0;
    if(this.slow>=3)this.overloaded=true;
    if(this.fast>=120)this.overloaded=false;
  }
  begin(gl:WebGLRenderingContext|WebGL2RenderingContext){
    if(this.device&&this.device!==gl)this.reset();
    if(gl.isContextLost()){this.reset();return false;}
    if(this.fence&&this.device){
      const result=this.device.clientWaitSync(this.fence,0,0);
      if(result===this.device.TIMEOUT_EXPIRED){
        if(++this.skipped>=5)this.overloaded=true;
        return false;
      }
      this.device.deleteSync(this.fence);
      this.fence=null;
      if(result!==this.device.WAIT_FAILED)this.completed=this.pending;
    }
    this.skipped=0;
    return true;
  }
  submitted(gl:WebGLRenderingContext|WebGL2RenderingContext){
    this.pending=this.prepared;
    if('fenceSync' in gl){
      this.device=gl;
      this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(this.fence){gl.flush();return;}
    }
    if(!gl.isContextLost())this.completed=this.pending;
  }
  reset(){
    if(this.device&&this.fence&&!this.device.isContextLost())this.device.deleteSync(this.fence);
    this.device=this.fence=null;
    this.pending=this.prepared=this.completed='';
    this.slow=this.fast=this.skipped=0;
    this.overloaded=false;
  }
}
