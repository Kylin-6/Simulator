// RMUC 2027 §3.7, fig. 3-27. Millimetres, +X forward, origin at exit.
// Outer corners and the sloped nose are traced from the scaled orthographic views.
import * as T from 'three'

export function sm11(parent:T.Object3D,exit:number,metal:T.Material,dark:T.Material,lamp:T.Material){
  const add=(g:T.BufferGeometry,m:T.Material,x=0,y=0,z=0)=>{
    g.translate(x,y,z).scale(.001,.001,.001).translate(exit,0,0)
    parent.add(new T.Mesh(g,m))
  }
  // Match the polygon to the round bore by radial projection at each station.
  const corners=[[37,24],[24,37],[-24,37],[-37,24],[-37,-13],[-18,-32],[18,-32],[37,-13]]
  const outer:number[][]=[],inner:number[][]=[]
  for(const [i,[z,y]] of corners.entries()){
    const [u,v]=corners[(i+1)%corners.length]
    for(let j=0;j<6;j++){
      const a=z+(u-z)*j/6,b=y+(v-y)*j/6,k=24.25/Math.hypot(a,b)
      outer.push([a,b]);inner.push([a*k,b*k])
    }
  }
  const points:number[]=[],indices:number[]=[],n=outer.length
  for(const [i,ring] of [outer,outer,inner,inner].entries()){
    for(const [z,y] of ring){
      const nose=i===1&&y>24?(24-y)*8/13:Math.min(0,(y-24)*.30)
      points.push(i===0||i===3?-120:nose,y,z)
    }
    for(let j=0;j<n;j++){
      const a=i*n+j,b=i*n+(j+1)%n,c=(a+n)%(4*n),d=(b+n)%(4*n)
      indices.push(a,c,b,b,c,d)
    }
  }
  const body=new T.BufferGeometry()
  body.setAttribute('position',new T.Float32BufferAttribute(points,3))
  body.setIndex(indices)
  const flat=body.toNonIndexed()
  flat.computeVertexNormals()
  add(flat,metal)
  // Front sight and cover hardware. The optical gates are internal.
  const sight=new T.Shape([[-7,0],[7,0],[6,5],[-6,5]].map(([a,b])=>new T.Vector2(a,b)))
  add(new T.ExtrudeGeometry(sight,{depth:27,bevelEnabled:false}).rotateY(Math.PI/2),metal,-35,37)
  const panel=(path:number[][],depth:number)=>new T.ExtrudeGeometry(
    new T.Shape(path.map(([a,b])=>new T.Vector2(a,b))),{depth,bevelEnabled:false})
  for(const s of [-1,1]){
    add(panel([[-118,-11],[-13,-11],[-4,21],[-118,21]],.5),dark,0,0,s*37-.25)
    add(panel([[-116,-4],[-112,-7],[-24,-7],[-10,20],[-111,20],[-116,15]],1),lamp,0,0,s*37.5-.5)
    for(const [x,y] of [[-114,-8],[-115,18],[-16,-7],[-8,17]]){
      add(new T.RingGeometry(1,2.15,12).rotateY(s*Math.PI/2),metal,x,y,s*37.4)
    }
    for(const x of [-110,-16])add(new T.RingGeometry(1,2,12).rotateX(-Math.PI/2),dark,x,37.05,s*16)
    for(const x of [-111.7,-81.7])add(new T.CircleGeometry(1.25,12).rotateX(Math.PI/2),dark,x,-32.01,s*8)
  }
}
