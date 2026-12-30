import * as T from 'three';
import {casting} from './lobSight';

// HCLauncher, metres. The SM11 lower flat is at -32 mm, its two pairs
// of tapped holes at 192.3 and 222.3 mm. Keep the centre of the stand free.
export function heavyCamera(launcher:T.Object3D){
  const existing=launcher.getObjectByName('HeavyAimLens');
  if(existing)return existing;
  const eye=new T.Group();
  eye.name='HeavyAimLens';
  eye.position.set(.282,-.055,0);
  eye.scale.setScalar(.001);
  launcher.add(eye);
  const shell=casting(eye),black=0x171c25,edge=0x464f60,steel=0xa5afbf;
  shell.box(edge,-54,21,0,80,4,24);
  shell.box(black,-50,0,0,79,32,32);
  for(const s of [-1,1]){
    shell.box(edge,-45,0,s*17,96,38,2);
    for(const x of [-89.7,-59.7])shell.box(steel,x,19.5,s*8,4,1,4);
    for(const x of [-72,-65,-58,-51])shell.box(black,x,0,s*18.2,3,19,.6);
    shell.box(edge,-45,18*s,0,96,2,34);
    for(const x of [-85,-15])shell.pin(steel,x,4,s*18,1.8,1.5);
  }
  shell.box(edge,-92,0,0,2,34,34);
  // Recessed coated objective and separate retaining collars.
  shell.barrel(black,-7,14,8);
  shell.barrel(steel,-2.5,12,1);
  shell.barrel(black,-1.5,11,1);
  shell.barrel(0x155069,-.55,8.5,1.1);
  shell.finish();
  return eye;
}

// Same 118 mm head and 60 mm feed bend as scripts/heavy_body.mjs.
// The bearing bore stays open on the feed side. All dimensions in mm.
export function fitPitchYoke(elbow:T.Object3D){
  if(elbow.getObjectByName('PitchYoke'))return;
  const yoke=new T.Group();
  yoke.name='PitchYoke';
  yoke.scale.setScalar(.001);
  elbow.add(yoke);
  const c=casting(yoke),carbon=0x272b36,edge=0x515968,steel=0xb5bfcc,blue=0x63598b,black=0x12151c;
  const shape=new T.Shape();
  shape.moveTo(0,39);
  shape.lineTo(34,39);shape.lineTo(68,34);shape.lineTo(78,25);
  // Leave the underside open for the upper arm's swept web.
  shape.lineTo(78,-8);shape.lineTo(60,-5);shape.lineTo(48,-6);shape.lineTo(28,-39);
  shape.lineTo(0,-39);shape.absarc(0,0,39,-Math.PI/2,Math.PI/2,true);
  const bore=new T.Path();bore.absarc(0,0,30,0,Math.PI*2,false);shape.holes.push(bore);
  const window=new T.Path();
  window.moveTo(35,4);window.quadraticCurveTo(35,-1,42,0);
  window.lineTo(57,1);window.quadraticCurveTo(62,1,62,6);
  window.lineTo(62,14);window.quadraticCurveTo(62,20,57,21);
  window.lineTo(42,24);window.quadraticCurveTo(35,24,35,17);
  window.closePath();shape.holes.push(window);
  const race=new T.Shape();race.absarc(0,0,38,0,Math.PI*2,false);race.holes.push(bore);
  for(const s of [-1,1]){
    const z=45.5*s;
    c.put(new T.ExtrudeGeometry(shape,{depth:6,bevelEnabled:false,curveSegments:18}),carbon,0,0,z-3);
    c.put(new T.ExtrudeGeometry(race,{depth:2,bevelEnabled:false,curveSegments:24}),edge,0,0,41.5*s-1);
    for(const sign of [-1,1]){
      if(sign>0)c.rail(edge,28,35,68,30,49*s,4,1);
      c.pin(steel,30,sign*26,49*s,3,2);
      c.pin(black,30,sign*26,50*s,1.5,1);
      const y=sign>0?20:0;
      c.pin(steel,70,y,49*s,3.5,2);
      c.pin(black,70,y,50*s,1.8,1);
      c.box(edge,70,y,(sign>0?34:38)*s,11,11,sign>0?17:10);
    }
    c.rail(blue,65,0,65,14,49*s,2,1);
    for(let i=0;i<8;i++){
      const a=Math.PI*i/4,x=34*Math.cos(a),y=34*Math.sin(a);
      c.pin(steel,x,y,56*s,2.6,1.5);
      c.pin(black,x,y,57*s,1.25,.6);
    }
  }
  for(const sign of [-1,1]){
    const x=sign>0?54:21;
    c.box(edge,x,sign*34,0,9,5,85);
    c.box(blue,x,sign*37,0,6,1,42);
  }
  c.finish();

  // Feed-side cover stays on the upper arm; the inner race pitches with
  // the elbow. Retain the original 60 mm opening for the curved guide.
  const cover=new T.Group();
  cover.name='PitchBearingCover';
  cover.position.copy(elbow.position);
  cover.scale.setScalar(.001);
  elbow.parent!.add(cover);
  const cap=casting(cover);
  function ring(r:number,inner:number,z:number,depth:number,color:number){
    const outline=new T.Shape(),hole=new T.Path();
    outline.absarc(0,0,r,0,Math.PI*2,false);
    hole.absarc(0,0,inner,0,Math.PI*2,true);
    outline.holes.push(hole);
    cap.put(new T.ExtrudeGeometry(outline,{depth,bevelEnabled:false,curveSegments:32}),color,0,0,z);
  }
  ring(46.5,30.5,83.9,1.9,blue);
  ring(45,32,85.8,1.2,edge);
  ring(33,30.5,85.8,1.6,steel);
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/4,x=39*Math.cos(a),y=39*Math.sin(a);
    cap.pin(black,x,y,87.2,4,.6);
    cap.pin(steel,x,y,87.8,3,1);
    cap.pin(black,x,y,88.4,1.6,.4);
  }
  cap.finish();
}
