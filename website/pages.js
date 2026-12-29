const all=s=>Array.from(document.querySelectorAll(s));
function select(buttons,figures,index){
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
 figures.forEach((f,i)=>f.hidden=i!==index);
}
let current=0;
const bay=document.querySelector('.bay');
if(bay){
const machines=all('.bay figure');
const picker=bay.querySelector('select');
function show(n){
 current=(n+machines.length)%machines.length;
 machines.forEach((figure,i)=>figure.hidden=i!==current);
 picker.value='';
}
picker.onchange=()=>{if(picker.value!=='')show(Number(picker.value))};
all('[data-dir]').forEach(b=>b.onclick=()=>show(current+Number(b.dataset.dir)));
bay.onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();
 show(current+(e.key==='ArrowLeft'?-1:1));

};
let x;
bay.ontouchstart=e=>x=e.touches[0].clientX;
bay.ontouchend=e=>{
 const dx=e.changedTouches[0].clientX-x;
 if(Math.abs(dx)>55)show(current-Math.sign(dx));
};
}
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
const dialog=document.querySelector('dialog.viewer');
const large=dialog.querySelector('img');
function zoom(shot){
  large.src=shot.src;
  large.alt=shot.alt;
  dialog.showModal();
}
for(const button of all('.shots button'))button.onclick=()=>zoom(button.querySelector('img'));
for(const img of all('.prose img')){
 const button=document.createElement('button');
 button.className='zoom';
 button.setAttribute('aria-label','放大'+img.alt);
 img.replaceWith(button);
 button.append(img);
 button.onclick=()=>zoom(img);
}
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};

for(const field of all('[data-field]')){
 const places=Array.from(field.querySelectorAll('[data-place]'));
 const spots=field.querySelectorAll('[data-spot]');
 const notes=field.querySelectorAll('[aria-live] p');
 function locate(i){
   select(places,notes,i);
   spots.forEach((g,j)=>g.classList.toggle('chosen',j===i));
 }
 places.forEach((b,i)=>b.onclick=()=>locate(i));
 spots.forEach((g,i)=>g.onclick=()=>locate(i));
}
const calc=document.querySelector('.calc');
if(calc){
 const gap=calc.querySelector('[type=range]');
 function update(){
   const n=Number(gap.value);
   const rate=all('.calc input:checked').reduce((sum,b)=>sum+Number(b.value),0);
   const before=n%rate===0?(n/rate)+' 秒追平，':'';
   calc.querySelector('output').textContent=n;
   calc.querySelector('[role=status]').textContent=rate?
     '每秒增加 '+rate+' 点，'+before+'守满 '+(Math.floor(n/rate)+1)+' 秒后领先。':
     '没有同时守住一对控制点，控制度不增加。';
 }
 calc.oninput=update;
 update();
}

const search=document.querySelector('.search');
const input=search.querySelector('input');
const results=search.querySelector('.results');
let index;
function filter(){
 if(!index)return;
 const terms=input.value.trim().toLowerCase().split(/\s+/);
 results.replaceChildren();
 for(const row of index){
   const haystack=(row.title+' '+row.body).toLowerCase();
   if(!terms.every(t=>haystack.includes(t)))continue;
   const link=document.createElement('a'),excerpt=document.createElement('span');
   link.href=row.href;
   link.textContent=row.title+'　/　'+row.text;
   const content=row.body.slice(row.text.length).trim();
   const start=Math.max(0,content.toLowerCase().indexOf(terms[0])-16);
   excerpt.textContent=(start?'…':'')+content.slice(start,start+70)+(content.length>start+70?'…':'');
   link.append(excerpt);
   results.append(link);
 }
 results.scrollTop=0;
 if(!results.childElementCount)results.textContent='没有找到相关章节，换个短词试试。';
}
async function openSearch(){
 if(dialog.open)return;
 search.showModal();
 input.focus();
 input.select();
 if(!index){
   results.textContent='正在读取指南…';
   try{
     const r=await fetch('./search.json');
     if(!r.ok)throw Error();
     index=await r.json();
   }catch{
     results.textContent='指南暂时无法加载，请返回首页查看玩家指南。';
   }
 }
 filter();
}
document.querySelector('.find').onclick=openSearch;
search.querySelector('button').onclick=()=>search.close();
search.onclick=e=>{if(e.target===search||e.target.closest('a'))search.close()};
input.oninput=filter;
input.onkeydown=e=>{
 if(e.isComposing)return;
 if(e.key==='Enter')results.firstElementChild?.click();
};
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch()}
 if(search.open&&['ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();
   const active=results.querySelector('a:focus');
   const target=e.key==='ArrowDown'?(active?active.nextElementSibling:results.firstElementChild):active?.previousElementSibling;
   (target||input).focus();
 }
});
const toc=all('.toc a');
if(toc.length){
 const sections=toc.map(a=>document.getElementById(a.hash.slice(1)));
 function updateToc(){
   const index=sections.findLastIndex(s=>s.getBoundingClientRect().top<=130);
   toc.forEach((a,i)=>a.classList.toggle('current',i===Math.max(0,index)));
 }
 addEventListener('scroll',updateToc,{passive:true});
 updateToc();
}
