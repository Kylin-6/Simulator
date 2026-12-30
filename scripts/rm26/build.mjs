// bun scripts/rm26/build.mjs [--register | --taurus]
import * as T from 'three'
import {fitWheels} from '../drive_wheels.mjs'
import {withReader} from '../bake_fi02.mjs'
import {existsSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {storedBall} from './dreamChaser.mjs'
import {alignment,build,vehicles,national} from './vehicles.mjs'
import {blue,black,carbon,rubber,glass,ice,edge} from '../tunnel_trio/parts.mjs'

const file=path=>new URL('../../'+path,import.meta.url)
// Keep unchanged assets and simulation inputs untouched during model iteration.
function write(path,data){
  const dest=file(path)
  if(existsSync(dest)&&readFileSync(dest).equals(Buffer.from(data)))return
  const tmp=file(path+'.'+process.pid+'.tmp')
  try{
    writeFileSync(tmp,data)
    renameSync(tmp,dest)
  }finally{rmSync(tmp,{force:true})}
}
const source=path=>readFileSync(file(path),'utf8')
const round=x=>+x.toFixed(8),metres=x=>round(x*.001)
globalThis.FileReader=class{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}}
const finish=new T.MeshStandardMaterial({name:'RobotMatteGraphite',vertexColors:true,roughness:.57,metalness:.28})
const led=blue.clone();led.name='TeamGlow'
const palette=new Map([[carbon,0x404653],[black,0x20232d],[rubber,0x11151b],[glass,0x204564],[edge,0x515763]])
// One material draw per rigid group, keeping the four LED pairs separate for the referee.
function bake(node){
  const solids=[],lamps=[],rounds=[]
  function visit(o,relative){
    o.updateMatrix()
    const matrix=relative.clone().multiply(o.matrix)
    if(o.isMesh){
      let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
      g.applyMatrix4(matrix);g.deleteAttribute('uv');g.deleteAttribute('uv1')
      const m=o.material
      if(m===storedBall||m.name==='InfantryBall17')rounds.push(g)
      else if(m===blue||m===ice)lamps.push(g)
      else{
        const c=palette.has(m)?new T.Color(palette.get(m)):m.color
        const values=new Float32Array(g.attributes.position.count*3)
        for(let j=0;j<values.length;j+=3)c.toArray(values,j)
        g.setAttribute('color',new T.BufferAttribute(values,3))
        solids.push(g)
      }
    }else for(const child of o.children)visit(child,matrix)
  }
  for(const child of [...node.children]){
    if(!child.isMesh&&child.name){bake(child);continue}
    visit(child,new T.Matrix4());child.removeFromParent()
  }
  for(const [parts,material] of [[solids,finish],[lamps,led],[rounds,storedBall]]){
    if(!parts.length)continue
    const g=mergeVertices(mergeGeometries(parts),.0001)
    g.scale(.001,.001,.001)
    const mesh=new T.Mesh(g,material)
    mesh.name=node.name+(material===led?'_LED':'_Frame')
    node.add(mesh)
  }
}
const pos=o=>o.getWorldPosition(new T.Vector3())
const full=[],tables=[],revisions={}
for(const m of [...vehicles,national]){
  const {root,pose,deck,head,plates,bar}=build(m)
  const get=name=>{const o=root.getObjectByName(name);assert(o,name);return o}
  // Reuse the project LI01 module in play; include its true housing in the clearance scan.
  const lamp=bar.children.find(o=>o.material===blue)
  lamp.geometry.computeBoundingBox()
  const face=lamp.geometry.boundingBox.max.z
  const tracks=new Map()
  root.traverse(o=>{if(o.name&&!o.isMesh)tracks.set(o,[])})
  const rows=[],dims=[]
  const bore=get('Bore'),eye=get('OpticalCenter')
  const muzzle=head.worldToLocal(pos(bore)),camera=head.worldToLocal(pos(eye))
  const wheel=get('Wheel_0'),front=get('Wheel_2')
  for(let j=0;j<=60;j++){
    pose(j/60)
    for(const [o,track] of tracks)track.push([...o.position.toArray().map(metres),...o.quaternion.toArray().map(round)])
    const box=new T.Box3().setFromObject(root,true)
    const tray=root.getObjectByName('UwbTray')??root.getObjectByName('AftBay')
    if(tray?.userData.uw01Seat){
      const [x,y,z]=tray.userData.uw01Seat
      const roof=tray.localToWorld(new T.Vector3(x,y+33.5,z))
      if(m.slot===2738){
        // After installation the common UW01, 3508 and LI01 successively
        // become the highest point. Use their measured mounting datums.
        box.max.y=Math.max(roof.y,pos(head).y+31.55,deck.position.y+117.08825568)
      }else box.expandByPoint(roof)
    }
    const {x,y,z}=box.getSize(new T.Vector3())
    assert.ok([x,y,z].every(Number.isFinite),m.key+' invalid geometry at fold sample '+j)
    dims.push([x,z,box.max.y].map(metres))
    // Engine faces go from +X toward +field Y, which is +Three Z.
    const centers=[0,3,2,1].flatMap(i=>{
      const o=plates[i]
      const v=o.localToWorld(new T.Vector3(0,0,9))
      return [v.x,v.z,v.y]
    })
    const joint=pos(head)
    rows.push([box.max.y,deck.position.y,0,joint.y,pos(wheel).x,pos(front).x,Math.abs(pos(wheel).z),...centers,joint.x].map(metres))
    if(j===60||j===0)console.log(m.key,j, ...[x,z,box.max.y,box.min.y,joint.x,joint.y].map(v=>v.toFixed(2)))
  }
  if(!m.national)tables.push(rows)
  pose(0)
  deck.userData.foldTracks=[...tracks].filter(([,arr])=>arr.some(row=>row.some((x,k)=>x!==arr[0][k]))).map(([o,arr])=>[o.name,arr.flat()])
  bar.translateZ(face);bar.rotateY(-Math.PI/2);bar.userData.li01Module=true
  for(const piece of bar.children)piece.geometry.translate(0,0,-face).rotateY(Math.PI/2)
  bake(root)
  let triangles=0,calls=0
  root.traverse(o=>{
    o.position.multiplyScalar(.001)
    if(o.isMesh){triangles+=o.geometry.index.count/3;calls++}
  })
  const asset='/assets/rm27/'+m.key+(m.national?'National':'')+'.glb'
  const bytes=withReader(fitWheels(await new GLTFExporter().parseAsync(root,{binary:true,trs:true}),m.slot,m.national),asset)
  write('frontend/public'+asset,bytes)
  const digest=createHash('sha256').update(bytes).digest('hex').slice(0,12)
  if(m.national){
    assert.deepEqual(rows,tables[vehicles.findIndex(v=>v.slot===2775)])
    write('frontend/src/taurusNational.json',JSON.stringify({[asset]:digest},null,2)+'\n')
    continue
  }
  revisions[asset]=digest
  console.log('  ',triangles,'triangles',calls,'meshes',bytes.length,'bytes')
  const base=m.slot===2775||m.slot===2776?2773:2734
  const fields={
    slot:m.slot,name:m.name,focus:m.focus,asset,stowed_m:dims[0],extended_m:dims[0].map((_,k)=>Math.max(...dims.map(d=>d[k]))),
    chassis_size_m:m.family==='legs'?[.43828,.38689,.1232]:[.343,.346,.09],
    ground_clearance_m:m.slot===2736?.0195:metres(m.deck-(m.slot===2738?98.5:m.slot===2737?51.5:45)),wheelbase_m:round(rows[0][5]-rows[0][4]),track_m:m.slot===2738?.47834:round(rows[0][6]*2),
    wheel_radius_m:metres(m.r),wheel_width_m:m.family==='legs'?.041:.042,
    armor_center_z_m:metres(m.deck),armor_inset_m:0,armor_mount_offset_m:0,armor_hit_face_offset_m:.009,
    pitch_limits_rad:m.limits.map(a=>a*Math.PI/180),muzzle_z_m:rows[0][3],muzzle_reach_m:metres(muzzle.x),
    folded_muzzle_z_m:rows.at(-1)[3],folded_height_m:rows.at(-1)[0],transform_time_s:m.seconds,
    source_status:'RM26 game reconstruction. See scripts/rm26/README.md for measured and fitted geometry. Simulation profile '+base+'.'
  }
  full.push({m,base,fields,yawX:get('Turret').position.x,minor:root.getObjectByName('SmallYaw')?.position.x??0,camera:camera.toArray().map(metres),bore:metres(muzzle.y)})
}
const f=x=>Number.isInteger(x)?x+'.0':String(x)
const rows=tables.map(data=>'[\n'+data.map(row=>'['+row.map(f).join(',')+'],').join('\n')+'\n]')
const lookup=full.map(({m},i)=>m.slot+'=>Some('+i+'),')
write('simulation/src/rm26_envelope.in','// Generated by scripts/rm26/build.mjs.\n'+
  'pub(crate) fn index(slot:u32)->Option<usize>{match slot{'+lookup.join('')+'_=>None}}\n'+
  'const ALIGNMENT:f64='+alignment+';\n'+
  'static YAW_X:[f64;'+full.length+']=['+full.map(({yawX})=>f(round(yawX))).join(',')+'];\n'+
  'static SMALL_YAW_X:[f64;'+full.length+']=['+full.map(({minor})=>f(round(minor))).join(',')+'];\n'+
  'static HULLS:[[f64;4];'+full.length+']=['+full.map(({fields})=>'['+[...fields.chassis_size_m.map(x=>x/2),fields.wheel_radius_m].map(f)+']').join(',')+'];\n'+
  'static OPTICS:[[f64;4];'+full.length+']=['+full.map(({camera,bore})=>'['+[...camera,bore].map(f)+']').join(',')+'];\n'+
  'static ROWS:[[[f64;20];61];'+full.length+']=[\n'+rows.join(',\n')+'\n];\n')
