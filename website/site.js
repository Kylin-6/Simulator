const all=s=>Array.from(document.querySelectorAll(s));
function select(buttons,figures,index){
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
 figures.forEach((f,i)=>f.hidden=i!==index);
}
let current=0;
const machines=all('[data-index]');
function show(n){
 current=(n+machines.length)%machines.length;
 select(machines,all('.bay figure'),current);
}
machines.forEach(b=>b.onclick=()=>show(+b.dataset.index));
all('[data-dir]').forEach(b=>b.onclick=()=>show(current+Number(b.dataset.dir)));
const bay=document.querySelector('.bay');
bay.onkeydown=e=>{
 if(['ArrowLeft','ArrowRight'].includes(e.key))show(current+(e.key==='ArrowLeft'?-1:1));
};
let x;
bay.ontouchstart=e=>x=e.touches[0].clientX;
bay.ontouchend=e=>{
 const dx=e.changedTouches[0].clientX-x;
 if(Math.abs(dx)>55)show(current-Math.sign(dx));
};
const modes=all('[data-mode]');
modes.forEach((b,i)=>b.onclick=()=>select(modes,all('.shots figure'),i));

