import {memo,useLayoutEffect,useRef} from 'react';

// Mouse motion can arrive much faster than the simulation. Update only the strip.
export const InputStrip=memo(function InputStrip(){
  const keys=useRef<HTMLSpanElement>(null),arrow=useRef<HTMLSpanElement>(null),mouse=useRef<HTMLDivElement>(null);
  // Detach window listeners before refs clear when leaving the driver's seat.
  useLayoutEffect(()=>{
    const down=new Map<string,string>();
    let timer=0,buttons=0;
    function key(e:KeyboardEvent){
      if(e.repeat||e.isComposing)return;
      if(e.type==='keydown')down.set(e.code,e.code==='Space'?'Space':e.key.length===1?e.key.toUpperCase():e.key);
      else down.delete(e.code);
      keys.current!.textContent=[...new Set(down.values())].join(' + ')||'—';
    }
    function paint(mask:number){
      if(mask===buttons)return;
      buttons=mask;
      mouse.current!.querySelectorAll('b').forEach((el,i)=>el.classList.toggle('held',!!(mask&[1,4,2][i])));
    }
    function stop(){arrow.current!.textContent='—';arrow.current!.style.transform='';}
    function move(e:MouseEvent){
      paint(e.buttons);
      if(e.type!=='mousemove'||(!e.movementX&&!e.movementY))return;
      arrow.current!.textContent='➜';
      arrow.current!.style.transform='rotate('+Math.atan2(e.movementY,e.movementX)+'rad)';
      clearTimeout(timer);timer=window.setTimeout(stop,180);
    }
    function reset(){down.clear();keys.current!.textContent='—';paint(0);stop();}
    window.addEventListener('blur',reset);
    window.addEventListener('keydown',key,true);
    window.addEventListener('keyup',key,true);
    window.addEventListener('mousemove',move,true);
    window.addEventListener('mousedown',move,true);
    window.addEventListener('mouseup',move,true);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('blur',reset);
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('keyup',key,true);
      window.removeEventListener('mousemove',move,true);
      window.removeEventListener('mousedown',move,true);
      window.removeEventListener('mouseup',move,true);
    };
  },[]);
  return <div className="drive-input" aria-hidden="true">
    <div>键盘<span ref={keys}>—</span></div>
    <div ref={mouse}>鼠标<span ref={arrow}>—</span><b>左键</b><b>中键</b><b>右键</b></div>
  </div>;
});
