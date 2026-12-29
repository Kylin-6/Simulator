// bun scripts/export3508.mjs. The 17 mm pitch head and 42 mm carrier
// share the motor end. The 17 mm tread keeps its own measured section.
// Dimensions of the concentric surfaces in 3508转子+摩擦轮, in metres.
import * as T from 'three';
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {station} from './m3508_station.mjs';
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

function paint(source,color,roughness,metalness){
  const g=source.index?source.toNonIndexed():source.clone();
  g.deleteAttribute('uv');
  const pixels=new Uint16Array(g.attributes.position.count*4);
  const rgb=new T.Color(color).toArray().map(x=>Math.round(x*65535));
  for(let i=0;i<pixels.length;i+=4){
    pixels.set(rgb,i);
    pixels[i+3]=Math.round(255*roughness)*256+Math.round(255*metalness);
  }
  g.setAttribute('color',new T.BufferAttribute(pixels,4,true));
  return g;
}
function pack(material,parts){
  const g=mergeVertices(mergeGeometries(parts),1e-6);
  const {position,normal,color}=g.attributes;
  assert.ok(position.count<65536);
  assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
  return {material:{name:material.name,roughness:material.roughness,metalness:material.metalness,vertexColors:material.vertexColors},
    position:encode(position.array),normal:encode(normal.array),color:encode(color.array),
    index:encode(Uint16Array.from(g.index.array))};
}
const left=get('LeftRoller'),right=get('RightRoller'),fixed=get('GunPitch_CAD_2');
assert.equal(lodKey(left.geometry),1817232200);
assert.equal(lodKey(right.geometry),2447528224);
assert.equal(lodKey(fixed.geometry),202759063);
const x=left.position.x,offset=right.position.z;
const axis=g=>g.clone().rotateX(-Math.PI/2);
const rim=new T.Shape();
rim.absarc(0,0,.030,0,2*Math.PI,false);
const bore=new T.Path();
bore.absarc(0,0,.023,0,2*Math.PI,true);
rim.holes.push(bore);
const tyre=axis(new T.ExtrudeGeometry(rim,{depth:.021,curveSegments:24,bevelEnabled:false}).translate(0,0,-.0105));
const rotating=pack(left.material,[
  paint(tyre,0xe6e0bf,.66,.025),
  paint(axis(station.bell),0x414249,.36,.52),
  paint(axis(station.shaft),0x86888c,.34,.69),
]);
const motors=pack(fixed.material,[-offset,offset].flatMap(z=>[
  paint(axis(station.stator).translate(x,0,z),0x24252a,.4,.31),
  paint(axis(station.terminal).translate(x,0,z),0x17171a,.59,.10),
]));
const parts={x,offset,left:rotating,right:rotating,motors};
writeFileSync('frontend/src/launcher3508.json',JSON.stringify(parts,null,2)+'\n');
