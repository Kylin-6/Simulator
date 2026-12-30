// Static catalogue fallback. The match and picker use the live rig.
import * as T from 'three'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {writeFileSync, readFileSync, copyFileSync} from 'node:fs'
import {gameDeck} from '../frontend/src/as4Rig.mjs'
globalThis.FileReader=class{
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
}
const dir='frontend/public/assets/'
const design=JSON.parse(readFileSync('config/rules.json','utf8')).robot_designs[2764]
const deck=gameDeck('red')
deck.root.name='AS4'
const size=()=>{
 deck.root.updateMatrixWorld(true)
 const s=new T.Box3().setFromObject(deck.root,true).getSize(new T.Vector3())
 return [s.x,s.z,s.y]
}
const stowed=size()
const glb=await new GLTFExporter().parseAsync(deck.root,{binary:true,trs:true})
writeFileSync('frontend/public'+design.asset,new Uint8Array(glb))
// Same aircraft, distinct loadable assets because the renderer resolves by model URL.
copyFileSync(dir+'drone-2761-spec2027.glb',dir+'drone-2764-spec2027.glb')
deck.pose(2.85,deck.pads.map(()=>[-.0325,0,0,0]))
const extended=size()
if(stowed.some((v,i)=>v>design.stowed_m[i]+1e-6)||extended.some((v,i)=>v>design.extended_m[i]+1e-6))throw Error(JSON.stringify({stowed,extended}))
writeFileSync(dir+'robot-2764-envelope.json',JSON.stringify({slot:2764,season:design.season,stowed_mesh_m:stowed,articulated_mesh_max_m:extended,stowed_limit_m:design.stowed_m,extended_limit_m:design.extended_m,bare_mass_kg:design.bare_mass_kg,referee_mass_kg:design.referee_mass_kg,mast_excluded:false,issues:[]},null,2)+'\n')
console.log(stowed,extended)
deck.dispose()
