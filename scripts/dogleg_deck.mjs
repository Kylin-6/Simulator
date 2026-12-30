import {seatSpringEyes} from './dogleg_spring.mjs';
import {yawDrive} from './yaw_drive.mjs';
import {Shape,Path,ExtrudeGeometry,BufferGeometry,Float32BufferAttribute,BoxGeometry,CylinderGeometry,TorusGeometry,Color,Vector3} from 'three';
import mount from './balance_mount.json' with {type:'json'};
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {read,pack} from './glb_io.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

// Run after FI02. Both exports share the same chassis in millimetres.
const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,12);
function rebuild(b){
  const {doc,data,node}=read(b);
  for(const [key,s] of [['MID360_0',-1],['MID360_1',1]]){
    const t=node(key).translation;
    assert.equal(t[2],s*.18);
    t[1]-=.04;
    node(key).rotation=[s*Math.sin(Math.PI/12),0,0,Math.cos(Math.PI/12)];
  }
  seatSpringEyes({doc,node,data});
  const anchors={1:{},'-1':{}};
  const batches=doc.meshes[node('Chassis_CAD').mesh].primitives.map(({attributes:a,indices,material})=>{
    const ids=[a.POSITION,a.NORMAL,a.COLOR_0,indices].map(i=>doc.accessors[i]);
    const types=[Float32Array,Float32Array,Uint16Array,Uint16Array];
    const [p,n,c,ix]=ids.map((acc,i)=>{
      assert.equal(acc.componentType,i<2?5126:5123);
      return Array.from(new types[i](Uint8Array.from(data[acc.bufferView]).buffer));
    });
    // Refold the three rectangular rear placeholders into the battery
    // shoe, NUC housing and shelf. Keep the original face normals.
    if(doc.materials[material].name==='RobotMatteGraphite'){
      for(const [lo,hi,centre,size] of [
        [[-179.97,86.53,8.4],[-120.97,212.53,141.4],[-150,94,-74],[60,12,115]],
        [[-181.4,173.78,-120.05],[-98,213.28,-16.55],[-150,194,74],[60,42,107]],
        [[-204,101,-121.3],[-124,114,-15.3],[-150,169,74],[64,8,112]]
      ]){
        const corners=new Set();
        for(let j=0;j<p.length;j+=3){
          const xyz=p.slice(j,j+3).map(v=>Math.round(v*1e5)/100);
          if(!xyz.every((v,i)=>v===lo[i]||v===hi[i]))continue;
          corners.add(xyz.join());
          xyz.forEach((v,i)=>p[j+i]=(centre[i]+(v===lo[i]?-.5:.5)*size[i])*.001);
        }
        assert.equal(corners.size,8);
      }
    }
    // The old panels rise at 0.24 rad. Measure their bottom and width
    // in panel coordinates, then seat them between the cap and outer lip.
    const axis=new Vector3(1,0,0),angle=Math.atan2(30,70);
    for(const s of [-1,1]){
      const plate=[];
      for(let j=0;j<p.length;j+=3){
        const v=new Vector3().fromArray(p,j).multiplyScalar(1000);
        if(v.y>260&&v.y<284&&Math.abs(v.y-280.79)>.01&&s*v.z>35&&s*v.z<116&&Math.abs(v.x)<=110.01)
          plate.push([j,v.applyAxisAngle(axis,s*.24)]);
      }
      assert.ok(plate.length);
      const bottom=Math.min(...plate.map(([,v])=>v.y));
      const start=Math.min(...plate.map(([,v])=>s*v.z));
      const end=Math.max(...plate.map(([,v])=>s*v.z));
      if(doc.materials[material].name==='RobotMatteGraphite')Object.assign(anchors[s],{bottom,start,end});
      const ref=anchors[s],scale=(110.9-52.1)/Math.cos(angle)/(ref.end-ref.start);
      for(const [j,v] of plate){
        v.y-=ref.bottom;
        v.z=(v.z-s*ref.start)*scale;
        v.applyAxisAngle(axis,s*angle);
        v.y+=280.79-(52.1-50.17)*30/70;
        v.z+=s*52.1;
        v.multiplyScalar(.001).toArray(p,j);
        const normal=new Vector3().fromArray(n,j).applyAxisAngle(axis,s*.24);
        normal.z/=scale;
        normal.normalize().applyAxisAngle(axis,s*angle).toArray(n,j);
      }
    }
    // Recess the side decks and open the upper rail under both sensors.
    // Clip crossing faces and interpolate their original colour and normals.
    const xyz=i=>p.slice(i*3,i*3+3).map(v=>v*1000);
    const emit=poly=>{for(let j=2;j<poly.length;j++)ix.push(poly[0],poly[j-1],poly[j]);};
    const src=ix.splice(0);
    for(let t=0;t<src.length;t+=3){
      let poly=src.slice(t,t+3);
      const v=poly.map(xyz);
      // The old 4 mm cover crossed the 4310 can. Its four bolt heads
      // sit on the new upper face, clear of the motor counterbore.
      if(v.every(([x,y,z])=>Math.abs(x)<108.01&&Math.abs(z)<=52.01&&y>=280.78&&y<=284.80)&&
        doc.materials[material].name==='MachinedAlloy'&&v.every(([,y])=>y<284.80))continue;
      const s=Math.sign(v[0][2]);
      const planes=[q=>q[0]+63,q=>54-q[0],q=>q[1]-211,q=>q[2]*s-127,q=>225-q[2]*s];
      if(planes.some(f=>v.every(q=>f(q)<=0))){emit(poly);continue;}
      // Remove the old triangular seats and their feet as complete parts.
      if(v.every(([x,y,z])=>Math.abs(z)>=129&&Math.abs(z)<=185.1&&y>253&&x>-31&&x<51))continue;
      for(const f of planes){
        const inside=[],outside=[];
        for(let j=0;j<poly.length;j++){
          const a=poly[j],b=poly[(j+1)%poly.length],u=f(xyz(a)),w=f(xyz(b));
          (u>0?inside:outside).push(a);
          if((u>0)===(w>0))continue;
          const q=p.length/3;
          for(const [stream,width] of [[p,3],[n,3],[c,4]]){
            for(let k=0;k<width;k++)stream.push(stream[a*width+k]+(stream[b*width+k]-stream[a*width+k])*u/(u-w));
          }
          inside.push(q);outside.push(q);
        }
        emit(outside);poly=inside;
        if(!poly.length)break;
      }
    }
    for(let j=0;j<p.length;j+=3){
      const [x,y,z]=xyz(j/3);
      if(Math.abs(x)>90&&Math.abs(x)<106&&Math.abs(z)>31&&Math.abs(z)<49&&y>284.78&&y<287.50)p[j+1]+=.009;
    }
    function add(g,x,y,z,rgb,rough=.48,metal=.28){
      const base=p.length/3,col=new Color(rgb).toArray().map(q=>Math.round(q*65535));
      g.deleteAttribute('uv');
      g=mergeVertices(g);
      g.translate(x,y,z);
      for(const q of g.attributes.position.array)p.push(q*.001);
      n.push(...g.attributes.normal.array);
      for(let k=0;k<g.attributes.position.count;k++)c.push(...col,Math.round(255*rough)*256+Math.round(255*metal));
      for(const k of g.index.array)ix.push(base+k);
    }
    return {add,save(){
      const used=new Map();
      const compact=[[],[],[]];
      for(let j=0;j<ix.length;j++){
        const v=ix[j];
        if(!used.has(v)){
          used.set(v,used.size);
          [p,n,c].forEach((arr,k)=>{const width=k===2?4:3;compact[k].push(...arr.slice(v*width,(v+1)*width));});
        }
        ix[j]=used.get(v);
      }
      [p,n,c].forEach((arr,k)=>{arr.length=0;arr.push(...compact[k]);});
      assert.ok(p.length/3<65536);
      console.log('added',ix.length/3-ids[3].count/3,'faces',p.length/3-ids[0].count,'vertices');
      [p,n,c,ix].forEach((values,i)=>{
        ids[i].count=i===3?ix.length:p.length/3;
        data[ids[i].bufferView]=Buffer.from(new types[i](values).buffer);
      });
    }};
  });
  const [{add},alloy]=batches;
  const black=0x17191e,carbon=0x353740,silver=0xabb1bb,brass=0xe8a437,pcb=0x126459;
  const box=(x,y,z,w,h,d,color)=>add(new BoxGeometry(w,h,d),x,y,z,color);
  const disc=(y,r,h,color,count=32)=>alloy.add(new CylinderGeometry(r,r,h,count),0,y,0,color,.38,.5);
  const bolt=(x,y,z)=>alloy.add(new CylinderGeometry(2.6,2.6,1.4,6),x,y+.7,z,silver);
  // 184 mm existing turntable top at Y=155. The textured load sits above it.
  disc(156,90,2,black);
  disc(161,48,8,0x636976);
  disc(167,25,4,black);
  disc(171,14,4,silver,8);
  disc(174,7,2,brass,6);
  for(const r of [50,89])add(new TorusGeometry(r,1.5,5,40).rotateX(Math.PI/2),0,158.5,0,silver);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    add(new BoxGeometry(40,8,4).rotateY(-a),67*Math.cos(a),161,67*Math.sin(a),0x939aa6);
    bolt(36*Math.cos(a),165,36*Math.sin(a));
  }
  // Vented covers. Separate rails leave open slots over the boards.
  function cover(x,y,width,depth){
    for(const s of [-1,1]){
      box(x+s*(width/2-6),y+1.5,0,12,3,depth,carbon);
      for(const z of [-depth/2+8,depth/2-8,0])bolt(x+s*(width/2-6),y+3,z);
      box(x,y+1.5,s*(depth/2-6),width-24,3,12,carbon);
    }
    for(let j=-7;j<=7;j++){
      box(x,y+1.5,j*16,width-24,3,8,carbon);

    }
  }
  cover(-150,244.4,76,268);
  // Keep the front armour mount clear of the centre latch.
  cover(154,232.79,84,268);
  // Viewed from the rear, -Z is left. Use the project TB48 shell
  // at its original scale and retain its moulded top and latch.
  const cell=new BufferGeometry();
  cell.setAttribute('position',new Float32BufferAttribute(mount.TB48.points.map(x=>x/100),3));
  cell.setIndex(mount.TB48.indices);
  cell.computeVertexNormals();
  add(cell,-4.9,-116.32,-71.25,0x363940,.45,.1);
  for(let j=0;j<4;j++)box(-150,235.4,-86+j*6,5,1.3,3,0xaeec76);
  // NUC top rim, grille and rear I/O.
  box(-150,216.5,74,60,3,107,0x89909c);
  box(-150,219,74,57,2,104,black);
  for(let i=-8;i<=8;i++)box(-150,220.6,74+i*5,44,1.2,2,0x565b65);
  for(const z of [38,58,80,103]){
    box(-181,195,z,2,11,17,silver);
    box(-182.2,195,z,.5,8,14,black);
    box(-182.6,196,z,.4,2,11,z<70?0x236bb4:brass);
  }
  for(const s of [-1,1]){
    for(const x of [-183,-117]){
      box(x,204.7,s*74,4,79.4,8,0x636976);
      box(x,167,s*74,6,4,86,0x636976);
    }
    box(145,147.79,s*80,58,14,108,black);
    box(145,155.79,s*80,58,2,108,pcb);
    {
      const x=145,y=156.79;
      box(x,y+4,s*83,39,8,60,black);
      for(let j=-3;j<=3;j++)box(x+j*5,y+12,s*83,1.8,8,56,0x767e89);
      for(let j=-1;j<=1;j++){
        const u=x+j*15;
        add(new CylinderGeometry(6,6,14,10),u,y+7,s*41,0x242939);
        alloy.add(new CylinderGeometry(5.5,5.5,1,10),u,y+14.5,s*41,silver);
        box(u,y+4,s*121,11,8,9,brass);
        box(u,y+8.5,s*121,7,1,5,black);
      }
    }
    box(145,171.79,s*17,52,62,14,black);
    box(145,203.79,s*17,52,2,14,pcb);
    for(const j of [-1,0,1])box(145+j*15,210.79,s*17,12,12,9,brass);
  }
  for(const s of [-1,1]){
    // Cable exit on the aft side of the pocket.
    box(2,210,s*154,104,2,52,carbon);
    box(-56.5,210,s*139,13,2,22,carbon);
    for(const x of [-24,44]){
      const side=new Shape();
      const seat=z=>265.8493737066231+(-32.925-(z-180)*.5)/Math.cos(Math.PI/6);
      side.moveTo(-s*130,211);side.lineTo(-s*130,seat(130));
      side.lineTo(-s*194,seat(194));side.lineTo(-s*179,211);side.closePath();
      add(new ExtrudeGeometry(side,{depth:3,bevelEnabled:false}).rotateY(Math.PI/2),x-1.5,0,0,carbon);
    }
    box(2,206,s*165,104,6,6,carbon);
  }
  // Four end guards. The front pair ends inside the slider (143.9 mm).
  // The rear step clears the drive housing at |Z|=113 and Y=176.67.
  for(const front of [true,false])for(const s of [-1,1]){
    const x=front?203:-214;
    const outline=front?[[74,141],[136,141],[142,147],[142,224],[136,230.79],[74,230.79]]:
      [[74,88],[104,88],[110,94],[110,180],[152,180],[160,188],[160,205],[74,205]];
    const face=new Shape();
    for(const [i,[z,y]] of outline.entries())i?face.lineTo(-s*z,y):face.moveTo(-s*z,y);
    face.closePath();
    for(const y of front?[187,198,209]:[120,131,142]){
      const end=front?129:102,hole=new Path();
      hole.moveTo(-s*83,y);hole.lineTo(-s*end,y+4);
      hole.lineTo(-s*end,y+9);hole.lineTo(-s*83,y+5);hole.closePath();
      face.holes.push(hole);
    }
    add(new ExtrudeGeometry(face,{depth:3,bevelEnabled:false}).rotateY(Math.PI/2),x,0,0,carbon);
    for(const y of front?[150,222]:[98,195]){
      const z=s*(front?82:81);
      box(front?198:-203,y,z,front?10:16,10,12,black);
      alloy.add(new CylinderGeometry(3,3,1.6,6).rotateZ(Math.PI/2),front?206.8:-214.8,y,z,silver);
    }
    if(!front)box(-212.5,194,s*161,20,16,2,carbon);
  }
  for(const batch of batches)batch.save();
  return pack(doc,data);
}
for(const [variant,digest] of [['spec2027','aa754108e056'],['three','e46df0c9ef5b']]){
  const file='frontend/public/assets/rm27/robot-2771-'+variant+'.glb';
  const original=execFileSync('git',['show','9c463e98a3b64f4a63548dfff9239758c1851c9a:'+file],{maxBuffer:16<<20});
  assert.equal(hash(original),digest);
  const output=yawDrive(rebuild(original),true);
  assert.ok([digest,hash(output),'0a04f452bec3','ee1d4881282c','3fa4bb446927','d762be555271','bae416057860','9482b0bae6e9'].includes(hash(readFileSync(file))),'Unexpected model revision');
  writeFileSync(file,output);
  console.log(file,hash(output));
}
