import {Color,CylinderGeometry,ExtrudeGeometry,LatheGeometry,Path,Shape,Vector2} from 'three';
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import assert from 'node:assert/strict';

// The upper gas spring eye is on the 34 mm / 54 degree thigh lug.
// Use the same rigid batches as the arm and cylinder, including in replays.
export function seatSpringEyes({doc,node,data}){
  for(const [side,sign] of [[0,1],[1,-1]]){
    const arm=node('Thigh_'+side),tube=node('Cylinder_'+side);
    const gap=(tube.translation[2]-arm.translation[2])*1000*sign-6-5;
    assert.ok(Math.abs(gap-17.45)<1e-5);
    for(const link of [arm,tube]){
      const prim=doc.meshes[link.mesh].primitives.find(p=>doc.materials[p.material].name==='MachinedAlloy');
      const ids=[prim.attributes.POSITION,prim.attributes.NORMAL,prim.attributes.COLOR_0,prim.indices].map(i=>doc.accessors[i]);
      const types=[Float32Array,Float32Array,Uint16Array,Uint16Array];
      const [p,n,c,ix]=ids.map((a,i)=>{
        assert.equal(a.componentType,i<2?5126:5123);
        return Array.from(new types[i](Uint8Array.from(data[a.bufferView]).buffer));
      });
      function add(g,paint){
        g.deleteAttribute('uv');
        g=mergeVertices(g);
        const base=p.length/3;
        const rgb=new Color(paint).toArray().map(v=>Math.round(v*65535));
        for(const q of g.attributes.position.array)p.push(q*.001);
        n.push(...g.attributes.normal.array);
        for(let i=0;i<g.attributes.position.count;i++)c.push(...rgb,87*256+176);
        for(const i of g.index.array)ix.push(base+i);
      }
      if(link===arm){
        const angle=54*Math.PI/180,x=34*Math.cos(angle),y=34*Math.sin(angle);
        const part=(g,z,color)=>add(g.rotateX(sign*Math.PI/2).translate(x,y,sign*z),color);
        const end=6+gap;
        // Shoulder goes through the lug, spacer and bored eye to the existing
        // head. The inboard retaining face seats on the opposite lug face.
        part(new CylinderGeometry(3,3,end+15,18),(end+3)/2,0xb5bac3);
        part(new CylinderGeometry(5,5,3.5,6),-7.75,0x616572);
        part(new CylinderGeometry(2.5,2.5,1.2,12),-10.1,0x949ba6);
        const profile=[[3.1,6],[4.95,6],[5.35,6.4],[5.35,7.5],[4.85,8],
          [4.85,end-2],[5.35,end-1.5],[5.35,end-.4],[4.95,end],[3.1,end],[3.1,6]];
        part(new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),18),0,0xb6bdc7);
      }else{
        // Replace only the solid 15 x 11 x 10 tab. Keep the original gas
        // cylinder, cap, washer and hex socket. The tab rotates on the pin.
        const before=ix.splice(0);
        for(let j=0;j<before.length;j+=3){
          const tri=before.slice(j,j+3);
          if(tri.every(i=>(Math.abs(p[3*i]+.0005)<1e-7||Math.abs(p[3*i]-.0145)<1e-7)&&
            Math.abs(Math.abs(p[3*i+1])-.0055)<1e-7&&Math.abs(Math.abs(p[3*i+2])-.005)<1e-7))continue;
          ix.push(...tri);
        }
        assert.equal(before.length-ix.length,36);
        const eye=new Shape();
        eye.moveTo(14.5,5.5);eye.lineTo(0,5.5);
        eye.absarc(0,0,5.5,Math.PI/2,Math.PI*1.5,false);
        eye.lineTo(14.5,-5.5);eye.closePath();
        const bore=new Path();
        bore.absarc(0,0,3.2,0,2*Math.PI,true);eye.holes.push(bore);
        add(new ExtrudeGeometry(eye,{depth:10,bevelEnabled:false,curveSegments:10}).translate(0,0,-5),0x888f9b);
      }
      assert.ok(p.length/3<65536);
      [p,n,c,ix].forEach((arr,i)=>{
        const a=ids[i];
        a.count=i===3?ix.length:p.length/3;
        const buf=new types[i](arr);
        if(i===0)for(let axis=0;axis<3;axis++){
          const coords=buf.filter((_,j)=>j%3===axis);
          a.min[axis]=Math.min(...coords);a.max[axis]=Math.max(...coords);
        }
        data[a.bufferView]=Buffer.from(buf.buffer);
      });
    }
  }
}
