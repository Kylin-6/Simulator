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
 if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();
 show(current+(e.key==='ArrowLeft'?-1:1));
 if(e.target.hasAttribute('data-index')) machines[current].focus();
};
let x;
bay.ontouchstart=e=>x=e.touches[0].clientX;
bay.ontouchend=e=>{
 const dx=e.changedTouches[0].clientX-x;
 if(Math.abs(dx)>55)show(current-Math.sign(dx));
};
const modes=all('[data-mode]');
modes.forEach((b,i)=>b.onclick=()=>select(modes,all('.shots figure'),i));


const menu=document.querySelector('.menu');
const nav=document.querySelector('nav');
function toggleMenu(open){
 nav.classList.toggle('open',open);
 menu.setAttribute('aria-expanded',String(open));
}
menu.onclick=()=>toggleMenu(!nav.classList.contains('open'));
document.addEventListener('click',e=>{if(!menu.contains(e.target)) toggleMenu(false)});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&nav.classList.contains('open')){toggleMenu(false);menu.focus()}
});
const dialog=document.querySelector('dialog');
const large=dialog.querySelector('img');
for(const button of all('.shots button')){
 button.onclick=()=>{
  const shot=button.querySelector('img');
  large.src=shot.src;
  large.alt=shot.alt;
  dialog.showModal();
 };
}
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
