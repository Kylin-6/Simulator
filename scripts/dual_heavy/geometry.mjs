import {smallArmor} from '../small_armor.mjs';
import {populateVT03} from '../tunnel_trio/vt03.mjs';
import {vt03Lens} from '../ground_parts.mjs';
import {dualFace,li01Parts} from '../../frontend/src/li01Geometry.ts';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {coreGeometry} from '../../frontend/src/techCoreGeometry.ts';
import {coreFrame,modelName} from './motion.mjs';
import {yawCentres,yawPitch,yawTeeth,yawLinks,yawPin,deckFeed,dualFeedPath,feedPointAt,feedCapacity} from './motion.mjs';
import {readFileSync} from 'node:fs';
import {PI,sin,cos,V,pivot,hub,spine,half,upper,fore,tool,dock,handle,span,seat,bay,spec,sides,axis,name,steering} from './motion.mjs';

const metal=(name,color,metalness,roughness,emissive=0)=>new T.MeshStandardMaterial({name,color,metalness,roughness,emissive});
const carbon=metal('Carbon',0x242933,.42,.38),black=metal('Anodized',0x10141c,.48,.33),
  edge=metal('Gunmetal',0x48505b,.66,.31),alu=metal('MachinedAlloy',0xc9cfd6,.77,.26),
  steel=metal('Steel',0x939da7,.8,.29),rubber=metal('Rubber',0x101319,.06,.72),
  copper=metal('Windings',0xbb7040,.6,.38),white=metal('Marking',0xf5f6f8,.08,.39),
  glow=metal('TeamGlow',0x90faff,.12,.21,0x25b9ff);
