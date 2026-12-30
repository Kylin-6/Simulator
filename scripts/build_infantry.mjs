import {fitWheels} from './drive_wheels.mjs'
import {withReader} from './bake_fi02.mjs'
// bun scripts/build_infantry.mjs. Use the trial's joints for the renderer and collider.
import {writeFileSync,existsSync,readFileSync,renameSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {build} from './tunnel_trio/models.mjs'
import {buildOrigin} from './tunnel_trio/origin.mjs'
import {gamePlates} from './tunnel_trio/parts.mjs'
const write=(path,data)=>{
  const file=new URL('../'+path,import.meta.url)
  if(existsSync(file)&&readFileSync(file).equals(Buffer.from(data)))return
  const tmp=new URL(file.href+'.'+process.pid+'.tmp')
  try{writeFileSync(tmp,data);renameSync(tmp,file)}finally{rmSync(tmp,{force:true})}
}
globalThis.FileReader=class{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}}
const tables=[],njustEye=[],round=x=>+x.toFixed(9),field=v=>[v.x,v.z,v.y],position=o=>o.getWorldPosition(new T.Vector3())
for(const [model,stage] of [['NJUST','national'],['ORIGIN',null],['NJUSTProvincial','provincial'],['NJUSTRegional','regional']]){
  const origin=!stage,skin=stage&&stage!=='national'
  gamePlates()
  const {root,pose,body,info,syncPitch}=origin?buildOrigin():build(2,stage)
  const get=n=>{const o=root.getObjectByName(n);assert(o,n);return o}
  const yaw=get('Yaw'),pitch=get('Pitch')
  if(!origin)for(let i=0;i<4;i++)get('Omni'+i).name='Wheel_'+i
  const wheel=get('Wheel_0')
  const legs=[],frames=[],samples=[],moving=new Map(),scale=new Map()
  function scan(o,s){
    scale.set(o,s)
    assert(Math.abs(o.scale.x-o.scale.y)+Math.abs(o.scale.y-o.scale.z)<1e-7)
    if(!o.isMesh&&o.name&&o!==yaw&&o!==pitch)moving.set(o,[])
    for(const c of o.children)scan(c,s*o.scale.x)
  }
  body.name='Chassis'
  scan(root,1)
  // Keep the secondary-link CAD frame in metres. The common serial solver
  // operates in that frame and follows live engine leg lengths in balance.
  if(origin){
    const rig=get('Robot')
    rig.userData.originLeg=rig.userData.leg_geometry
    for(const child of rig.children)child.traverse(o=>{scale.delete(o);moving.delete(o)})
  }
  const plates=(origin?[1,3,0,2]:[2,3,0,1]).map(i=>get('PlateFace'+i))
  for(let i=0;i<=150;i++){
    const fold=i/150
    pose({fold})
    pitch.rotation.z=0
    syncPitch()
    root.updateMatrixWorld(true)
    for(const [node,track] of moving){
      const q=node.name.startsWith('Wheel_')?new T.Quaternion():node.quaternion
      track.push([...node.position.clone().multiplyScalar(scale.get(node)).toArray(),...q.toArray()].map(round))
    }
    if(origin){
      const v=wheel.position.clone(),hip=get('LegR_Thigh').position
      legs.push(round(Math.hypot(v.x-hip.x,v.y-hip.y)),round(Math.atan2(hip.x-v.x,hip.y-v.y)))
    }
    if(skin)continue
    const bounds=new T.Box3().setFromObject(root,true)
    const center=plates.flatMap(o=>field(o.localToWorld(new T.Vector3(0,0,9))))
    const rear=position(wheel),front=origin?position(get('FrontLeftCaster')):position(get('Wheel_3'))
    const pivot=position(pitch)
    if(!origin){
      // The side mount must be rigid relative to GunPitch in every pose.
      // Save its location in the pitch frame in field axes and metres.
      const lens=get('Sight').getObjectByName('OpticalCenter')
      const offset=pitch.worldToLocal(position(lens)).multiplyScalar(scale.get(pitch))
      const row=field(offset).map(round)
      if(i===0)njustEye.push(...row)
      else assert.deepEqual(row,njustEye)
    }
    const size=bounds.getSize(new T.Vector3())
    samples.push([bounds.max.y,body.position.y*.001,body.rotation.z,pivot.y,rear.x,front.x,Math.abs(rear.z),...center].map(round))
    if(i===0||i===150)console.log(model,i,'LWH',size.x,size.z,size.y,'height',bounds.max.y,'wheels',rear.toArray(),front.toArray(),'pivot',pivot.toArray(),'plates',center)
  }
  if(!skin)tables.push(samples)
  pose()
  pitch.rotation.z=0
  syncPitch()
  for(const [o,track] of moving){
    if(track.some(row=>row.some((x,k)=>x!==track[0][k])))frames.push([o.name,track.flat()])
  }
  if(origin)body.userData.legPath=legs
  body.userData.rm27=skin?'NJUST':model
  body.userData.foldTracks=frames
  yaw.name='Turret';pitch.name='GunPitch'
  // LI01 is replaced by the common HP lens at the same physical front face.
  const bar=get('LI01'),lens=bar.children.find(o=>['TeamRed','TeamBlue'].includes(o.material?.name))
  const face=lens.geometry.boundingBox.max.z
  bar.translateZ(face);bar.rotateY(-Math.PI/2);bar.userData.li01Module=true
  bar.clear();lens.geometry.translate(0,0,-face).rotateY(Math.PI/2);bar.add(lens)
  root.traverse(o=>{
    delete o.userData.leg_geometry
    const s=scale.get(o)
    if(s===undefined)return
    o.position.multiplyScalar(s)
    if(o.isMesh){
      const k=s*o.scale.x
      o.geometry=o.geometry.clone().scale(k,k,k)
      if(['TeamRed','TeamBlue'].includes(o.material.name)){
        o.material=o.material.clone()
        o.material.name='TeamGlow'
      }
    }
    if(o.name==="Robot")o.scale.multiplyScalar(s)
    else o.scale.setScalar(1)
  })
  root.updateMatrixWorld(true)
  const bytes=await new GLTFExporter().parseAsync(root,{binary:true,trs:true})
  const asset='/assets/rm27/'+model+'.glb'
  write('frontend/public'+asset,withReader(origin||stage==='provincial'?bytes:fitWheels(bytes,2734),asset))
  console.log(model,info.duration,bytes.byteLength,frames.map(([name])=>name))
}
const number=n=>Number.isInteger(n)?n+'.0':String(n)
write('simulation/src/njust_eye.in','[\n'+njustEye.map(number).join(',')+'\n]\n')
write('simulation/src/infantry_envelope.in','[\n'+tables.map(rows=>'[\n'+rows.map(row=>'['+row.map(number).join(',')+'],').join('\n')+'\n]').join(',\n')+'\n]\n')
