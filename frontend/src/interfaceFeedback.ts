import {useEffect} from 'react';
import {modelSound} from './interactionSound';
import type {SoulAudio,InterfaceCue} from './media';

const controls='button,a[href],summary,[role="button"],[role="tab"],[role="radio"],.command-dismiss,.pilot-backdrop';
function target(event:Event){return event.target instanceof Element?event.target.closest<HTMLElement>(controls):null;}
function available(el:HTMLElement|null):el is HTMLElement {
  return !!el&&!el.matches(':disabled')&&!el.closest('[inert],[aria-disabled="true"],[data-sound="none"],.pilot-posture .pilot-posture-options,.pilot-ammo-confirm,.pilot-assembly-levels');
}
function clickCue(el:HTMLElement):InterfaceCue {
  if(el.dataset.soundModel)return modelSound(Number(el.dataset.soundModel));
  if(el.dataset.sound)return el.dataset.sound as InterfaceCue;
  if(el.matches('.bay-back,.dialog-close,.pilot-x,.pilot-act-resume,.bay-dialog-head button,.command-dismiss,.pilot-backdrop'))return 'back';
  if(el.matches('.bay-action,.primary,.room-row,.drive-check footer button,.pilot-act-exit'))return 'confirm';
  if(el.closest('.bay-modes,.bay-tools')||el.matches('.command-toggle'))return 'open';
  if(el.closest('nav,.bc-card')||el.matches('[aria-pressed],[role="tab"],[role="radio"]'))return 'select';
  return 'click';
}

// Capture covers dialogs, keyboard-generated clicks, and controls on every page.
export function useInterfaceFeedback(audio:SoulAudio){
  useEffect(()=>{
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const rings=new Set<HTMLElement>();
    // Browser activation already converts Enter and Space to a click. Focus,
    // pointer movement, code-driven clicks and rendering are deliberately silent.
    let repeating=false;
    const key=(e:KeyboardEvent)=>{
      if(e.isTrusted)repeating=e.type==='keydown'&&e.repeat;
    };
    const cancel=()=>{repeating=false;audio.silenceInterface();};
    const dialog=(e:Event)=>{
      if(e.isTrusted&&e.target instanceof HTMLDialogElement&&e.target.open&&
        !e.target.querySelector('.bay-dialog-head button:disabled'))audio.ui('back');
    };
    const click=(e:MouseEvent)=>{
      if(!e.isTrusted||e.button!==0||(repeating&&!e.detail))return;
      if(e.target instanceof HTMLDialogElement){dialog(e);return;}
      const el=target(e);
      // A tap can start and finish between two paints. Keep its release visible
      // even for silent menu controls, without waiting to run the action.
      if(!reduced.matches&&el?.matches('button:enabled')&&el.closest('.bay,.crew-dialog,.soul-archive')){
        el.animate([{filter:'brightness(1.27)'},{}],{duration:160,easing:'ease-out'});
      }
      if(!available(el))return;
      audio.ui(clickCue(el));
      if(reduced.matches||!el.closest('#viewport'))return;
      el.animate([{filter:'brightness(1.45)'},{filter:'brightness(1)'}],{duration:220});
      const box=el.getBoundingClientRect(),ring=document.createElement('i');ring.className='interface-ripple';
      ring.style.left=`${e.detail?e.clientX:box.x+box.width/2}px`;ring.style.top=`${e.detail?e.clientY:box.y+box.height/2}px`;
      (document.fullscreenElement||document.querySelector('.page-fullscreen')||document.body).append(ring);rings.add(ring);
      const animation=ring.animate([{opacity:.8,transform:'translate(-50%,-50%) scale(.3)'},{opacity:0,transform:'translate(-50%,-50%) scale(3)'}],{duration:430,easing:'ease-out'});
      animation.onfinish=()=>{ring.remove();rings.delete(ring);};
    };
    const change=(e:Event)=>{
      const el=e.target;
      if(!e.isTrusted||repeating||!(el instanceof HTMLSelectElement||el instanceof HTMLInputElement)||!available(el))return;
      if(el instanceof HTMLSelectElement)audio.ui(el.hasAttribute('data-model-picker')?modelSound(Number(el.value)):'select');
      else if(['checkbox','radio','range'].includes(el.type))audio.ui('select');
    };
    document.addEventListener('click',click,true);document.addEventListener('change',change,true);
    document.addEventListener('cancel',dialog,true);
    window.addEventListener('keydown',key,true);window.addEventListener('keyup',key,true);
    window.addEventListener('blur',cancel);window.addEventListener('pagehide',cancel);
    document.addEventListener('visibilitychange',cancel);
    return()=>{
      document.removeEventListener('click',click,true);document.removeEventListener('change',change,true);
      document.removeEventListener('cancel',dialog,true);
      window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',key,true);
      window.removeEventListener('blur',cancel);window.removeEventListener('pagehide',cancel);
      document.removeEventListener('visibilitychange',cancel);
      for(const ring of rings)ring.remove();
    };
  },[audio]);
}
