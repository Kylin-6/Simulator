import * as THREE from 'three';
import {sm11} from './sm11';
import {stockMast} from './stockGripper';

const cache=new WeakMap<THREE.Object3D,THREE.Object3D>();
// The six-axis launcher ships with its own detector. Only retrofit stock masts.
export function heavySpeedModule(source:THREE.Object3D,url:string) {
  if(!stockMast(url))return source;
  const cached=cache.get(source);if(cached)return cached;
  const scene=source.clone(true);
  const parent=scene.getObjectByName('GunPitch');
  if(!parent)return source;
  parent.getObjectByName('MuzzleSpeedModule')?.removeFromParent();
  const body=new THREE.Group();
  body.name='MuzzleSpeedModule';
  const metal=new THREE.MeshStandardMaterial({color:0x606269,roughness:.45,metalness:.55});
  const dark=new THREE.MeshStandardMaterial({color:0x20232d});
  const lamp=new THREE.MeshStandardMaterial({name:'TeamGlow',color:0xffffff,emissive:0xffffff,toneMapped:false});
  sm11(body,.300,metal,dark,lamp);
  parent.add(body);
  cache.set(source,scene);
  return scene;
}
