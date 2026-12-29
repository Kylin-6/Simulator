import * as THREE from 'three';
import {RMUL_MAP,type Court} from './types';

// Single static atlas for the entire building. No second render of the
// match and no live enemy positions on the overhead screens.
export function hallAtlas(year:string,court?:Court){
  const league=court?.name===RMUL_MAP;
  const eventLabel=league?'RMUL 3V3':'THE FINALS';
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const c=canvas.getContext('2d')!;
  let seed=739;
  const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  function fill(x:number,y:number,w:number,h:number,color:string|CanvasGradient){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function label(text:string,x:number,y:number,size:number,color:string,italic=false){
    c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';
    c.font=(italic?'italic ':'')+'900 '+size+'px "Arial","Microsoft YaHei",sans-serif';
    c.fillText(text,x,y);
  }
  function fade(y:number,h:number,top:string,bottom:string){
    const g=c.createLinearGradient(0,y,0,y+h);
    g.addColorStop(0,top);g.addColorStop(1,bottom);
    return g;
  }
  function dot(x:number,y:number,r:number,color:string){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  fill(0,0,2048,2048,'#12121a');
  // Seat backs, risers, aisle lights and the audience are viewed from
  // across the court. Keep their detail in mipmaps rather than thousands of boxes.
  for(let row=0;row<12;row++){
    const y=row*42+5;
    fill(0,y,2048,42,fade(y,42,'#0c0b11','#272027'));
    for(let k=0;k<48;k++){
      const x=4+k*42.6;
      if(k%24<3){
        fill(x,y,44,39,'#2c2630');fill(x,y+3,44,3,'#574f4d');
        if(k%24===0&&row%2===0)fill(x+3,y+4,10,3,'#e1af74');
        continue;
      }
      const v=Math.round(53+rand()*46);
      fill(x,y+5,37,34,'rgb('+v+',24,29)');
      fill(x,y+5,37,2,'#a54b48');fill(x,y+29,37,7,'#341820');
      if(rand()<.9){
        const dx=x+17+(rand()-.5)*8,dy=y+11+rand()*6;
        dot(dx,dy+23,16,['#262033','#161421','#544856','#242538','#827786'][Math.floor(rand()*5)]);
        dot(dx,dy,9,'#18131c');dot(dx,dy+3,6,'#735258');
        if(rand()<.064)fill(dx+6,dy+12,4,6,'#c6dcff');
      }
    }
  }
  fill(0,0,2048,512,fade(0,512,'#0806108c','#120d202b'));
  // The seating banks are dim between the lit aisles. Bake this into
  // the atlas so it stays still under a moving broadcast camera.
  const aisle=c.createLinearGradient(0,0,2048,0);
  for(const [x,a] of [[0,.05],[.22,.58],[.5,.09],[.7,.48],[.83,.38],[1,.05]])
    aisle.addColorStop(x,'rgba(6,5,13,'+a+')');
  fill(0,0,2048,512,aisle);
  for(let i=0;i<22;i++){
    const x=rand()*2048,y=rand()*493;
    if(x%1024<130)continue;
    dot(x,y,3,'#8cb8ff');dot(x,y,1.5,'white');
  }
  // Glazed concourse, doorways and glass rail.
  fill(0,512,2048,256,fade(512,256,'#453c41','#151319'));
  for(let i=0;i<8;i++){
    const x=i*256;
    fill(x+8,546,234,180,fade(546,180,'#15131a','#343339'));
    fill(x+8,546,234,6,'#7e6d62');fill(x,530,14,222,'#62565b');
    fill(x+119,550,8,176,'#16121c');
    if(i%2===0){
      fill(x+32,587,187,140,'#090b10');fill(x+99,578,46,7,'#52cc9c');
      fill(x+61,714,141,7,'#766567');
    }else for(let j=0;j<8;j++)fill(x+17+rand()*205,615+rand()*80,12,4,'#746363');
  }
  for(const y of [668,706,737])fill(0,y,2048,5,'#625f69');
  for(let x=0;x<2048;x+=64)fill(x,668,3,79,'#29252b');
  fill(0,512,2048,256,fade(512,256,'#ffe2b82c','#09091657'));
  // Midnight blue and gold in the supplied finals photograph.
  fill(0,768,2048,128,fade(768,128,'#483497','#181940'));
  for(const y of [775,885])fill(0,y,2048,4,'#d6bef9');
  label('ROBOMASTER  '+year,422,837,72,'#fff9ef',true);
  fill(873,795,449,74,'#ffcf7e');label(eventLabel,1092,836,56,'#242140',true);
  label(league?'高校联盟赛':'机甲大师全国赛',1680,834,66,'#fff2df',true);
  fill(0,896,2048,128,fade(896,128,'#342848','#101126'));
  for(let i=0;i<2;i++){
    label('ROBOMASTER',335+i*1024,963,74,'#afc2e4',true);
    label(year,820+i*1024,963,83,'#ba945d',true);
  }

  // Score cube. Draw the actual season geometry, including ramps and walls.
  c.save();c.translate(0,1024);
  fill(0,0,1024,576,fade(0,576,'#23263e','#080b1a'));
  fill(0,0,513,66,'#b43037');fill(512,0,512,66,'#215bab');
  label('RED',105,36,35,'#fff7f1',true);label('BLUE',918,36,35,'#f4f9ff',true);
  fill(281,0,462,66,'#181927');label('ROBOMASTER  '+year,512,36,31,'#f8deb3',true);
  if(court){
  c.save();c.translate(99,77);c.scale(826/court.width,422/court.height);
  fill(0,0,court.width,court.height,'#4e5469');
  c.lineWidth=.042;c.strokeStyle='#f2ebe1';
  for(const t of court.terrain){
    if(t.elevation<=0)continue;
    c.fillStyle=t.kind==='ramp'?'#828496':'#a0a3b0';c.beginPath();
    if(t.polygon)t.polygon.forEach(([x,y])=>c.lineTo(x,y));
    else c.rect(t.x,t.y,t.w,t.h);
    c.closePath();c.fill();c.stroke();
  }
  for(const w of court.obstacles){
    c.save();c.translate(w.x+w.w/2,w.y+w.h/2);c.rotate(w.rotation||0);
    fill(-w.w/2,-w.h/2,w.w,w.h,'#24293a');c.strokeRect(-w.w/2,-w.h/2,w.w,w.h);c.restore();
  }
  for(const z of court.zones){
    if(league){
      if(!z.polygon)continue;
      c.strokeStyle='#c2edd7';c.lineWidth=.048;c.beginPath();
      for(const [x,y] of z.polygon)c.lineTo(x,y);
      c.closePath();c.stroke();continue;
    }
    if(!z.radius||z.radius>3)continue;
    c.strokeStyle=z.x<court.width/2?'#ff9481':'#94caff';
    c.lineWidth=.1;c.beginPath();c.arc(z.x,z.y,z.radius,0,Math.PI*2);c.stroke();
  }
  c.restore();
  }else label('RM',512,278,170,'#ffda96',true);
  for(let i=0;i<6;i++){
    const y=82+69*i;
    for(const x of [14,943]){
      fill(x,y,66,59,x===14?'#842f43':'#284e8d');
      for(let k=0;k<3;k++)fill(x+9,y+12+k*13,42-k*8,6,'#d7deeb');
    }
  }
  label(league?'RMUL     /     3V3':'RMUC     /     THE FINALS',512,541,31,'#ffda96',true);
  c.restore();
  // Pennants and underside medallion.
  for(let i=0;i<2;i++){
    const x=1056+240*i;
    fill(x,1024,210,640,fade(1024,640,i?'#c99448':'#3564a5',i?'#774021':'#142952'));
    c.strokeStyle='#eddfbf';c.lineWidth=4;c.strokeRect(x+10,1034,190,620);
    label('RM',x+105,1114,68,'#fff7e4',true);
    [...(i?'冠军':'大师赛')].forEach((ch,k)=>label(ch,x+105,1232+k*83,70,'#fff2d1'));
    label(year,x+105,1558,67,'#ffe6b5',true);
    label('UNIVERSITY',x+105,1610,24,'#fff6dc');
  }
  fill(0,1620,860,420,fade(1620,420,'#202552','#514579'));
  for(let i=0;i<6;i++){
    c.beginPath();c.ellipse(430,1830,309+i*19,125+i*11,0,0,Math.PI*2);
    c.strokeStyle=i===2?'#e2b363':'#776689';c.lineWidth=i===2?6:2;c.stroke();
  }
  label('RM',430,1801,174,'#ffc762',true);label(eventLabel,430,1910,52,'#fff0bf',true);
  // LED wall and the narrower illuminated returns over the portals.
  c.save();c.translate(874,1684);
  c.beginPath();c.rect(0,0,780,232);c.clip();
  fill(0,0,780,232,fade(0,232,'#272051','#0a0a1d'));
  for(const side of [-1,1]){
    c.save();c.translate(390,116);c.scale(side,1);
    for(let i=0;i<12;i++){
      const x=208+19*i;
      c.beginPath();c.moveTo(x+84,-128);c.lineTo(x,0);c.lineTo(x+84,128);
      c.lineWidth=i%4===0?8:2;c.strokeStyle=i%4===0?'#705db2':'#40346d';c.stroke();
    }
    c.restore();
  }
  label('ROBOMASTER',390,70,46,'#bcb8ec',true);
  label(eventLabel,390,145,64,'#ffe4ab',true);
  for(let i=0;i<232;i+=4)fill(0,i,780,1,'#0b0d263d');
  c.restore();
  fill(870,1926,792,112,'#211d49');
  label('ROBOMASTER     '+year,1264,1984,60,'#e9e6ff',true);
  fill(1670,1700,360,332,'#ffffff');
  // Work lane under the court skirt. Five atlas pixels per metre. The
  // partition lights face inwards, the desks cut off the overhead pools.
  c.save();c.translate(1792,1220);c.scale(5,-5);
  fill(-47,-39,94,78,'#0d0d14');
  function pool(x:number,z:number,w:number,d:number,color:string){
    c.save();c.translate(x,z);c.scale(w,d);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    fill(-1,-1,2,2,g);c.restore();
  }
  for(const s of [-1,1]){
    for(const x of [-11,0,11])pool(x,s*8,8,6,'#b09d895c');
    for(const x of [-10.8,10.8])pool(x,s*11.2,3.6,2.6,x<0?'#ff234750':'#1f5cff64');
    pool(s*15,0,6,13,'#a8969466');
    pool(s*18,0,3.4,4,s<0?'#ff173451':'#1548ff69');
    for(const x of [-6,6])pool(x,s*10.32,3,1.35,'#02030aff');
    for(const x of [-10,0,10])pool(x,s*8.5,1.6,1.3,'#05040ce8');
  }
  c.restore();
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
