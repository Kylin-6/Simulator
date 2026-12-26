import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import profile from './li01.json' with {type:'json'};

// LI01 2020 STEP, without its detachable brackets and cable. Origin is the
// centre of the main front face bounds. +X points out, +Y up, Z across.
// Each 2D outline is in mm. Only the exposed 2 mm of the lenses is drawn.
function extrusion(points:number[][],start:number,end:number){
  const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(shape,{depth:end-start,bevelEnabled:false})
    .translate(0,0,start).scale(.001,.001,.001);
}
function lens(points:number[][]){
  return extrusion(points,-profile.faceDepth,0).rotateY(Math.PI/2);
}
const {railHalfLength,endStart,endLimit,railSection,endSection}=profile;
const housing=mergeGeometries([
  extrusion(railSection,-railHalfLength,railHalfLength),
  extrusion(endSection,-endLimit,-endStart),extrusion(endSection,endStart,endLimit)
]);
const main=lens(profile.main);
const aux=mergeGeometries([lens(profile.aux),lens(profile.aux.map(([x,y])=>[-x,y]))]);
const shell=new T.MeshStandardMaterial({name:'LightBarHousing',color:0x20232d,metalness:.11,roughness:.65});

export const dualFace=[.0215,.006,0] as const;

export function li01Parts(light:T.MeshStandardMaterial){
  function part(name:string,geometry:T.BufferGeometry,material:T.MeshStandardMaterial){
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    if(material!==shell)mesh.userData.li01Lens=true;
    // Object3D.clone deep-copies userData for each car. The halo and the
    // main material must read the same value regardless of binding order.
    if(geometry===main)mesh.userData.li01Level={value:1};
    return mesh;
  }
  return [part('LightBarHousing',housing,shell),part('LightBarMain',main,light.clone()),
    part('LightBarAux',aux,light.clone())];
}
