import * as THREE from 'three';

// The field has both walkable slopes and vertical returns. Project
// only its fixed solids, once per layout. Units, robots, gantry and moving
// equipment keep using the directional shadow map.
const solids=new Set(['MeasuredField','MeasuredKerb','MeasuredSide','Step27_Powder']);
const samplesPerMetre=64;
const heightRange=2;

export function fieldRelief(root:THREE.Object3D,width:number,depth:number){
  const w=Math.ceil(width*samplesPerMetre),h=Math.ceil(depth*samplesPerMetre);
  const heights=new Uint8Array(w*h);
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(mesh=>{
    if(!(mesh instanceof THREE.Mesh)||!solids.has(mesh.material.name))return;
    const {index,attributes:{position}}=mesh.geometry;
    function project(p:THREE.Vector3,i:number){
      p.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);
      // Pixel centres are at integer coordinates here.
      p.x=(p.x/width+.5)*w-.5;
      p.z=(p.z/depth+.5)*h-.5;
    }
    const count=index?index.count:position.count;
    for(let i=0;i<count;i+=3){
      project(a,i);project(b,i+1);project(c,i+2);
      const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),right=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)));
      const top=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z))),bottom=Math.min(h-1,Math.floor(Math.max(a.z,b.z,c.z)));
      b.sub(a);c.sub(a);
      const det=b.x*c.z-b.z*c.x;
      if(Math.abs(det)<1e-6)continue;
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const u=((x-a.x)*c.z-(y-a.z)*c.x)/det;
        const v=((y-a.z)*b.x-(x-a.x)*b.z)/det;
        if(u< -1e-6||v< -1e-6||u+v>1.000001)continue;
        const k=y*w+x,level=(a.y+u*b.y+v*c.y)*255/heightRange;
        heights[k]=Math.min(255,Math.max(heights[k],Math.round(level)));
      }
    }
  });
  const map=new THREE.DataTexture(heights,w,h,THREE.RedFormat);
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return {map,scale:new THREE.Vector3(1/width,heightRange,1/depth)};
}

export type FieldRelief=ReturnType<typeof fieldRelief>;

// A mip level averages the surfaces around the fragment. A flat (even
// inclined) floor receives no occlusion. A step cuts off progressively more
// of the overhead light towards the joint, on either side of the key light.
export const fieldOcclusion=/* glsl */`
uniform sampler2D uRelief;
uniform vec3 uReliefScale;
// Reconstruct a cubic B-spline from four bilinear samples at one mip.
// A single bilinear footprint leaves scallops along diagonal wall bases.
float smoothHeight(vec2 uv,int level){
  vec2 size=vec2(textureSize(uRelief,level));
  vec2 p=uv*size-.5,f=fract(p),g=1.-f;
  vec2 w0=g*g*g/6.,w3=f*f*f/6.;
  vec2 left=w0+(2./3.-f*f*(1.-.5*f));
  vec2 centre=floor(p)+.5;
  vec2 lo=(centre-w0/left)/size,hi=(centre+1.+w3/(1.-left))/size;
  float lod=float(level);
  vec2 row=vec2(
    mix(textureLod(uRelief,vec2(hi.x,lo.y),lod).r,textureLod(uRelief,lo,lod).r,left.x),
    mix(textureLod(uRelief,hi,lod).r,textureLod(uRelief,vec2(lo.x,hi.y),lod).r,left.x));
  return mix(row.y,row.x,left.y)*uReliefScale.y;
}
float floorShade(vec3 p,vec3 n,float sand){
  vec2 uv=p.xz*uReliefScale.xz+.5;
  float wall=1.0-smoothstep(.25,.78,abs(n.y));
  vec2 outward=n.xz*wall*uReliefScale.xz;
  // The perimeter is outside the brightest overlap of the overhead banks.
  vec2 edge=smoothstep(vec2(.29,.31),vec2(.51,.52),abs(uv-.5));
  float overhead=(1.0-.19*edge.x)*(1.0-.24*edge.y);
  if(sand>.5){
    #ifdef USE_AOMAP
    return overhead*(1.-.08*wall);
    #else
    // Height-only fallback for a changed layout or unavailable atlas.
    // The height map stores the top of each step. On its vertical returns
    // sample beyond the wall, including the bilinear footprint at each mip.
    vec2 rise=vec2(textureLod(uRelief,uv+outward*.10,2.).r,
                   textureLod(uRelief,uv+outward*.20,3.).r)*uReliefScale.y-p.y;
    float recess=dot(smoothstep(vec2(.016,.028),vec2(.115,.22),rise),vec2(.24,.13));
    float joint=wall*(1.-smoothstep(0.,.115,abs(rise.x)));
    return overhead*(1.-recess)*(1.-.34*joint)*(1.-.08*wall);
    #endif
  }
  // Keep the near footprint clear of the wall's own top face.
  float nearHeight=smoothHeight(uv+outward*.068,1);
  float midHeight=smoothHeight(uv+outward*.18,3);
  float wideHeight=smoothHeight(uv+outward*.42,5);
  vec3 rise=vec3(nearHeight,midHeight,wideHeight)-p.y;
  float blocked=dot(smoothstep(vec3(.009,.012,.022),vec3(.052,.094,.154),rise),vec3(.34,.29,.23));
  float foot=wall*(1.0-smoothstep(.0,.19,abs(nearHeight-p.y)));
  return overhead*(1.0-blocked)*(1.0-.64*foot)*(1.0-.14*wall);
}

// Two taps along the short light path reject spill behind a step. Don't
// treat an overhead cover at the lamp as a wall on the way to the floor.
float lightPath(vec3 source,vec3 p){
  vec3 a=mix(source,p,.35),b=mix(source,p,.72);
  vec2 rise=vec2(
    textureLod(uRelief,a.xz*uReliefScale.xz+.5,0.0).r,
    textureLod(uRelief,b.xz*uReliefScale.xz+.5,0.0).r
  )*uReliefScale.y-vec2(a.y,b.y);
  if(min(rise.x,rise.y)>.015&&textureLod(uRelief,source.xz*uReliefScale.xz+.5,0.0).r*uReliefScale.y>source.y+.055)return 1.0;
  return 1.0-smoothstep(.015,.055,max(rise.x,rise.y));
}
`;
