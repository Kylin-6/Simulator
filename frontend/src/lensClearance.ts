import {Box3,BufferAttribute,DynamicDrawUsage,MathUtils,Mesh,Ray,Triangle,Vector3,type Material,type Object3D} from 'three';

// Static STEP surfaces, including the undersides of the tunnels. A height
// map would put the lens on the deck above a robot driving under it.
const solids=new Set(['MeasuredField','MeasuredSide','MeasuredKerb','Step27_Powder','EdgeFrame','FieldAlloy']);
const pivotHeight=.125; // halfway up the 250 mm passage, measured from the wheel contact plane
const minNear=.0002,margin=.00005;
type Part={indices:number[];projection:BufferAttribute;hit:number;offset:Vector3};
type Face={floor:boolean;triangle:Triangle;bounds:Box3;part:Part;stamp:number};

// Keep the scene, lights, shadow map, depth-tested silhouettes and optical
// transform intact. Only the colour pass projects the contacted solid from
// its incident side. Its own triangles, UVs and shading define the occlusion.
function bindProjection(material:Material){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey,cache=key.call(material);
  material.customProgramCacheKey=()=>cache+'-lens-projection';
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.vertexShader='attribute vec3 lensProjection;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      // Keep the lighting view vector on the visible side as well.
      mvPosition.xyz += mat3(viewMatrix) * lensProjection;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  material.needsUpdate=true;
  return ()=>{material.onBeforeCompile=compile;material.customProgramCacheKey=key;material.needsUpdate=true;};
}

// Index by metre in X/Z once when the court is loaded. Work in the same
// world coordinates as the posed rig, after the renderer batches the floor.
export function bindLensClearance(root:Object3D,width:number,depth:number){
  const cols=Math.ceil(width),rows=Math.ceil(depth);
  const cells=Array.from({length:cols*rows},()=>[] as Face[]);
  const col=(x:number)=>MathUtils.clamp(Math.floor(x+width/2),0,cols-1);
  const row=(z:number)=>MathUtils.clamp(Math.floor(z+depth/2),0,rows-1);
  const undo:Array<()=>void>=[],materials=new Set<Material>();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(mesh=>{
    if(!(mesh instanceof Mesh)||!solids.has(mesh.material.name))return;
    if(!materials.has(mesh.material)){
      materials.add(mesh.material);
      undo.push(bindProjection(mesh.material));
    }
    const source=mesh.geometry,geometry=mesh.geometry=source.clone();
    undo.push(()=>{mesh.geometry=source;geometry.dispose();});
    const {index,attributes:{position}}=geometry;
    const projection=new BufferAttribute(new Float32Array(position.count*3),3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('lensProjection',projection);
    // A single batch can contain walls on both sides of the arena. Join
    // only connected triangles, including duplicate vertices at CAD seams.
    const parent=new Uint32Array(position.count),weld=new Map<string,number>();
    for(let i=0;i<position.count;i++){
      const key=position.getX(i)+','+position.getY(i)+','+position.getZ(i);
      parent[i]=weld.get(key)??i;
      weld.set(key,parent[i]);
    }
    function find(i:number){
      while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
      return i;
    }
    const count=index?index.count:position.count;
    const id=(i:number)=>index?index.getX(i):i;
    for(let i=0;i<count;i+=3){
      const first=find(id(i));
      parent[find(id(i+1))]=first;
      parent[find(id(i+2))]=first;
    }
    const parts=new Map<number,Part>();
    for(let i=0;i<position.count;i++){
      const key=find(i);
      let part=parts.get(key);
      if(!part)parts.set(key,part={indices:[],projection,offset:new Vector3(),hit:Infinity});
      part.indices.push(i);
    }
    const vertices:Vector3[]=[];
    function vertex(i:number){
      const j=id(i);
      return vertices[j]??=new Vector3().fromBufferAttribute(position,j).applyMatrix4(mesh.matrixWorld);
    }
    for(let i=0;i<count;i+=3){
      const triangle=new Triangle(vertex(i),vertex(i+1),vertex(i+2));
      if(!triangle.getArea())continue;
      const bounds=new Box3().setFromPoints([triangle.a,triangle.b,triangle.c]);
      // Only the upward side of a walkable field surface can be exited
      // from a low suspension pivot. Roof undersides and walls still block.
      const floor=mesh.material.name==='MeasuredField'&&triangle.getNormal(new Vector3()).y>Math.SQRT1_2;
      const face={floor,triangle,bounds,part:parts.get(find(id(i)))!,stamp:0};
      for(let z=row(bounds.min.z);z<=row(bounds.max.z);z++)
        for(let x=col(bounds.min.x);x<=col(bounds.max.x);x++)cells[z*cols+x].push(face);
    }
  });

  const ray=new Ray(),point=new Vector3(),swept=new Box3();
  let stamp=0;
  const contacts=new Set<Part>();
  function write({indices,projection,offset}:Part){
    for(const i of indices)projection.setXYZ(i,offset.x,offset.y,offset.z);
    projection.needsUpdate=true;
  }
  function reset(){
    for(const part of contacts){
      part.offset.setScalar(0);
      part.hit=Infinity;
      write(part);
    }
    contacts.clear();
  }
  function sample(base:Vector3,eye:Vector3,fov:number,aspect:number,maxNear:number){
    reset();
    // The sphere encloses all four near-plane corners for any aim or roll.
    const corner=Math.hypot(1,Math.tan(MathUtils.degToRad(fov/2))*Math.hypot(1,aspect));
    const gap=minNear*corner+margin;
    ray.origin.copy(base);ray.origin.y+=pivotHeight;
    ray.direction.subVectors(eye,ray.origin).normalize();
    const length2=eye.distanceToSquared(ray.origin);
    swept.makeEmpty().expandByPoint(ray.origin).expandByPoint(eye).expandByScalar(maxNear*corner+margin);
    stamp++;
    let distance2=Infinity;
    for(let z=row(swept.min.z);z<=row(swept.max.z);z++){
      for(let x=col(swept.min.x);x<=col(swept.max.x);x++){
        for(const face of cells[z*cols+x]){
          if(face.stamp===stamp)continue;
          face.stamp=stamp;
          if(!swept.intersectsBox(face.bounds))continue;
          const {triangle,part}=face,{a,b,c}=triangle;
          triangle.closestPointToPoint(eye,point);
          const d2=point.distanceToSquared(eye);
          distance2=Math.min(distance2,d2);
          // A pivot below the deck must not project the deck over a clear eye.
          // Keep the closest-point guard for lenses touching the surface.
          const hit=ray.intersectTriangle(a,b,c,face.floor,point);
          const t=hit?point.distanceToSquared(ray.origin):Infinity;
          if(t>length2&&d2>gap*gap)continue;
          const entry=Math.min(length2,t);
          if(entry>=part.hit)continue;
          // Project the entry face to a sub-millimetre clearance.
          // Move its connected faces together so its back and edge faces
          // cannot seal off the unobstructed pixels from inside the wall.
          const n=triangle.getNormal(part.offset);
          if(n.dot(ray.direction)<0)n.negate();
          n.multiplyScalar(Math.max(0,gap+n.dot(eye)-n.dot(a)));
          part.hit=entry;
          contacts.add(part);
        }
      }
    }
    for(const part of contacts)write(part);
    return contacts.size?minNear:Math.min((Math.sqrt(distance2)-margin)/corner,maxNear);
  }
  return Object.assign(sample,{reset,dispose(){reset();for(const restore of undo)restore();}});
}
