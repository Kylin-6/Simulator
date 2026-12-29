import {MathUtils, type Camera} from 'three';
import type {Court} from './types';

const keys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyF','KeyC','Space','ShiftLeft','ShiftRight','KeyR']);
export const BROADCAST_FOV=42;
const sensitivity=.0023;
const maxMouseDelta=BROADCAST_FOV*Math.PI/360/sensitivity;
const limit=Math.PI/2-.01;

// Per viewport, never sent as robot input. Keep our own pose so scene refreshes,
// selection and switching briefly to a robot cannot move the spectator.
export class GhostCamera {
  private static readonly attached=new WeakMap<HTMLCanvasElement,GhostCamera>();
  static forCanvas(canvas:HTMLCanvasElement|null){return canvas?this.attached.get(canvas):undefined;}
  private stick=[0,0];
  move(x:number,y:number){this.stick=[x,y];}
  turn(x:number,y:number){
    this.yaw-=x*sensitivity;
    this.pitch=MathUtils.clamp(this.pitch-y*sensitivity,-limit,limit);
  }
  center(){this.reset=true;}
  hold(code:'KeyF'|'KeyC'|'ShiftLeft',down:boolean){
    if(down)this.held.add(code);else this.held.delete(code);
  }
  private held=new Set<string>();
  private x=0;
  private y=0;
  private z=0;
  private yaw=0;
  private pitch=0;
  private reset=true;

  attach(canvas:HTMLCanvasElement){
    GhostCamera.attached.set(canvas,this);
    let dragging=false,active=true;
    const locked=()=>document.pointerLockElement===canvas;
    let previousY=0,pendingY=0,lastTime=-Infinity;
    const release=()=>{dragging=false;previousY=pendingY=0;this.held.clear();this.move(0,0);};
    const leave=()=>{release();if(locked())document.exitPointerLock();};
    const down=async(ev:PointerEvent)=>{
      if(ev.button!==0)return;
      canvas.focus({preventScroll:true});
      dragging=true;
      // Drag remains usable when the browser declines pointer lock.
      if(!locked()&&canvas.requestPointerLock){
        try{
          try{await canvas.requestPointerLock({unadjustedMovement:true});}
          catch(error){
            if(!active||document.pointerLockElement||!(error instanceof TypeError||error instanceof DOMException&&error.code===DOMException.NOT_SUPPORTED_ERR))return;
            await canvas.requestPointerLock();
          }
          if(!active)leave();
        }catch{/* Keep drag controls when lock is denied. */}
      }
    };
    const up=()=>{dragging=false;};
    const moveEvent=typeof PointerEvent==='undefined'?'mousemove':'pointermove';
    const look=(ev:MouseEvent)=>{
      if(!locked()&&!dragging)return;
      if(!locked()){this.turn(ev.movementX,ev.movementY);return;}
      // Reject lock warps per sample so a coalesced fast sweep still turns fully.
      const samples=(ev as PointerEvent).getCoalescedEvents?.();
      for(const sample of samples?.length?samples:[ev]){
        const {movementX:x,movementY:y}=sample;
        if(!Number.isFinite(x+y)||Math.max(Math.abs(x),Math.abs(y))>maxMouseDelta)continue;
        // A vertical spike below the warp limit can still jump nearly 21 degrees.
        // Confirm abrupt large steps with a neighbouring sample in the same direction.
        if(ev.timeStamp-lastTime>40)previousY=pendingY=0;
        lastTime=ev.timeStamp;
        const continuous=(a:number,b:number)=>a*b>0&&Math.abs(a)<=4*Math.abs(b);
        if(continuous(pendingY,y))this.turn(0,pendingY);
        pendingY=Math.abs(y)>maxMouseDelta/6&&!continuous(y,previousY)?y:0;
        previousY=y;
        if(!pendingY||x)this.turn(x,pendingY?0:y);
      }
    };
    const press=(ev:KeyboardEvent)=>{
      if(ev.code==='Escape'){leave();return;}
      if((!locked()&&document.activeElement!==canvas)||ev.metaKey||ev.altKey||ev.ctrlKey||!keys.has(ev.code))return;
      ev.preventDefault();
      if(ev.code==='KeyR'){this.reset=true;return;}
      this.held.add(ev.code);
    };
    const lift=(ev:KeyboardEvent)=>{this.held.delete(ev.code);};
    const tab=canvas.getAttribute('tabindex');
    canvas.tabIndex=0;
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('blur',release);
    window.addEventListener('pointerup',up);
    window.addEventListener('pointercancel',up);
    window.addEventListener(moveEvent,look);
    window.addEventListener('keydown',press);
    window.addEventListener('keyup',lift);
    window.addEventListener('blur',leave);
    document.addEventListener('visibilitychange',leave);
    document.addEventListener('pointerlockchange',release);
    return ()=>{
      active=false;leave();GhostCamera.attached.delete(canvas);
      if(tab===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',tab);
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('blur',release);
      window.removeEventListener('pointerup',up);
      window.removeEventListener('pointercancel',up);
      window.removeEventListener(moveEvent,look);
      window.removeEventListener('keydown',press);
      window.removeEventListener('keyup',lift);
      window.removeEventListener('blur',leave);
      document.removeEventListener('visibilitychange',leave);
      document.removeEventListener('pointerlockchange',release);
    };
  }

  step(camera:Camera,court:Court,dt:number){
    if(this.reset){
      this.x=-court.width*.31;this.z=court.height*.29;this.y=2.4;
      this.yaw=Math.atan2(this.x,this.z);this.pitch=-.16;this.reset=false;
    }
    const h=this.held;
    const f=this.stick[1]+Number(h.has('KeyW'))-Number(h.has('KeyS')),r=this.stick[0]+Number(h.has('KeyD'))-Number(h.has('KeyA'));
    const v=Number(h.has('KeyF')||h.has('Space'))-Number(h.has('KeyC'));
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),p=Math.cos(this.pitch);
    const dx=r*c-f*s*p,dz=-r*s-f*c*p,dy=f*Math.sin(this.pitch)+v;
    const speed=h.has('ShiftLeft')||h.has('ShiftRight')?12:4;
    const d=speed*Math.min(dt,.08)/Math.max(1,Math.hypot(dx,dy,dz));
    this.x=MathUtils.clamp(this.x+dx*d,-court.width/2-2,court.width/2+2);
    this.z=MathUtils.clamp(this.z+dz*d,-court.height/2-2,court.height/2+2);
    this.y=MathUtils.clamp(this.y+dy*d,.09,court.width);
    camera.position.set(this.x,this.y,this.z);
    camera.rotation.set(this.pitch,this.yaw,0,'YXZ');
  }
}