glow.emissiveIntensity=1.9;
const turn=2*PI;
function group(parent,key,x=0,y=0,z=0){
  const g=new T.Group();g.name=key;g.position.set(x,y,z);parent.add(g);return g;
}
function mesh(g,m,geo,x,y,z){
  const a=new T.Mesh(geo,m);a.position.set(x,y,z);g.add(a);return a;
}
function box(g,m,x,y,z,l,h,w,r=0){
  return mesh(g,m,r?new RoundedBoxGeometry(l,h,w,1,r):new T.BoxGeometry(l,h,w),x,y,z);
}
function disc(g,m,x,y,z,r,h,dir='z',n=24){
  const a=mesh(g,m,new T.CylinderGeometry(r,r,h,n),x,y,z);
  if(dir==='z')a.rotation.x=PI/2;
  if(dir==='x')a.rotation.z=PI/2;
  return a;
}
function bar(g,m,a,b,r){
  const p=V(...a),q=V(...b);
  const rod=disc(g,m,...p.clone().lerp(q,.5).toArray(),r,p.distanceTo(q),'y',10);
  rod.quaternion.setFromUnitVectors(V(0,1,0),q.sub(p).normalize());
}
function hose(g,points,r=.004){
  mesh(g,rubber,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>V(...a))),22,r,7),0,0,0);
}
function panel(g,m,xy,d,x,y,z,holes=[]){
  const coords=points=>points.map(a=>new T.Vector2(...a));
  const shape=xy instanceof T.Shape?xy:new T.Shape(coords(xy));
  for(const h of holes){
    if(Array.isArray(h[0]))shape.holes.push(new T.Path(coords(h)));
    else{const p=new T.Path();p.absarc(h[0],h[1],h[2],0,turn,true);shape.holes.push(p)}
  }
  const geo=new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false,curveSegments:8});
  return mesh(g,m,geo.translate(0,0,-d/2),x,y,z);
}
const oct=(a,b,c)=>[[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]];
function bolt(g,x,y,z,r=.0025){
  disc(g,alu,x,y,z,r,.002,'z',10);disc(g,black,x,y,z,r*.48,.0024,'z',6);
}
function motor(g,x,y,z,r,h){
  disc(g,black,x,y,z,r,h);
  for(const s of sides){
    disc(g,steel,x,y,z+s*(h*.5-.005),r+.0006,.004);
    disc(g,edge,x,y,z+s*h*.5,r*.85,.003);
    disc(g,black,x,y,z+s*(h*.5+.002),r*.69,.003);
    disc(g,alu,x,y,z+s*(h*.5+.005),r*.29,.009);
    for(let i=0;i<6;i++)bolt(g,x+r*.55*cos(i*turn/6),y+r*.55*sin(i*turn/6),z+s*(h/2+.004),r*.06);
  }
}
function swerve(g,i,x,z){
  const r=spec.wheel_radius_m,w=spec.wheel_width_m;
  const steer=group(g,'SteerModule_'+i,x,r,z),wheel=group(steer,'Wheel_'+i);
  // Lathed rounded tyre and two drilled wheel faces.
  const profile=[[r-.013,-w*.37],[r-.006,-w*.37],[r-.002,-w*.3],[r,-w*.2],[r,w*.2],[r-.002,w*.3],[r-.006,w*.37],[r-.013,w*.37],[r-.013,-w*.37]];
  mesh(wheel,rubber,new T.LatheGeometry(profile.map(a=>new T.Vector2(...a)),44).rotateX(PI/2),0,0,0);
  // Leave daylight through the two drilled rims, as on the front photograph.
  disc(wheel,edge,0,0,0,.044,w*.49);
  for(let j=0;j<12;j++){
    const a=(j+.5)*turn/12;
    box(wheel,edge,.058*cos(a),.058*sin(a),0,.031,.007,.032).rotation.z=a;
  }
  for(const s of sides){
    const face=new T.Shape();face.absarc(0,0,r-.01,0,turn);
    const holes=[];
    for(let j=0;j<12;j++)holes.push([.059*cos(j*turn/12),.059*sin(j*turn/12),.009]);
    panel(wheel,alu,face,.004,0,0,s*.018,holes);
    disc(wheel,carbon,0,0,s*.021,.044,.008);
    disc(wheel,steel,0,0,s*.024,.032,.005);
    disc(wheel,black,0,0,s*.027,.021,.004);
    for(let j=0;j<8;j++)bolt(wheel,.038*cos(j*turn/8),.038*sin(j*turn/8),s*.025);
    panel(steer,black,[[-.017,0],[-.022,.077],[-.034,.097],[.034,.097],[.022,.077],[.017,0],[0,-.016]],.005,0,0,s*.032,[[0,.056,.011],[0,0,.012]]);


  }
  // Hub drive, output cover and a phase lead carried by the rotating fork.
  const side=Math.sign(z);
  // Through axle with shoulder, two fork bearing seats and end retainers.
  disc(steer,steel,0,0,0,.006,.087);
  for(const sign of sides){
    const bearing=new T.Shape();bearing.absarc(0,0,.016,0,turn);
    panel(steer,edge,bearing,.008,0,0,sign*.032,[[0,0,.006]]);
    disc(steer,alu,0,0,sign*.041,.009,.003,'z',12);
    disc(steer,black,0,0,sign*.044,.005,.004,'z',6);
  }
  disc(steer,black,0,0,-side*.044,.036,.018);
  disc(steer,steel,0,0,-side*.054,.032,.003);
  disc(steer,carbon,0,0,-side*.057,.028,.004);
  for(let j=0;j<8;j++){
    const a=j*turn/8;
    bolt(steer,.023*cos(a),.023*sin(a),-side*.060);
  }
  hose(steer,[[0,.026,-side*.049],[-.024,.044,-side*.044],[-.026,.082,-side*.039],[0,.094,0]],.003);
  box(steer,steel,0,.094,0,.066,.009,.066);
  disc(steer,steel,0,.115,0,.016,.039,'y');
  disc(steer,edge,0,.098,0,.035,.007,'y');
  for(let i=0;i<6;i++)disc(steer,alu,.026*cos(i*turn/6),.09,.026*sin(i*turn/6),.003,.007,'y',8);
  disc(g,black,x,.204,z,.053,.047,'y');
  for(const h of [.185,.221,.234])disc(g,h===.221?steel:edge,x,h,z,.054,.004,'y',36);
  disc(g,alu,x,.210,z,.0535,.016,'y');
  disc(g,glow,x,.213,z,.054,.003,'y');
  // Steering race, standoffs and the inboard reduction stage.
  const sx=Math.sign(x),mx=x-sx*(sx<0?.075:.087),mz=z+(sx<0?side*.04:0);
  for(let j=0;j<20;j++){
    const a=j*turn/20;
    box(g,black,x+.054*cos(a),.194,z+.054*sin(a),.004,.012,.006).rotation.y=-a;
  }
  disc(g,black,mx,.214,mz,.026,.059,'y');
  for(const y of [.191,.214,.239])disc(g,y===.214?copper:steel,mx,y,mz,.0265,.004,'y');
  for(const s of sides)bar(g,rubber,[x-sx*.021,.194,z+s*.052],[mx-sx*.010,.194,mz+s*.024],.003);
  hose(g,[[mx,.231,mz],[mx+sx*.026,.241,(z+mz)/2+side*.018],[x,.242,z+side*.034],[x,.235,z]],.004);
  // Wrap each corner independently, leaving the centre of every armour face clear.
  const guard=[[.13,.292],[.237,.292],[.293,.236],[.293,.129]];
  for(const y of [.151,.174]){
    for(let k=1;k<guard.length;k++){
      const [a,b]=guard[k-1],[c,d]=guard[k];
      const beam=box(g,y===.151?edge:carbon,sx*(a+c)/2,y,side*(b+d)/2,Math.hypot(c-a,d-b)+.006,.009,.012);
      beam.rotation.y=-Math.atan2(side*(d-b),sx*(c-a));
    }
  }
  for(const [a,b] of guard){
    disc(g,steel,sx*a,.166,side*b,.004,.036,'y',10);
    disc(g,black,sx*a,.15,side*b,.007,.006,'y',8);
    bar(g,edge,[sx*a,.175,side*b],[sx*(a-.017),.181,side*(b-.017)],.006);
  }
  disc(g,carbon,x,.237,z,.043,.011,'y');
  for(const a of sides)for(const b of sides){
    disc(g,alu,x+.044*a,.217,z+.043*b,.0035,.073,'y',8);
    disc(g,black,x+.044*a,.247,z+.043*b,.005,.007,'y',8);
  }
  return {steer,wheel,...steering(x,z,0,0,1)};
}
function numberTwo(g){
  // Reference vehicle carries 2 on the armour. Independent of the game roster.
  const p=new T.Shape();
  p.moveTo(-.028,.039);p.bezierCurveTo(.023,.071,.058,.021,.004,-.015);
  p.lineTo(-.01,-.028);p.lineTo(.03,-.028);p.lineTo(.027,-.046);p.lineTo(-.033,-.046);
  p.lineTo(-.031,-.033);p.bezierCurveTo(-.025,-.016,.014,.002,.009,.021);
  p.bezierCurveTo(.006,.034,-.012,.034,-.029,.02);p.closePath();
  panel(g,white,p,.001,0,0,.011);
}
function armor(parent,i){
  const a=group(parent,'DualArmorYaw_'+i,0,.202,0);a.rotation.y=i*PI/2;
  // Fixed Z brackets. No armour fastener spans a sliding joint.
  const bracket=group(a,'ArmorStay'+i);
  const end=i===3||i===1;
  const back=end?.251:.249;
  box(bracket,carbon,0,0,back,.112,.081,.008);
  for(const side of sides){
    const x=side*.043;
    box(bracket,edge,x,.014,back-.006,.009,.108,.012);
    if(end){
      box(bracket,edge,x,.067,.222,.012,.011,.063);
      bar(bracket,steel,[x,.015,back-.002],[x,.067,.24],.004);
      box(bracket,black,x,.084,.198,.018,.038,.018);
    }
    for(const y of [-.029,.028]){
      const tip=.275-.268*y;
      box(bracket,edge,x,y,(tip+back)/2,.011,.01,tip-back);
      disc(bracket,alu,x,y,back-.013,.004,.009,'z',8);
    }
  }
  const g=group(a,'DualArmorTilt_'+i,0,0,.286);g.rotation.x=-PI/12;
  const lamps=group(g,'DualPlate_'+i,0,0,.010);
  lamps.rotation.y=-PI/2;
  smallArmor(lamps,{body:black,panel:carbon,bolts:edge,lamp:glow},1);
  const label=group(g,'ArmorNumber_'+i,0,0,.011);
  label.rotation.x=PI/2;
  const ink=group(label,'',0,-.011,0);
  ink.rotation.x=-PI/2;
  numberTwo(ink);
}
// All three frames use the same steering envelope and two independent rear slides.
function structure(parent,pods,style){
  const fixed=group(parent,'Frame'+style);
  fixed.userData.motionBoundary=true;
  const openings=[[pivot.x,0,.034],[pivot.x-yawCentres,0,.046]];
  if(style==='A'){
    // Cut the four corners back around the steering caps.
    for(const s of sides)for(const x of [-.074,-.048,.058,.084,.11])
      openings.push([x,s*.111,.008]);
    panel(fixed,carbon,oct(.236,.18,.076),.012,0,.304,0,openings).rotation.x=PI/2;
    for(const s of sides){
      box(fixed,alu,0,.303,s*.18,.32,.014,.007);
      for(let i=0;i<16;i++)disc(fixed,black,-.15+.02*i,.303,s*.184,.0048,.002,'z',10);
      for(const k of sides){
        bar(fixed,edge,[k*.16,.303,s*.18],[k*.236,.303,s*.104],.007);
        bar(fixed,black,[k*.155,.302,s*.179],[k*.096,.264,s*.187],.006);
      }
    }
  }else if(style==='B'){
    panel(fixed,black,oct(.236,.133,.034),.01,0,.305,0,openings).rotation.x=PI/2;
    for(const s of sides){
      bar(fixed,steel,[-.174,.296,s*.177],[.174,.296,s*.177],.007);
      for(let i=0;i<6;i++){
        const a=-.174+i*.058,b=a+.058;
        bar(fixed,edge,[a,.296,s*.177],[b,.265,s*.151],.006);
        bar(fixed,steel,[a,.296,s*.177],[b,.305,s*.12],.004);
        disc(fixed,black,a,.296,s*.177,.01,.015);
        bolt(fixed,a,.296,s*.186,.004);
      }
      for(const x of [-.17,-.08,.05,.17])bar(fixed,carbon,[x,.297,s*.174],[x,.307,s*.115],.01);
    }
  }else{
    panel(fixed,carbon,oct(.241,.196,.043),.014,0,.303,0,openings).rotation.x=PI/2;
    for(const s of sides){
      const vents=[];
      for(let i=0;i<10;i++){
        const x=-.134+i*.026;
        vents.push([[x,.279],[x+.013,.279],[x+.024,.302],[x+.011,.302]]);
      }
      panel(fixed,edge,[[-.197,.311],[-.157,.27],[.157,.27],[.197,.311]],.006,0,0,s*.198,vents);
      box(fixed,black,0,.314,s*.184,.351,.009,.028,.003);
      for(const k of sides)bar(fixed,steel,[k*.192,.303,s*.198],[k*.237,.303,s*.15],.006);
    }
  }
  for(const k of sides){

    for(const s of sides){
      const x=.18*k,z=.22*s;
      const i=(k<0?0:2)+sides.indexOf(s);
      const frame=group(pods[i],'Truck'+style+'_'+i);
      frame.userData.motionBoundary=true;
      const shoe=group(frame,'',x,0,z);
      shoe.scale.set(k,1,s);
      const rim=[[-.097,-.074],[.074,-.074],[.104,-.042],[.104,.024],[.058,.068],[-.078,.068],[-.103,.043]];
      panel(shoe,carbon,rim,.007,0,.181,0,[[0,0,.047]]).rotation.x=PI/2;
      const cap=[[-.102,-.069],[.051,-.069],[.086,-.034],[.086,.027],[.052,.059],[-.102,.059]];
      panel(shoe,black,cap,.006,0,.25,0,[[0,0,.044],[-.073,0,.012]]).rotation.x=PI/2;
      for(const t of sides){
        bar(shoe,steel,[.067,.181,.039*t],[.067,.25,.039*t],.004);
        disc(shoe,alu,.067,.256,.039*t,.006,.006,'y',8);
      }
      if(style==='A'){
        // Exposed wheel pods, riveted low sill and triangular shear webs.
        panel(shoe,edge,[[-.098,.18],[.073,.18],[.073,.199],[-.05,.248],[-.098,.248]],.005,0,0,-.064,
          [[-.073,.215,.012],[[-.048,.194],[.041,.194],[-.048,.23]]]);
        box(shoe,steel,0,.19,.067,.158,.013,.006);
        for(let i=0;i<6;i++)bolt(shoe,-.067+i*.025,.19,.071,.003);
        bar(frame,black,[x,.249,z],[k*.156,.251,s*.157],.012);
      }else if(style==='B'){
        // Cross bracing and bolted corner nodes.
        for(const t of sides){
          bar(shoe,t>0?steel:edge,[-.083,.213+t*.03,.062],[.063,.213-t*.03,.062],.0045);
          for(const u of [-.083,.063]){
            disc(shoe,black,u,.213+t*.03,.062,.009,.01);
            bolt(shoe,u,.213+t*.03,.068,.004);
          }
          bar(frame,steel,[x+k*.035*t,.248,z],[k*.15,.19,s*.157],.007);
          bar(frame,black,[x+k*.035*t,.185,z],[k*.15,.261,s*.157],.008);
        }
        box(shoe,edge,-.01,.259,.055,.17,.01,.013);
      }else{
        // Faceted outer shroud with staggered cooling slots and skid lip.
        const contour=[[-.104,.187],[-.074,.173],[.059,.173],[.086,.197],[.086,.227],[.053,.255],[-.087,.255],[-.104,.24]];
        const vents=[];
        for(let i=0;i<6;i++){
          const a=-.079+.022*i;
          vents.push([[a,.193],[a+.011,.193],[a+.028,.236],[a+.017,.236]]);
        }
        panel(shoe,carbon,contour,.008,0,0,.065,vents);
        box(shoe,steel,-.008,.18,.071,.134,.005,.005);
        box(shoe,edge,.081,.215,0,.009,.065,.129,.004);
        for(const t of sides)bolt(shoe,.067*t,.246,.071,.003);
        box(fixed,carbon,k*.164,.216,s*(k<0?.095:.133),.112,.076,k<0?.048:.084,.008);
      }
    }
    // The deck ties both bridges together. Keep the wheel bays open below.
    for(const y of [.19,.247]){
      box(fixed,black,k*.194,y,0,.048,.018,k<0?.238:.365,.004);
      box(fixed,edge,k*.22,y,0,.004,.012,k<0?.238:.34);
      for(const s of sides)bar(fixed,edge,[k*.205,y,s*(k<0?.108:.125)],[k*.15,.267,s*.112],.008);
    }
  }
}
// Each rear pod is supported on the two faces adjacent to the chassis.
// The front face opens towards +X and the medial face towards the centre.
function rearGuide(body,pod,i,s){
  const fixed=group(body,'CornerGuide_'+i),mid=group(body,'Runner_'+i);
  fixed.userData.motionBoundary=mid.userData.motionBoundary=true;
  for(const lateral of [false,true]){
    const x=lateral?-.18:-.068,z=s*(lateral?.135:.209);
    const mount=(parent)=>{
      const part=group(parent,'',x,0,z);
      part.rotation.y=lateral?0:PI/2;
      part.scale.z=lateral?-s:1;
      part.scale.x=lateral?1:s;
      return part;
    };
    const base=mount(fixed),runner=mount(mid),tongue=mount(pod);
    // The slot opens towards the carrier. Successive stages retain
    // 32 mm overlap at a full 200 mm extension.
    for(const [part,depth,width,mat] of [[base,.019,.032,carbon],[runner,.012,.023,steel]]){
      box(part,mat,0,.227,depth,width,.132,.004);
      for(const t of sides){
        box(part,mat,t*(part===base?.0145:.008),.227,depth-.008,part===base?.003:.002,.132,.012);
        box(part,mat,t*(part===base?.013:.007),.227,depth-.015,part===base?.006:.004,.132,.002);
      }
    }
    box(tongue,edge,0,.227,.007,.012,.132,.004);
    box(tongue,black,0,.219,-.007,.008,.078,.024);
    // Moving saddle fastens to the two pod plates. Nothing reaches
    // across the running clearance into the stationary carbon cheek.
    panel(tongue,edge,oct(.033,.039,.008),.005,0,.216,-.018,
      [[-.02,.001,.006],[.02,.001,.006]]);
    for(const t of sides){
      bar(tongue,steel,[0,.216,-.014],[t*.025,.246,-.014],.003);
      for(const y of [.185,.246])bolt(tongue,t*.024,y,-.014,.0035);
    }
    // Inboard carbon cheeks meet at the inside corner of the wheel bay.
    // Triangular pockets leave a diagonal load path to both beam flanges.
    const span=lateral?.14:.101;
    const cheek=[[-.046,-.044],[-.027,-.066],[.026,-.066],[span,-.041],
      [span,.048],[.028,.067],[-.031,.067],[-.046,.05]];
    const relief=[[[.026,-.048],[span-.022,-.031],[.026,.022]],
                  [[.037,.046],[span-.014,-.021],[span-.014,.032]]];
    panel(base,carbon,cheek,.005,0,.225,.024,relief);
    box(base,edge,0,.226,.028,.033,.127,.004,.001);
    for(const sign of sides){
      const y=.225+sign*.046;
      bar(base,edge,[.021,y+sign*.011,.019],[span-.005,y-sign*.008,.019],.003);
      for(const u of [-.029,.023,span-.008]){
        const v=u>.03?.033:.044;
        disc(base,black,u,.225+sign*v,.020,.005,.003,'z',12);
        bolt(base,u,.225+sign*v,.018,.003);
      }
      // Vertical triangular gussets between the rail bed and the deck.
      const rib=panel(base,edge,[[0,0],[.028,0],[0,-.057]],.004,
        sign*.024,.293,.025,[[.007,-.012,.004]]);
      rib.rotation.y=-PI/2;
      box(base,steel,sign*.024,.294,.039,.012,.004,.031);
      disc(base,black,sign*.024,.298,.047,.003,.004,'y',8);
    }
    for(const y of [.17,.284])disc(base,alu,0,y,.029,.0035,.004,'z',8);
    bar(base,steel,[.022,.256,.018],[span-.016,.197,.018],.0025);

  }
}
function rearActuator(body,pods){
  const fixed=group(body,'LiftGantry');
  const heads=pods.slice(0,2).map((pod,i)=>group(pod,'LiftCrosshead_'+i));
  const x=-.253;
  for(const s of sides){
    const z=s*.104,cross=heads[sides.indexOf(s)];
    box(fixed,carbon,-.221,.467,z,.023,.392,.036,.003);
    // Static cylinder support and independent rod clevis, no aft slide.
    box(cross,black,-.265,.365,z,.009,.27,.030);
    bar(cross,steel,[-.265,.239,z],[-.204,.245,s*.17],.009);
    bar(cross,edge,[-.265,.357,z],[-.204,.246,s*.17],.009);
    bar(cross,black,[-.265,.239,z],[-.204,.186,s*.17],.009);
    bar(fixed,edge,[-.217,.383,z],[-.151,.31,s*.097],.009);
    box(fixed,edge,-.194,.307,z,.075,.014,.029);
    for(const a of [-.172,-.198])disc(fixed,alu,a,.317,z,.004,.008,'y',8);
  }
  // Each fixed cylinder drives only its own corner. The two guide rails
  // carry the overturning moment independently of the rods and seals.
  const air=group(fixed,'RearAirGuide');
  const rodX=x-.009;
  box(air,edge,-.236,.646,0,.025,.018,.242,.003);
  box(air,black,-.233,.288,0,.018,.012,.231,.002);

  const shell=new T.Shape();shell.absarc(0,0,.016,0,turn);
  const wiper=new T.Shape();wiper.absarc(0,0,.011,0,turn);
  for(const s of sides){
    const i=sides.indexOf(s),cross=heads[i],pistons=group(cross,'RearPistons_'+i);
    box(cross,edge,-.276,.491,s*.079,.014,.025,.076);
    const z=.053*s;
    const barrel=group(air,'',rodX,.05,z);
    panel(barrel,steel,shell,.266,0,.663,0,[[0,0,.013]]).rotation.x=PI/2;
    for(const k of sides){
      disc(barrel,edge,-.012,.663,k*.013,.002,.29,'y',10);
      disc(barrel,alu,-.012,.81,k*.013,.003,.004,'y',8);
      for(const y of [.524,.802])disc(barrel,alu,-.019,y,k*.011,.0025,.004,'x',8);
    }
    const profile=oct(.018,.018,.003);
    panel(barrel,black,profile,.012,0,.524,0,[[0,0,.006]]).rotation.x=PI/2;
    box(barrel,black,0,.802,0,.036,.012,.036,.002);
    panel(barrel,edge,wiper,.006,0,.515,0,[[0,0,.0055]]).rotation.x=PI/2;
    box(barrel,edge,.019,.596,0,.012,.018,.033);
    for(const y of [.536,.79])disc(barrel,black,0,y,0,.0163,.003,'y',24);
    // Both ends of the air lines stay on the fixed frame.
    for(const [y,lane] of [[.524,.024],[.802,.035]]){
      disc(barrel,copper,0,y,-s*.021,.005,.009,'z',8);
      disc(barrel,steel,0,y,-s*.026,.0045,.004,'z',10);
      hose(air,[[rodX,y+.05,s*.028],[rodX-.002,y+.05,s*.017],[rodX+.008,y+.035,s*.012],
        [-.24,y-.035,s*.011],[-.215,.367,s*lane],[-.178,.343,s*lane]],.0027);
      disc(air,edge,-.178,.346,s*lane,.005,.009,'y',8);
    }
    const rod=group(pistons,'',rodX,0,z);
    disc(rod,alu,0,.645,0,.005,.286,'y',16);
    disc(rod,edge,0,.788,0,.0125,.009,'y',20);
    disc(rod,black,0,.788,0,.0128,.003,'y',20);
    disc(rod,steel,0,.506,0,.005,.006,'y',6);
    disc(rod,black,0,.495,0,.01,.018);
    disc(rod,alu,0,.495,0,.004,.035,'z',12);
    for(const k of sides){
      box(rod,edge,-.006,.492,k*.012,.024,.017,.005,.002);
      disc(rod,black,0,.495,k*.018,.005,.002,'z',8);
    }
    for(const a of [.053,.104])for(const d of [-.007,.007])
      disc(cross,alu,-.285,.491+d,a*s,.003,.005,'x',8);
  }
}
function chassis(g,compare){
  const truck=group(g,'RearSlide');truck.userData.motionBoundary=true;
  const wheels=[];
  const pods=[];
  for(const x of [-1,1])for(const z of sides){
    const i=wheels.length,pod=x<0?group(truck,'CornerSlide_'+i):group(g,'FrontMount_'+i);
    pod.userData.motionBoundary=true;pods.push(pod);
    if(x<0)rearGuide(g,pod,i,z);
    else {
      box(g,edge,.084,.218,z*.22,.078,.07,.034,.004);
      for(const y of [.19,.245])bar(g,steel,[.052,y,z*.22],[.115,y,z*.22],.006);
    }
    wheels.push(swerve(pod,i,x*spec.wheelbase_m/2,z*spec.track_m/2));
  }
  for(let i=0;i<4;i++)armor(g,i);
  for(const style of compare?['A','B','C']:['C'])structure(g,pods,style);
  // Central spine and the high deck leave the four drive modules exposed.
  box(g,black,.035,.211,0,.279,.075,.202,.012);
  box(g,carbon,0,.216,0,.096,.098,.484,.014);
  for(const s of sides){
    box(g,black,0,.281,s*.139,.316,.012,.028,.003);
    for(let i=0;i<7;i++)disc(g,alu,-.14+.047*i,.283,s*.153,.004,.004,'y',8);
  }
  rearActuator(g,pods);
  const bores=[[pivot.x,0,.034],[pivot.x-yawCentres,0,.046]];
  for(const [y,r,d,m] of [[.278,.167,.012,steel],[.29,.165,.017,black]]){
    const race=new T.Shape();race.absarc(0,0,r,0,turn);
    panel(g,m,race,d,0,y,0,bores).rotation.x=PI/2;
  }
  for(const s of sides){
    disc(g,black,seat,.332,s*bay,.018,.044,'y');
    disc(g,steel,seat,.352,s*bay,.026,.006,'y');
    disc(g,edge,seat,.356,s*bay,.01,.003,'y');
    for(const x of [-.16,-.11,-.06,.06,.11,.16]){
      disc(g,alu,x,.311,s*.166,.004,.003,'y',8);
      disc(g,black,x,.313,s*.166,.002,.002,'y',6);
    }
    for(let i=0;i<6;i++)box(g,black,-.185+i*.019,.311,s*.109,.009,.002,.048,.001);
    for(const k of sides){
      const x=.18*k,z=.22*s,carrier=pods[(k<0?0:2)+sides.indexOf(s)];
      for(const d of [-.006,.006]){
        hose(carrier,[[x,.281,z+d],[.137*k,.292,z+d],[.084*k,.281,.232*s+d],[.11*k,.263,.196*s+d],[.135*k,.25,.162*s+d]],.004);
      }
      box(carrier,edge,.084*k,.285,.232*s,.009,.012,.025);
      box(carrier,black,.11*k,.264,.199*s,.024,.017,.018);
      disc(carrier,edge,.18*k,.258,.22*s,.041,.038,'y');
      disc(carrier,black,.18*k,.277,.22*s,.035,.006,'y');
      disc(carrier,steel,.18*k,.28,.22*s,.023,.002,'y');
      for(let i=0;i<6;i++)disc(carrier,black,.18*k+.017*cos(i*turn/6),.282,.22*s+.017*sin(i*turn/6),.0028,.002,'y',8);
    }
  }
  const light=group(g,'DualBar',.243,.322,0);light.rotation.z=PI/9;
  // Rear distribution box and paired looms run outside the folding spine.
  box(g,edge,-.158,.324,0,.124,.026,.135,.005);
  box(g,black,-.158,.339,0,.119,.005,.128);
  for(let i=0;i<7;i++)box(g,carbon,-.199+.013*i,.343,0,.006,.004,.085);
  for(const s of sides){
    for(const x of [-.21,-.106])disc(g,alu,x,.343,s*.054,.003,.004,'y',8);
    for(const d of [-.006,.006]){
      hose(g,[[-.251,.346,s*.04+d],[-.213,.362,s*.082+d],[-.125,.323,s*.089+d],[-.067,.321,s*.077+d],[-.036,.319,s*.042+d],[.004,.321,s*.024+d]],.004);
    }
    box(g,edge,-.125,.323,s*.089,.012,.014,.026);
    for(const x of [-.084,.058]){
      box(g,edge,x,.315,s*.147,.056,.009,.024);
      for(const k of sides)disc(g,alu,x+k*.021,.321,s*.147,.003,.004,'y',8);
    }
    bar(g,black,[-.084,.326,s*.147],[.058,.326,s*.147],.006);
  }
  // Both rear masts stay with the deck even when the spine lies flat.
  for(const [z,h] of [[-.033,.942],[.06,.75]]){
    const x=-.222;
    box(g,edge,x,.392,z,.017,.18,.019,.003);
    disc(g,carbon,x,(.34+h)/2,z,.013,h-.34,'y');
    for(const y of [.462,.67,h-.025]){
      disc(g,black,x,y,z,.017,.02,'y');
      bolt(g,x,y,z+.018,.003);
    }
    if(h>.8){
      box(g,steel,x,h,z-.021,.036,.009,.073,.002);
      box(g,black,x,h+.016,z-.043,.053,.028,.042,.006);
    }else{
      // Rear video head has its own yaw and pitch, independent of the waist.
      const pan=group(g,'MastYaw',x,h,z),tilt=group(pan,'MastPitch');
      pan.userData.motionBoundary=tilt.userData.motionBoundary=true;
      const vt=group(tilt,'VT03',.032-vt03Lens[0]*.001,-vt03Lens[1]*.001,0);
      populateVT03(vt,.001);
    }
  }
  hose(g,[[-.231,.346,-.054],[-.247,.496,-.049],[-.242,.604,.027],[-.222,.677,.06]]);
  return wheels;
}

