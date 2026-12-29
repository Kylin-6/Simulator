import * as T from 'three';
import {MeshBVH} from 'three-mesh-bvh';
// Equal-area golden spiral over the sphere. For each normal only the
// outward hemisphere contributes, weighted by projected solid angle.
const directions=Array.from({length:80},(_,i)=>{
  const y=1-2*(i+.5)/80,r=Math.sqrt(1-y*y),phi=i*Math.PI*(3-Math.sqrt(5));
  return new T.Vector3(r*Math.cos(phi),y,r*Math.sin(phi));
});

function trace(parts:T.BufferGeometry[],scale:number){
  const geo=new T.BufferGeometry();
  const vertices=new Float32Array(parts.reduce((sum,g)=>sum+3*g.attributes.position.count,0));
  const indices=new Uint32Array(parts.reduce((sum,g)=>sum+(g.index?.count??g.attributes.position.count),0));
  let offset=0,at=0;
  for(const g of parts){
    vertices.set(g.attributes.position.array,offset*3);
    const ix=g.index?.array;
    for(let i=0;i<(ix?.length??g.attributes.position.count);i++)indices[at++]=offset+(ix?ix[i]:i);
    offset+=g.attributes.position.count;
  }
  // MeshBVH can reorder the private index. The live LOD topology stays intact.
  geo.setAttribute('position',new T.BufferAttribute(vertices,3));
  geo.setIndex(new T.BufferAttribute(indices,1));
  const bvh=new MeshBVH(geo),ray=new T.Ray(),n=new T.Vector3(),moment=new T.Vector3();
  const reach=.095/scale;
  return (g:T.BufferGeometry)=>{
    const {position,normal}=g.attributes,bytes=new Int8Array(position.count*4);
    for(let i=0;i<position.count;i++){
      n.fromBufferAttribute(normal,i).normalize();
      if(!n.lengthSq())continue;
      ray.origin.fromBufferAttribute(position,i).addScaledVector(n,.00045/scale);
      let blocked=0,total=0;
      moment.set(0,0,0);
      for(const dir of directions){
        const w=n.dot(dir);
        if(w<=0)continue;
        total+=w;
        ray.direction.copy(dir);
        const hit=bvh.raycastFirst(ray,T.DoubleSide,.0003/scale,reach);
        if(!hit)continue;
        const d=hit.distance/reach;
        const weight=w*(1-d)*(1-d)*(1+2*d);
        blocked+=weight;
        moment.addScaledVector(dir,weight);
      }
      // Tangential first moment points towards the occluder. Keep it
      // separate from the scalar integral so opposite walls cancel only
      // the directional bias, never the ambient contact shadow.
      moment.addScaledVector(n,-moment.dot(n)).multiplyScalar(64/total);
      bytes[i*4]=Math.round(moment.x);
      bytes[i*4+1]=Math.round(moment.y);
      bytes[i*4+2]=Math.round(moment.z);
      bytes[i*4+3]=Math.round(64*blocked/total);
    }
    return bytes;
  };
}

self.onmessage=({data:{parts,scale}})=>{
  const links=parts.map(({position,normal,index})=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(position,3));
    g.setAttribute('normal',new T.BufferAttribute(normal,3));
    if(index)g.setIndex(new T.BufferAttribute(index,1));
    return g;
  });
  const sample=trace(links,scale);
  postMessage(links.map((g,i)=>parts[i].needed?sample(g):null));
};