write('frontend/src/rm26Assets.json',JSON.stringify(revisions,null,2)+'\n')
if(process.argv.includes('--taurus')||process.argv.includes('--tcr')){
  // Update only geometric fields. Never clone another vehicle's game stats.
  for(const [path,indent] of [['config/rules.json',4],['player/catalog.json',6]]){
    let input=source(path)
    const crlf=input.includes('\r\n'),pad=' '.repeat(indent)
    input=input.replaceAll('\r\n','\n')
    for(const {m,fields} of full.filter(v=>process.argv.includes('--tcr')?[2737,2738].includes(v.m.slot):v.m.slot===2736)){
      const prefix=pad+'"'+m.slot+'": '
      const index=input.indexOf(prefix+'{')
      assert(index>=0)
      const start=index+prefix.length
      const end=input.indexOf('\n'+pad+'},',start)+indent+2
      const model=JSON.parse(input.slice(start,end))
      assert.equal(model.asset,fields.asset)
      for(const key of [...(m.slot===2738?['wheel_radius_m','wheel_width_m','chassis_size_m','armor_center_z_m']:[]),'stowed_m','extended_m','ground_clearance_m','wheelbase_m','track_m','muzzle_z_m','muzzle_reach_m','folded_muzzle_z_m','folded_height_m'])model[key]=fields[key]
      input=input.slice(0,start)+JSON.stringify(model,null,2).replaceAll('\n','\n'+pad)+input.slice(end)
    }
    JSON.parse(input)
    write(path,crlf?input.replaceAll('\n','\r\n'):input)
  }
}
if(process.argv.includes('--register')){
  const a='config/rules.json',b='player/catalog.json',c='config/player_models_2027.json'
  const rules=JSON.parse(source(a)),catalog=JSON.parse(source(b)),info=JSON.parse(source(c))
  const hardware=catalog['drive/models']
  for(const {m,fields,base} of full){
    assert(fields.folded_height_m<=.25,m.name)
    if(rules.robot_designs[m.slot])assert.equal(rules.robot_designs[m.slot].asset,fields.asset)
    const design={...structuredClone(rules.robot_designs[base]),...fields,
      name_en:m.key+' RM26 '+(base===2773?'Sentry':'Infantry'),
      focus_en:({taurus:m.slot===2775?'Forward offset secondary yaw, rear-folding gimbal and one front lidar':'Single yaw with centred pivot and folding computer bay',tcr:'Linear suspension and direct-drive folding gimbal',legs:'Four swing arms and folding gimbal',bit:'Wheelbase expands from 400 to 467.8 mm via a 170 mm link as the twin screws lower the turret 128 mm'})[m.family]}
    if(m.family==='legs')design.chassis_type=design.capabilities.drive='mecanum'
    rules.robot_designs[m.slot]=design
    const {initial_stats,initial_stats_by_season}=hardware.models[base]
    hardware.models[m.slot]={...design,initial_stats,initial_stats_by_season}
    info[m.slot]={name:m.name,focus:m.focus}
    for(const group of [catalog.health,hardware]){
      const ids=group.seasons['2027'].legal_models
      if(!ids.includes(m.slot))ids.splice(ids.findLastIndex(id=>hardware.models[id].role===design.role)+1,0,m.slot)
    }
  }
  // Preserve formatting, order and numeric spelling in unrelated records.
  for(const [path,obj,section,n] of [[a,rules.robot_designs,'robot_designs',4],[b,hardware.models,'models',6],[c,info,null,2]]){
    const crlf=source(path).includes('\r\n')
    let input=source(path).replaceAll('\r\n','\n')
    const pad=' '.repeat(n),begin=section?input.indexOf('"'+section+'": {'):0
    assert(begin>=0)
    const anchor=pad+'"2735": '
    for(const {m} of full){
      const key=pad+'"'+m.slot+'": '
      const record=key+(section?JSON.stringify(obj[m.slot],null,2).replaceAll('\n','\n'+pad):JSON.stringify(obj[m.slot]).replace('{"name":','{"name": ').replace(',"focus":',', "focus": '))+',\n'
      const old=input.indexOf(key,begin)
      if(old>=0){
        const end=section?input.indexOf('\n'+pad+'},\n',old)+n+4:input.indexOf('\n',old)+1
        assert(end>old)
        input=input.slice(0,old)+record+input.slice(end)
      }else{
        const at=input.indexOf(anchor,begin)
        assert(at>=0)
        input=input.slice(0,at)+record+input.slice(at)
      }
    }
    if(path===b){
      const lists=[catalog.health,hardware]
      input=input.replace(/"legal_models": \[\n[^\]]+\]/g,()=>'"legal_models": '+JSON.stringify(lists.shift().seasons['2027'].legal_models,null,2).replaceAll('\n','\n        '))
      assert(!lists.length)
    }
    const parsed=JSON.parse(input)
    assert.deepEqual(parsed,path===a?rules:path===b?catalog:info)
    write(path,crlf?input.replaceAll('\n','\r\n'):input)
  }
}
