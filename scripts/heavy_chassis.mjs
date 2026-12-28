import {frameDetails} from './heavy_cad.mjs';
// Low-poly redraw of 底盘2.4/底盘2.3.SLDASM. Assembly Z is forward,
// Y is up. Origin halfway between axles, 126.475 mm below the CAD datum.
import * as T from 'three';

export function installChassis(p,kit){
  const {carbon,black,edge,alloy,rubber,blue,steel,group,mesh,box,disk,plate,bar}=kit;
  const frame=p.base,groups=[{},{}],joints=new Map();
  frame.clear();
  const anchors={
    Thigh:[-.06155321,.24043462],Shank:[.07114066,.231416],
    Drive:[-.13498372,.20818559],Tube:[.02828673,.20507915],Rod:[-.13298372,.27318559],
    Rail:[.18027478,.07717455],WheelFront:[.18027478,.07717455],WheelRear:[-.18027478,.07690295],
  };
  for(const side of [0,1])for(const [kind,[x,y]] of Object.entries(anchors)){
    const wheel=kind==='WheelFront'||kind==='WheelRear';
    const group=wheel?p.chassis.wheels[2*side+Number(kind==='WheelRear')]:new T.Group();
    group.clear();
    group.rotation.set(0,0,0);
    group.position.set(x,y,(side?1:-1)*(kind==='WheelFront'?.22395:kind==='WheelRear'?.222925:0));
    frame.add(group);
    groups[side][kind]=group;
    if(!wheel)joints.set(group,'HC'+kind+side);
  }

  // Millimetres in the side view below. Each link is cut about its own
  // bearing, so each end stays on the pin when the suspension changes.
  const point=([x,y])=>new T.Vector2(x*.001,y*.001);
  function bevel(g,m,x,y,z,w,h,d,c=4){
    const a=w/2,b=h/2;
    const profile=[[-a+c,b],[a-c,b],[a,b-c],[a,-b+c],[a-c,-b],[-a+c,-b],[-a,-b+c],[-a,b-c]];
    return plate(g,m,profile.map(([u,v])=>[(x+u)*.001,(y+v)*.001]),d*.001,z*.001);
  }
  function link(g,m,x,y,z,w,d){
    const holder=group(g,0,0,0);holder.rotation.z=Math.atan2(y,x);
    const l=Math.hypot(x,y);
    bevel(holder,m,l/2,0,z,l+w,w,d,w*.27);
  }
  function bearing(g,x,y,z,s,r){
    disk(g,black,x,y,z,r,.012,'z',24);
    disk(g,steel,x,y,z+s*.006,r*.76,.004,'z',24);
    disk(g,blue,x,y,z+s*.009,r*.44,.004,'z',16);
    disk(g,alloy,x,y,z+s*.012,r*.18,.003,'z',8);
  }
  function wheel(g,s,hand){
    disk(g,edge,0,0,0,.058,.033,'z',40);
    for(const sign of [-1,1]){
      disk(g,carbon,0,0,sign*.017,.058,.003,'z',40);
      disk(g,edge,0,0,sign*.019,.047,.003,'z',40);
      disk(g,steel,0,0,sign*.021,.033,.004,'z',32);
    }
    bearing(g,0,0,s*.024,s,.026);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      disk(g,black,.041*Math.cos(a),.041*Math.sin(a),s*.021,.0045,.002,'z',10);
    }
    // Sixteen canted barrel rollers around the measured 153.8 mm tyre.
    const profile=[[0,-19],[7,-19],[9.4,-12],[10,0],[9.4,12],[7,19],[0,19]].map(point);
    const roller=new T.LatheGeometry(profile,10);
    for(let k=0;k<16;k++){
      const a=k*Math.PI/8;
      const pivot=group(g,.0669*Math.cos(a),.0669*Math.sin(a),0);
      pivot.rotation.z=a;
      mesh(pivot,roller,rubber,0,0,0).rotation.x=hand*Math.PI/4;
    }
  }
  function belt(g,s){
    // Centres from 大带轮 and the two 新小轮2 instances, relative to the
    // front hub. Tangent lines and pulley arcs form both sides of the belt.
    const pulleys=[[-80,-16.82,42.85],[50.47,-23.53,29.8],[131.39,150,29.8]];
    const angles=pulleys.map(([x,y,r],i)=>{
      const [a,b,t]=pulleys[(i+1)%3];
      return Math.atan2(b-y,a-x)-Math.acos((r-t)/Math.hypot(a-x,b-y));
    });
    function contour(inset){
      const path=[];
      pulleys.forEach(([x,y,r],i)=>{
        const start=angles[(i+2)%3],turn=(angles[i]-start+Math.PI*2)%(Math.PI*2);
        const steps=Math.ceil(turn*10);
        for(let k=0;k<=steps;k++){
          const a=start+turn*k/steps;
          path.push(point([x+(r-inset)*Math.cos(a),y+(r-inset)*Math.sin(a)]));
        }
      });
      return path;
    }
    const shape=new T.Shape(contour(0));
    shape.holes.push(new T.Path(contour(6).reverse()));
    mesh(g,new T.ExtrudeGeometry(shape,{depth:.015,bevelEnabled:false}),rubber,0,0,.18625*s-.0075);
    for(const [x,y,r] of pulleys){
      disk(g,edge,x*.001,y*.001,s*.18625,(r-6)*.001,.016,'z',32);
      disk(g,black,x*.001,y*.001,s*.195,(r-10)*.001,.003,'z',24);
    }
    const upright=group(g,.05047,-.02353,0);
    link(upright,carbon,80.92,173.53,s*174,34,9);
    link(upright,edge,80.92,173.53,s*197,19,6);
    link(upright,carbon,-130.47,6.71,s*171,43,12);
    link(g,carbon,0,68,s*172,32,12);
    for(const [x,y] of pulleys)bearing(g,x*.001,y*.001,s*.202,s,.012);
    for(const sign of [-1,1]){
      box(g,edge,sign*.032,.084,s*.165,.013,.049,.01);
      disk(g,steel,sign*.032,.061,s*.172,.005,.055,'y',12);
    }
  }

  frameDetails(frame,groups,kit);
  // Magazine liner and folded returns directly beneath the slotted hatch.
  box(frame,black,.168,.231,0,.161,.004,.244);
  for(const sign of [-1,1]){
    box(frame,edge,.168,.254,sign*.12,.161,.042,.004);
    box(frame,edge,.168,.272,sign*.114,.161,.006,.008);
    box(frame,carbon,.168,.267,sign*.057,.161,.004,.114);
    for(const x of [.1,.157,.218])box(frame,edge,x,.25,sign*.116,.009,.034,.004);
    for(const z of [.031,.058,.085])box(frame,edge,.17,.270,sign*z,.122,.002,.003);
    box(frame,carbon,.129,.075,sign*.061,.238,.004,.122);
    box(frame,edge,.236,.1005,sign*.119,.026,.047,.006);
    box(frame,edge,.242,.128,sign*.119,.014,.008,.006);
  }
  // Recessed closure below the yaw bridge. Leave both shaft bores open.
  const lid=group(frame,0,.254,0);lid.rotation.x=-Math.PI/2;
  plate(lid,carbon,[[-.174,-.123],[.067,-.123],[.067,.123],[-.174,.123],
    [-.174,.044],[-.089,.044],[-.089,-.044],[-.174,-.044]],.004,0,
    [[-.006925,0,.0603],...[-.0624,.0486].flatMap(x=>[-.032,.032].map(z=>[x,z,.003]))]);
  for(const s of [-1,1]){
    box(frame,edge,-.1225,.26947455,s*.101,.055,.010,.014);
    box(frame,edge,-.004,.26947455,s*.101,.141,.010,.014);
    for(const x of [-.144,-.05,.046]){
      box(frame,black,x,.26024,s*.101,.015,.00848,.014);
      disk(frame,steel,x,.2754,s*.101,.0035,.002,'y',8);
    }
    // Front unit seats supported on the front bulkhead and guide cheeks.
    bevel(frame,carbon,180.3,263,168*s,100,83,14,10);
    bevel(frame,edge,180.3,270,176*s,76,50,3,7);
    for(const x of [.187,.244]){
      box(frame,edge,x,.302,s*.148,.014,.043,.023);
      box(frame,edge,x,.306,s*.166,.014,.003,.014);
      box(frame,edge,x,.3165,s*.203,.014,.014,.09);
      bar(frame,steel,[x,.29,s*.159],[x,.313,s*.239],.005);
      disk(frame,alloy,x,.330,s*.241,.003,.003,'y',8);
    }
    box(frame,carbon,.225,.3265,s*.22,.119,.006,.12,.002);
    disk(frame,black,.225,.334,s*.22,.052,.009,'y',40);
    disk(frame,steel,.225,.34025,s*.22,.044,.0035,'y',40);
    for(const x of [.17,.28])for(const z of [.165,.275])
      disk(frame,steel,x,.3305,s*z,.003,.002,'y',8);
    for(const x of [.106,.23]){
      box(frame,edge,x,.2825,s*.091,.018,.004,.026,.001);
      disk(frame,steel,x,.2855,s*.091,.004,.002,'y',8);
    }
    for(const x of [-.165,-.104,-.064,.052,.078,.24])
      disk(frame,steel,x,x>.06?.2815:.2795,s*.131,.003,.002,'y',8);
    for(const side of [-1,1]){
      const x=.1803+side*.032;
      box(frame,steel,x,.206,s*.165,.009,.094,.008);
      disk(frame,black,x,.222,s*.171,.007,.065,'y',16);
    }
    box(frame,carbon,.276,.267,s*.043,.043,.021,.014);
    box(frame,edge,-.200,.172,s*.043,.043,.024,.014);
    const {WheelRear,WheelFront,Rail,Thigh,Shank,Tube,Rod,Drive}=groups[s>0?1:0];
    wheel(WheelRear,s,s);wheel(WheelFront,s,-s);
    belt(Rail,s);
    disk(Shank,black,-.251415,-.154513,.185*s,.029,.037);
    bearing(Drive,0,0,.188*s,s,.022);
    bearing(Tube,0,0,.201*s,s,.015);
    bearing(Rod,0,0,.201*s,s,.014);
    const axis=Math.atan2(.27318559-.20507915,-.13298372-.02828673);
    const sleeve=group(Tube,0,0,.204*s),shaft=group(Rod,0,0,.204*s);
    sleeve.rotation.z=axis;shaft.rotation.z=axis+Math.PI;
    disk(sleeve,blue,.055,0,0,.0075,.094,'x',16);
    disk(sleeve,edge,.100,0,0,.008,.009,'x',16);
    disk(shaft,steel,.072,0,0,.004,.139,'x',12);
  }
  // The saved assembly has one bottom guide on this side.
  link(group(frame,-.001,.136,0),edge,0,-102,166,16,9);
  disk(frame,rubber,-.001,.034,.166,.0225,.016);
  disk(frame,steel,-.001,.034,.175,.008,.003);
  return joints;
}