function link(g,L,s,wide){
  const h=wide?.033:.029;
  disc(g,black,L*.55,0,0,.027,L*.64,'x');
  for(const x of [.052,L-.045])disc(g,steel,x,0,0,.029,.01,'x');
  disc(g,copper,L*.51,0,0,.028,.008,'x');
  disc(g,edge,L*.55,0,0,.028,.013,'x');
  for(const k of sides){
    const outline=[[.011,-h],[L-.035,-h],[L,-.023],[L,.023],[L-.035,h],[.011,h]];
    const holes=[];
    for(let j=0;j<4;j++){
      const x=.039+j*.032;
      holes.push([[x,-.02],[x+.026,-.02],[x+.013,.015]],[[x+.016,.02],[x+.042,.02],[x+.029,-.014]]);
    }
    panel(g,k>0?edge:steel,outline,.004,0,0,k*h,holes);
    for(let j=0;j<5;j++)bolt(g,.03+.034*j,.026,k*(h+.002),.002);
    bar(g,alu,[.023,-h,k*h],[L-.021,-h,k*h],.0025);
    bar(g,black,[.03,h,k*h],[L-.02,h,k*h],.003);
  }
  box(g,rubber,L*.48,0,0,.026,h*2+.006,h*2+.009,.004);
  hose(g,[[.006,.02,0],[.05,.04,.022*s],[.084,.065,.014*s],[.132,.054,-.017*s],[L-.02,.02,0]],.005);
  hose(g,[[.035,-.012,-.02*s],[.064,-.038,-.041*s],[.139,-.024,-.042*s],[L-.012,-.01,-.02*s]],.0036);
}
function arm(chest,s){
  const side=name(s),joints=[];
  let parent=chest;
  for(let j=0;j<7;j++){
    parent=group(parent,side+'J'+(j+1),j===3?upper:j===4?fore:0,0,j===0?s*half:0);
    parent.userData={motionBoundary:true,axis:axis[j].toArray()};
    joints.push(parent);
  }
  const [a,b,c,d,e,f,w]=joints;
  motor(a,0,0,0,.049,.07);
  disc(b,black,.044,0,0,.036,.044,'x');
  disc(b,alu,.054,0,0,.037,.006,'x');
  link(c,upper,s,true);
  motor(d,0,0,0,.032,.069);
  link(d,fore,s,false);
  disc(e,carbon,-.022,0,0,.031,.057,'x');
  disc(e,steel,-.04,0,0,.032,.007,'x');
  motor(f,0,0,0,.027,.062);
  disc(w,black,.032,0,0,.026,.052,'x');
  disc(w,steel,.053,0,0,.027,.007,'x');
  hose(w,[[.049,.021,-.011],[.028,.042,-.02],[-.005,.038,-.04],[-.008,.014,-.029]],.003);
  box(w,edge,.065,0,0,.026,.038,.069,.004);
  for(const k of sides)box(w,glow,.066,0,k*.035,.016,.005,.002,.001);
  for(const k of sides){
    const p=panel(w,k>0?alu:carbon,oct(.021,.036,.006),.003,.066,.021*k,0);p.rotation.x=PI/2;
    for(const z of [-.027,.027])disc(w,black,.072,.023*k,z,.003,.003,'y',8);
  }
  const tcp=group(w,side+'TCP',tool,0,0);
  const jaws=sides.map((k,i)=>{
    const jaw=group(tcp,side+'Pad'+i);
    box(jaw,steel,-.048,0,k*.001,.009,.021,.029,.002);
    box(jaw,rubber,0,0,k*.004,.023,.034,.008,.0015);
    box(jaw,alu,-.006,0,k*.01,.029,.03,.004,.001);
    for(const b of sides){
      bar(jaw,alu,[-.048,b*.013,k*.007],[-.025,b*.013,k*.019],.004);
      bar(jaw,alu,[-.025,b*.013,k*.019],[.004,b*.013,k*.009],.0036);
      for(const x of [-.025,0])disc(jaw,edge,x,b*.015,k*(x===0?.009:.019),.004,.003,'y',8);
    }
    return jaw;
  });
  return {joints,jaws,tcp};
}
// The output sprocket is open through the centre for the vertical feed.
function transmission(body,waist,chest){
  const x=pivot.x-yawCentres,h=.321;
  const input=group(body,'DualYawInput',x,h,0);
  const housing=group(body,'DM8009P',x,.288,0);
  disc(housing,black,0,0,0,.045,.05,'y',48);
  for(const y of [-.021,.022])disc(housing,steel,0,y,0,.0455,.003,'y',48);
  disc(input,edge,0,-.004,0,.032,.007,'y',32);
  disc(input,steel,0,.005,0,.024,.003,'y',32);
  disc(input,black,0,.008,0,.015,.004,'y',32);
  for(let i=0;i<8;i++)disc(input,alu,.019*cos(i*turn/8),.008,.019*sin(i*turn/8),.0025,.003,'y',8);
  hose(body,[[x-.04,.308,0],[x-.056,.323,-.01],[-.085,.326,-.032],[-.12,.333,-.032]]);
  motor(waist,0,0,-.07,.038,.071);
  box(waist,black,0,-.024,-.084,.059,.049,.009,.003);
  for(const node of [input,waist]){
    const y=node===input?0:h-pivot.y;
    const outline=[];
    for(let i=0;i<yawTeeth;i++)for(const [offset,r] of [[0,.038],[.27,.0385],[.4,.043],[.6,.043],[.73,.0385]]){
      const a=(i+offset)*turn/yawTeeth;outline.push([r*sin(a),r*cos(a)]);
    }
    panel(node,steel,outline,.005,0,y,0,[[0,0,node===input?.023:.033]]).rotation.x=PI/2;
  }
  const collar=new T.Shape();collar.absarc(0,0,.037,0,turn);
  panel(waist,edge,collar,.018,0,-.054,0,[[0,0,.032]]).rotation.x=PI/2;
  bar(waist,edge,[0,-.046,-.034],[0,-.039,-.084],.006);
  // Keep one link as the instancing source. Generic GLB viewers see the full chain.
  const chain=group(body,'DualYawChain',x,h,0);
  chain.userData.motionBoundary=true;
  for(let i=0;i<yawLinks;i++){
    const a=yawPin(i,0,V()),b=yawPin(i+1,0,V());
    const piece=group(chain,i===0?'YawRoller':'',...a.toArray());
    if(i===0)piece.userData.motionBoundary=true;
    piece.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x);
    disc(piece,steel,0,0,0,.0031,.012,'y',10);
    for(const s of sides){
      box(piece,black,yawPitch/2,s*.004,0,yawPitch,.002,.006);
      disc(piece,black,0,s*.004,0,.004,.002,'y',10);
    }
  }
  const drive=group(chest,'DualPitchInput',.032,0,0);
  const seat=group(chest,'DualPitchSeat',dock,0,0);
  const rod=group(drive,'DualPitchLink',0,-.049,0);
  for(const s of sides){
    for(const node of [drive,seat]){
      disc(node,black,0,0,s*.069,.017,.013);
      disc(node,steel,0,0,s*.077,.011,.005);
      box(node,edge,0,-.0245,s*.080,.014,.049,.005);
      disc(node,alu,0,-.049,s*.083,.009,.012);
      bolt(node,0,-.049,s*.09,.004);
      bolt(node,0,0,s*.082,.004);
    }
    const length=dock-.032;
    box(rod,carbon,length/2,0,s*.086,length,.014,.005);
    box(rod,steel,length/2,0,s*.089,length-.022,.003,.001);
  }
  return {input,drive,seat,rod};
}
function feed(waist,lift){
  // The vertical port sits inside the hollow yaw hub. Only the upper elbow folds.
  const tray=group(waist,'DualLowerFeed'),neck=group(lift,'DualFeed');
  const port=new T.Shape();port.absarc(0,0,.04,0,turn);
  panel(tray,black,port,.011,0,-.101,0,[[0,0,.033]]).rotation.x=PI/2;
  for(const [node,path] of [[tray,deckFeed],[neck,dualFeedPath]]){
    const length=path.getLength(),n=Math.ceil(length/.006);
    const {normals,binormals,tangents}=path.computeFrenetFrames(n,false);
    // Orient the cheeks across the duct so they stay parallel to the
    // side plates for the entire first bend. Transport through the second.
    if(Math.abs(normals[0].x)>.9){
      for(let j=0;j<=n;j++){
        const old=normals[j];normals[j]=binormals[j];binormals[j]=old.negate();
      }
    }
    const at=i=>path.getPointAt(i/n);
    for(const s of sides)for(const k of sides){
      const points=normals.map((normal,i)=>at(i).addScaledVector(normal,s*.018).addScaledVector(binormals[i],k*.018));
      mesh(node,steel,new T.TubeGeometry(new T.CatmullRomCurve3(points),n,.0024,7),0,0,0);
    }
    const pitch=.024,offset=.024;
    const links=Math.floor((length-2*offset)/pitch);
    const previous=[];
    for(let j=0;j<=links;j++){
      const i=Math.round((offset+j*pitch)*n/length);
      if(node===tray&&at(i).y>-.065)continue;
      const shoe=group(node,'',...at(i).toArray());
      shoe.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(tangents[i],normals[i],binormals[i]));
      for(const s of sides){
        // Pin, flanged roller and paired carbon cheeks. Keep the bore open.
        disc(shoe,steel,0,s*.026,0,.002,.055,'z',8);
        disc(shoe,edge,0,s*.026,0,.0036,.029,'z',12);
        for(const k of sides){
          disc(shoe,alu,0,s*.026,k*.014,.004,.002,'z',10);
          disc(shoe,black,0,s*.026,k*.023,.005,.006,'z',12);
          bolt(shoe,0,s*.026,k*.026,.0026);
        }
        const face=group(shoe,'',0,0,s*.023);
        panel(face,carbon,[[0,-.031],[.005,-.026],[.005,-.016],[.008,-.008],[.008,.008],
          [.005,.016],[.005,.026],[0,.031],[-.005,.026],[-.005,.016],[-.008,.008],
          [-.008,-.008],[-.005,-.016],[-.005,-.026]],.003,0,0,0);
        disc(face,steel,0,0,s*.003,.0053,.004,'z',12);
        disc(face,black,0,0,s*.006,.003,.002,'z',6);
        // Alternate the two laps so successive pivot pins share a link.
        const index=s===1?1:0;
        const p=at(i).addScaledVector(binormals[i],s*.026);
        if(previous[index]){
          const a=previous[index],delta=p.clone().sub(a);
          const link=group(node,'',...p.clone().lerp(a,.5).toArray());
          const axis=delta.clone().normalize(),up=binormals[i].clone().cross(axis).normalize();
          link.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(axis,up,axis.clone().cross(up)));
          const half=delta.length()/2;
          panel(link,j%2?edge:carbon,oct(half+.0035,.0045,.003),.002,0,0,s*(j%2?.001:-.001),
            [oct(half-.004,.0018,.001)]);
        }
        previous[index]=p;
      }
    }
    const ring=new T.Shape();ring.absarc(0,0,.034,0,turn);
    panel(node,node===tray?steel:black,ring,.006,0,0,node===tray?.064:.070,[[0,0,.024]]);
  }
  for(let i=0;i<8;i++)bolt(neck,.030*cos(i*turn/8),.030*sin(i*turn/8),.074);
  const ball=new T.SphereGeometry(.021,16,10);
  return Array.from({length:feedCapacity},(_,i)=>{
    const node=group(waist,'DualBall_'+i);
    mesh(node,white,ball,0,0,0);
    return node;
  });
}
function spineBridge(waist,lift){
  // The elbow passes through a closed window. Both webs run continuously
  // from the hollow journal to the shoulder box; no load goes into the hose.
  const bridge=group(lift,'SpineBridge'),support=group(waist,'SpineBearing');
  const z=.05;
  const outline=[[-.046,.013],[-.046,-.009],[-.037,-.029],[-.019,-.043],
    [.019,-.043],[.037,-.029],[.046,-.009],[.046,.19],[.041,.213],
    [.027,.247],[-.035,.247],[-.046,.209]];
  const port=[[-.033,.113],[-.023,.103],[.023,.103],[.033,.113],
    [.033,.181],[.023,.193],[-.023,.193],[-.033,.181]];
  panel(bridge,carbon,outline,.007,0,0,z,[[0,0,.038],[0,.069,.02],port,[-.004,.219,.014]]);
  for(const [node,r,bore,h,depth,m] of [
    [support,.046,.038,.041,.009,black],[support,.043,.037,.035,.003,steel],
    [bridge,.045,.038,.055,.003,edge],[bridge,.04,.037,.057,.002,alu]
  ]){
    const rim=new T.Shape();rim.absarc(0,0,r,0,turn);
    panel(node,m,rim,depth,0,0,h,[[0,0,bore]]);
  }
  for(const s of sides){
    box(support,edge,s*.035,-.032,.038,.012,.028,.014);
    bar(support,black,[s*.035,-.044,.038],[s*.031,-.044,.016],.005);
  }
  for(const [x,y] of [[-.031,.067],[-.038,.117],[-.038,.177],[-.037,.21],[.038,.115],[.038,.178]]){
    disc(bridge,steel,x,y,.008,.004,.084);
    for(const h of [-.038,.054])bolt(bridge,x,y,h,.0036);
  }
  for(const sign of sides){
    box(bridge,edge,sign*.04,.136,.054,.005,.124,.002);
    for(const y of [.079,.146,.195])bolt(bridge,sign*.04,y,.056,.0025);
  }
  for(const x of [-.025,.018])bolt(bridge,x,.241,.066,.004);
}
function torso(g){
  const belt=group(g,'Waist',...pivot.toArray());
  const lift=group(belt,'SpinePitch');
  spineBridge(belt,lift);
  panel(lift,black,[[-.045,.015],[.045,.015],[.045,.19],[.026,spine-.04],[-.045,spine-.04]],.006,0,0,-.034,
    [.078,.127,.176,.225].map(y=>[0,y,.019]));
  for(let j=0;j<5;j++)bolt(lift,.024,.047+.045*j,-.038,.003);
  box(lift,edge,0,.048,-.039,.07,.036,.016,.004);
  const balls=feed(belt,lift);
  const chest=group(lift,'Chest',0,spine,0);
  const mechanism=transmission(g,belt,chest);
  box(chest,black,-.049,0,0,.031,.133,.134,.008);
  box(chest,carbon,.005,.05,0,.078,.036,.131,.006);
  for(const s of sides){
    disc(chest,edge,0,0,s*.079,.048,.073);
    box(chest,black,.005,0,s*.051,.079,.131,.023,.008);
    disc(chest,steel,0,0,.079*s,.053,.008);
    disc(chest,black,0,0,.092*s,.05,.019);
    hose(chest,[[0,.003,.06*s],[.011,.067,.088*s],[.039,.067,.134*s],[.033,.008,.154*s]],.005);
  }
  // Perforated front plate with a flush, concentric chest coupling.
  const face=group(mechanism.seat,'ChestSeat');face.rotation.y=PI/2;
  const slots=[[0,0,.029]];
  for(const s of sides)for(const v of [-.044,-.018,.018,.044])slots.push([s*.052,v,.003]);
  panel(face,carbon,oct(.067,.069,.011),.014,0,0,-.016,slots);
  for(const [r,z,d,m] of [[.048,-.006,.007,edge],[.042,-.002,.004,black]]){
    const ring=new T.Shape();ring.absarc(0,0,r,0,turn);
    panel(face,m,ring,d,0,0,z,[[0,0,.029]]);
  }
  for(let j=0;j<6;j++)bolt(face,.037*cos(j*turn/6),.037*sin(j*turn/6),0,.0028);
  box(face,glow,0,.056,-.008,.058,.004,.003);
  for(const k of sides)box(face,glow,k*.068,0,-.016,.003,.074,.009,.001);
  const yoke=group(chest,'ShoulderLevel');
  return {belt,lift,chest,yoke,balls,mechanism,arms:sides.map(s=>arm(yoke,s))};
}
function unit(g){
  disc(g,black,0,0,0,.0248,.113,'y');
  for(const h of [-.062,.062]){
    disc(g,carbon,0,h,0,.038,.023,'y');
    disc(g,edge,0,h,0,.039,.007,'y');
  }
  for(const s of sides){
    box(g,white,0,0,s*.024,.026,.094,.002,.001);
    box(g,steel,0,0,s*.025,.005,.086,.002);
  }
}
function carryHandle(g,s){
  // The wrist closes along launcher X. The two replaceable contact faces
  // terminate at ±8 mm; the collars stay outside the 34 mm tall jaw pads.
  const grip=group(g,name(s)+'Handle',handle,0,s*span);
  box(grip,edge,0,0,0,.012,.096,.021,.002);
  box(grip,rubber,0,0,0,.015,.064,.024,.002);
  for(const k of sides){
    for(let i=-6;i<=6;i++){
      box(grip,black,k*.0077,i*.004,0,.0006,.0028,.021);
    }
    box(grip,edge,0,k*.033,0,.019,.004,.028,.0015);
    box(grip,alu,0,k*.036,0,.022,.002,.03,.0008);
    box(grip,black,0,k*.044,0,.023,.014,.029,.003);
    for(const x of [-.006,.006])bolt(grip,x,k*.044,s*.015,.002);
    // Two pocketed yokes pick up the rear adapter and forward carrier.
    const arm=group(grip,name(s)+(k>0?'UpperYoke':'LowerYoke'),0,k*.061,0);
    arm.rotation.x=-s*PI/2;
    const shape=[[-.015,-.012],[-.009,-.017],[.009,-.017],[.016,-.01],
      [.016,.021],[.048,.083],[.048,.101],[.031,.101],[.025,.085],
      [-.004,.044],[-.058,.082],[-.064,.097],[-.083,.097],[-.083,.078],[-.018,.019]];
    panel(arm,carbon,shape,.008,0,0,0,[[0,0,.004],
      [[-.059,.074],[-.013,.031],[-.008,.034],[-.051,.069]],
      [[.01,.035],[.013,.03],[.038,.078],[.033,.079]]]);
    const outer=-s*k;
    for(const [x,y] of [[0,0],[-.073,.087],[.039,.092]]){
      disc(arm,edge,x,y,outer*.005,.007,.003,'z',12);
      bolt(arm,x,y,outer*.007,.004);
    }
    box(grip,steel,0,k*.054,0,.024,.007,.027,.002);
    for(const [x,z,y] of [[-.073,.087,.029],[.039,.092,.026]]){
      const anchor=group(grip,'',x,k*.057,-s*z);
      bar(anchor,edge,[0,0,0],[0,-k*y,-s*.013],.0075);
      disc(anchor,steel,0,-k*y,-s*.013,.009,.012,'x',12);
      disc(anchor,black,.007,-k*y,-s*.013,.004,.004,'x',6);
    }
  }
}
async function launcher(g){
  const data=readFileSync(new URL('../../frontend/public/assets/robot-heavy-concept.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const body=scene.getObjectByName('HCLauncher');
  body.getObjectByName('HCRound').removeFromParent();
  body.position.set(0,0,0);body.quaternion.identity();
  body.traverse(o=>{if(o.material?.name==='TeamGlow')o.material=glow});
  g.add(body);
  for(const s of sides)carryHandle(g,s);
}
function bench(g){
  const x=pivot.x+.236+.131;
  box(g,edge,x,.39,0,.302,.02,.241,.006);
  box(g,carbon,x,.405,0,.31,.012,.247,.004);
  // The rear flange rests at 0.490 m. The detector's bottom flat is at 0.5168 m.
  box(g,edge,x-.123,.4505,0,.014,.079,.036,.002);
  for(const s of sides){
    box(g,black,x,.195,s*.096,.257,.39,.022,.005);
    box(g,steel,x,.392,s*.121,.217,.006,.002);
    box(g,edge,x+.058,.4639,s*.025,.074,.1058,.018,.003);
  }
}

// Combine decorative submeshes per rigid node. No baking across a joint or tool frame.
function batch(g){
  const buckets=new Map();
  function visit(o,parent){
    o.updateMatrix();
    const rel=parent.clone().multiply(o.matrix);
    if(o.isMesh){
      let geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      geo.deleteAttribute('uv');geo.deleteAttribute('uv1');
      geo=geo.applyMatrix4(rel);
      if(rel.determinant()<0){
        for(const attr of Object.values(geo.attributes))for(let i=0;i<attr.count;i+=3){
          for(let c=0;c<attr.itemSize;c++){
            const a=attr.getComponent(i,c);
            attr.setComponent(i,c,attr.getComponent(i+1,c));
            attr.setComponent(i+1,c,a);
          }
        }
      }
      if(!buckets.has(o.material))buckets.set(o.material,[]);
      buckets.get(o.material).push(geo);
    }else{
      for(const child of o.children)visit(child,rel);
    }
  }
  for(const o of [...g.children]){
    if(!o.isMesh&&o.name){batch(o);continue}
    visit(o,new T.Matrix4());o.removeFromParent();
  }
  for(const [mat,geos] of buckets){
    const geo=mergeVertices(mergeGeometries(geos),1e-6);
    const part=new T.Mesh(geo,mat);g.add(part);
  }
}

function exchangeStation(parent,s,tracks){
  const {head,q,p,slide,unit,lamps}=coreGeometry();
  const {center,rot}=coreFrame(s);
  const prefix=name(s);
  parent.add(head);head.position.copy(center);head.quaternion.copy(rot);
  head.traverse(o=>{o.name=prefix+o.name});
  lamps.strip.userData.segmentEnds=lamps.ends;
  // Show the two panel faces, pins and original hollow units on a static stand.
  const flange=V(-.136,0,0).applyQuaternion(rot).add(center);
  const {x,y,z}=flange;
  box(parent,black,x+.1,y/2,z,.065,y,.084,.006);
  box(parent,edge,x+.05,y,z,.155,.045,.08,.006);
  box(parent,edge,x+.1,.015,z,.192,.03,.192,.006);
  tracks.push([q,'quaternion'],[p,'quaternion'],[unit,'position'],[slide,'position']);
  return state=>{
    q.rotation.x=state?.q??0;p.rotation.z=state?.p??0;
    slide.position.y=state?.slide??-.208;unit.position.x=state?.depth??.169;
  };
}
export async function rig(compare=false){
  const scene=new T.Group();scene.name=modelName;scene.userData.displayName=modelName;
  const body=group(scene,'Chassis'),wheels=chassis(body,compare);
  const {belt,lift,chest,yoke,balls,arms,mechanism}=torso(body);
  const station=group(scene,'Station'),module=group(chest,'ChestModule');
  bench(station);await launcher(module);
  const units=sides.map(s=>{const u=group(scene,name(s)+'Unit');unit(u);return u});
  batch(scene);
  // Keep both lenses separate from the team material on the armour.
  const bar=scene.getObjectByName('DualBar');
  for(const part of li01Parts(glow)){
    // Keep LI01 indexed like the other rigid meshes in the runtime asset.
    part.geometry=mergeVertices(part.geometry,1e-6);
    part.position.set(...dualFace);
    bar.add(part);
  }
  const tracks=[[body,'quaternion'],[belt,'quaternion'],[lift,'quaternion'],[yoke,'quaternion'],
    [station,'scale'],[module,'scale'],[module,'position'],[module,'quaternion']];
  for(const {wheel,steer} of wheels)tracks.push([wheel,'quaternion'],[steer,'quaternion']);
  for(const ball of balls)tracks.push([ball,'position']);
  for(const node of Object.values(mechanism))tracks.push([node,'quaternion']);
  for(const {joints,jaws} of arms){
    for(const joint of joints)tracks.push([joint,'quaternion']);
    for(const jaw of jaws)tracks.push([jaw,'position']);
  }
  for(const u of units)tracks.push([u,'position'],[u,'quaternion'],[u,'scale']);
  const cores=group(scene,'Level4Station');
  tracks.push([cores,'scale']);
  const moveCores=sides.map(s=>exchangeStation(cores,s,tracks));
  const apply=state=>{
    const {align,turn,fold,origin}=state;
    body.rotation.y=turn;belt.rotation.y=state.yaw;
    balls.forEach((ball,i)=>feedPointAt(i,0,fold,ball.position));
    mechanism.input.rotation.y=state.yaw;
    lift.rotation.z=fold;yoke.rotation.z=-fold;
    for(const {wheel,steer,yaw,speed} of wheels){
      steer.rotation.y=yaw*align;wheel.rotation.z=-speed*turn;
    }
    for(let i=0;i<2;i++){
      const {q,gap,point,orientation}=state.arms[i],u=units[i];
      moveCores[i](state.arms[i].core);
      arms[i].joints.forEach((j,k)=>j.quaternion.setFromAxisAngle(axis[k],q[k]));
      arms[i].jaws.forEach((jaw,j)=>jaw.position.z=sides[j]*gap);
      u.scale.setScalar(point?1:0);
      u.position.copy(point??V());u.quaternion.copy(orientation??new T.Quaternion());
    }
    cores.scale.setScalar(state.arms[0].core?1:0);
    station.scale.setScalar(origin?1:0);
    module.scale.setScalar(origin?1:0);
    if(origin)module.position.copy(origin).sub(hub());
    else module.position.set(0,0,0);
    module.quaternion.identity();
    scene.updateMatrixWorld(true);
  };
  return {scene,tracks,apply};
}
