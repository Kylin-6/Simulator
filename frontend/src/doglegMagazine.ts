import pile from './doglegPile.json';
import {BufferGeometry,Float32BufferAttribute,DataTexture,Mesh,MeshStandardMaterial,
  LinearMipmapLinearFilter,LinearFilter,type Object3D} from 'three';

// View-facing discs keep the true centre and parallax of every visible
// round. Tangent-space normals describe the entire curved front hemisphere.
class RoundMaterial extends MeshStandardMaterial{
  override customProgramCacheKey(){return 'magazine-round-17';}
  override onBeforeCompile(shader:Parameters<MeshStandardMaterial['onBeforeCompile']>[0]){
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vec2 corner=(uv-.5)*.0168;
      vec4 mvPosition=modelViewMatrix*vec4(transformed-vec3(corner,0.),1.);
      mvPosition.xy+=corner*length(modelViewMatrix[0].xyz);
      gl_Position=projectionMatrix*mvPosition;
    `).replace('#include <normal_vertex>','vNormal=vec3(0.,0.,1.);');
  }
}
function roundMaterial(){
  const size=64,rgba=new Uint8Array(size*size*4),normals=new Uint8Array(rgba.length);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(2*x+1)/size-1,v=(2*y+1)/size-1,r=Math.hypot(u,v);
    const h=Math.sqrt(Math.max(0,1-r*r)),i=(y*size+x)*4;
    const ao=255*(.24+.76*h*h);
    rgba.set([ao,ao,ao,Math.min(255,Math.max(0,128+(1-r)*size*127))],i);
    normals.set([128+127*u,128+127*v,128+127*h,255],i);
  }
  const map=new DataTexture(rgba,size,size),normalMap=new DataTexture(normals,size,size);
  for(const tex of [map,normalMap]){
    tex.generateMipmaps=true;
    tex.minFilter=LinearMipmapLinearFilter;
    tex.magFilter=LinearFilter;
    tex.needsUpdate=true;
  }
  return new RoundMaterial({name:'FluorescentTPU',map,normalMap,color:0xbaff52,roughness:.47,
    emissive:0x8ce92c,emissiveIntensity:.023,alphaTest:.46,vertexColors:true});
}
let shared:RoundMaterial|undefined;
function rounds(centres:number[][]){
  const p:number[]=[],uv:number[]=[],ix:number[]=[],colors:number[]=[],n:number[]=[];
  for(const [x,y,z,light] of centres){
    const start=p.length/3;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      p.push(x+(u-.5)*.0168,y+(v-.5)*.0168,z);
      uv.push(u,v);colors.push(light,light,light);n.push(0,0,1);
    }
    ix.push(start,start+1,start+2,start,start+2,start+3);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(p,3));
  g.setAttribute('normal',new Float32BufferAttribute(n,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setIndex(ix);
  // A partial quad cannot be simplified without losing the round.
  g.addGroup(0,ix.length,0);
  g.computeBoundingSphere();
  g.boundingSphere!.radius+=.0084;
  return g;
}
let magazine:BufferGeometry|undefined;
function doglegLoad(){
  // Settled once offline. Keep the outer two rows and omit buried
  // samples. The two heads and all replay frames use the same pile.
  const centres:number[][]=[];
  for(const [a,b,c] of pile){
    const x=a/100,y=b/100,z=c/100;
    const ceiling=Math.min(271,270.8-Math.max(0,Math.abs(z)-50)*3/7);
    const depth=Math.min(99.4-Math.abs(x),113.4-Math.abs(z),ceiling-y,y-162);
    if(depth>34)continue;
    const light=.28+.48*Math.exp(-Math.max(0,depth)/14)+.05*Math.sin(a+b);
    centres.push([x*.001,y*.001,z*.001,light]);
  }
  return rounds(centres);
}
export function fillDoglegMagazine(scene:Object3D){
  const chassis=scene.getObjectByName('Chassis');
  if(chassis?.userData.rm27!=='dogleg'||chassis.getObjectByName('DoglegMagazine'))return;
  const load=new Mesh(magazine??=doglegLoad(),shared??=roundMaterial());
  load.name='DoglegMagazine';
  chassis.add(load);
}

// The RM26 exporter merges one indexed sphere at a time. Preserve its
// actual centre in each moving tray or feed link instead of fitting a box.
const cache=new WeakMap<BufferGeometry,BufferGeometry>();
export function fillFrontMagazine(scene:Object3D){
  scene.traverse(mesh=>{
    if(!(mesh instanceof Mesh)||mesh.material.name!=='FluorescentTPU'||mesh.material instanceof RoundMaterial)return;
    const src=mesh.geometry as BufferGeometry;
    let g=cache.get(src);
    if(!g){
      const stride=mesh.parent?.name==='StoredRounds'?42:128;
      const p=src.attributes.position,centres:number[][]=[];
      if(p.count%stride!==0)throw Error('Changed 17 mm mesh '+mesh.name);
      for(let start=0;start<p.count;start+=stride){
        const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
        for(let i=start;i<start+stride;i++)for(let j=0;j<3;j++){
          const q=p.getComponent(i,j);
          lo[j]=Math.min(q,lo[j]);hi[j]=Math.max(q,hi[j]);
        }
        if(hi.some((q,j)=>Math.abs(q-lo[j]-.0168)>.0006))throw Error('Changed 17 mm bounds '+mesh.name);
        const [x,y,z]=lo.map((q,j)=>(q+hi[j])/2);
        centres.push([x,y,z,stride===42&&y<.09&&Math.abs(z)<.13 ? .52 : .78]);
      }
      g=rounds(centres);
      cache.set(src,g);
    }
    mesh.geometry=g;
    mesh.material=shared??=roundMaterial();
  });
}
