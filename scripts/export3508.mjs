// bun scripts/export3508.mjs after changing the balance head in ground_parts.mjs.
// Keep both sides' baked ambient occlusion and packed surface codes.
import {readFileSync,writeFileSync} from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {splitHeadRollers} from '../frontend/src/balancePitch.ts';
import {lodKey} from '../frontend/src/robotLod.ts';
import assert from 'node:assert/strict';
const bytes=readFileSync('frontend/public/assets/rm27/balance.glb');
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
splitHeadRollers(scene);
const get=name=>scene.getObjectByName(name);
const encode=array=>Buffer.from(array.buffer,array.byteOffset,array.byteLength).toString('base64');
function extract(mesh,key,start=0){
  const g=mesh.geometry,m=mesh.material;
  assert.equal(lodKey(g),key);
  const indices=Array.from(g.index.array.slice(start));
  const vertices=[...new Set(indices)],map=new Map(vertices.map((v,i)=>[v,i]));
  function attribute(name){
    const a=g.attributes[name];
    const out=new a.array.constructor(vertices.length*a.itemSize);
    vertices.forEach((v,i)=>out.set(a.array.subarray(v*a.itemSize,(v+1)*a.itemSize),i*a.itemSize));
    return encode(out);
  }
  return {material:{name:m.name,roughness:m.roughness,metalness:m.metalness,vertexColors:m.vertexColors},
    position:attribute('position'),normal:attribute('normal'),color:attribute('color'),
    index:encode(Uint16Array.from(indices,v=>map.get(v)))};
}
const left=get('LeftRoller'),right=get('RightRoller');
const parts={x:left.position.x,offset:right.position.z,
  left:extract(left,1817232200),right:extract(right,2447528224),
  motors:extract(get('GunPitch_CAD_2'),202759063,6270)};
writeFileSync('frontend/src/launcher3508.json',JSON.stringify(parts,null,2)+'\n');
