import './work.cjs'
import fs from 'node:fs'
import os from 'node:os'
import {Ray,Vector3,DoubleSide} from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshBVH,StaticGeometryGenerator} from 'three-mesh-bvh'
os.setPriority(process.pid,os.constants.priority.PRIORITY_BELOW_NORMAL)
const read=f=>JSON.parse(fs.readFileSync(f))
const map=read('rush/s781/init.json').court
const bin=fs.readFileSync('../../frontend/public'+map.asset)
const size=bin.readUInt32LE(12),manifest=JSON.parse(bin.subarray(20,20+size))
const bare=Buffer.from(JSON.stringify({...manifest,materials:manifest.materials.map(m=>({name:m.name}))}))
bin.fill(32,20,20+size);bare.copy(bin,20)
const asset=(await new GLTFLoader().parseAsync(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength),'')).scene
asset.updateMatrixWorld(true)
const gen=new StaticGeometryGenerator(asset);gen.attributes=['position'];gen.useGroups=false
const geom=gen.generate()
export const bvh=new MeshBVH(geom)
export const world=([x,y,z])=>new Vector3(x-map.width/2,z,y-map.height/2)
export function ray(a,b,margin=.025){
 const origin=world(a),dest=world(b),d=origin.distanceTo(dest)
 if(d<=margin)return false
 const hit=bvh.raycastFirst(new Ray(origin,dest.sub(origin).normalize()),DoubleSide,.012,d-margin)
 return hit?hit.distance:false
}
export function poseAt(poses,t){
 const idx=Math.max(0,Math.min(poses.length-1,Math.round(t*20)-1))
 return poses[idx][1]
}
export const load=read
