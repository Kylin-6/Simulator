const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {Raycaster,Vector3}=require('three')
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {prepareRobotScene}=require('../frontend/src/customModels.ts')
const {cloneForTeam,chassisLighting}=require('../frontend/src/teamMaterials.ts')
const rm26=JSON.parse(fs.readFileSync(path.join(__dirname,'../frontend/src/rm26Assets.json'),'utf8'))
const rigs=[
  ...Object.keys(rm26),'/assets/rm27/NJUST.glb','/assets/rm27/ORIGIN.glb','/assets/rm27/TDT.glb',
  '/assets/rm27/balance.glb','/assets/rm27/robot-2771-three.glb','/assets/rm27/robot-2771-spec2027.glb','/assets/robot-2733-spec2027.glb','/assets/rm27/A234.glb',
  '/assets/robot-heavy-concept.glb','/assets/robot-heavy-dual.glb'
]
// Compare every exported triangle against the original CAD in 0.01 mm units.
const cad=require('./sm01-cad.json')
function checkShell(g){
  assert.equal(g.index.count,cad.indices.length)
  const p=g.attributes.position
  for(let i=0;i<g.index.count;i++){
    const v=g.index.getX(i),k=3*cad.indices[i]
    if(Math.round(p.getX(v)*1e5)!==cad.points[k]||Math.round(p.getY(v)*1e5)!==cad.points[k+1]||
       Math.round(p.getZ(v)*1e5)!==cad.points[k+2])assert.fail('SM01 CAD mismatch at corner '+i)
  }
}
for(const url of rigs)test('Both detector windows follow team and power '+url,async()=>{
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url))
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const template=prepareRobotScene(scene,url,false)
  for(const team of ['red','blue']){
    const root=cloneForTeam(template,team)
    const detector=root.getObjectByName('MuzzleSpeedModule')
    assert.ok(detector,url)
    const lamps=[]
    detector.traverse(o=>{if(o.isMesh&&o.material.name==='TeamGlow')lamps.push(o)})
    assert.equal(lamps.length,1)
    if(team==='blue'&&(url==='/assets/rm27/ORIGIN.glb'||url==='/assets/rm27/TDT.glb')){
      // Probe the old side panels and indicator blocks from outside both cheeks.
      root.updateMatrixWorld(true)
      for(const side of [-1,1])for(const x of [-92,-72,-55,-35,-22]){
        const start=detector.localToWorld(new Vector3(x/1000,-.002,.035*side))
        const dir=new Vector3(0,0,-side).transformDirection(detector.matrixWorld)
        const hit=new Raycaster(start,dir,0,.035).intersectObject(root)[0]
        assert.ok(hit?.object===lamps[0],`${url} side ${side} at ${x} mm blocked by ${hit?.object.name}`)
      }
    }
    const {geometry,material}=lamps[0]
    geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox
    const heavy=url==='/assets/robot-heavy-concept.glb'||url==='/assets/robot-heavy-dual.glb'
    assert.ok(max.x-min.x>=(heavy ? .105 : .086))
    assert.ok(max.y-min.y>=(heavy ? .026 : .0109))
    assert.ok(max.z-min.z>=(heavy ? .074 : .040))
    if(!heavy)assert.ok(Math.abs(max.y-min.y-.011)<1e-6,'SM01 clear opening')
    assert.equal(root.getObjectsByProperty('name','MuzzleSpeedModule').length,1)
    const shell=detector.children.find(o=>o.material?.name==='DetectorShell')
    assert.ok(shell)
    if(!heavy&&team==='red')checkShell(shell.geometry)
    if(url==='/assets/robot-2733-spec2027.glb')assert.equal(detector.parent.name,'GunPitch_CAD')
    assert.equal(shell.material.color.getHex(),0x191b20)
    assert.equal(shell.material.roughness,.64)
    assert.equal(shell.material.metalness,.19)
    const light=chassisLighting(root)
    const main=root.getObjectByName('LightBarMain')
    const signals=light.lamps.map(g=>g.m)
    if(main)signals.push(main.material)
    const nominal=signals.map(m=>m.emissiveIntensity)
    assert.ok(light.windows.includes(lamps[0]))
    for(const [time,gain] of [[0,.94],[.125,.89],[.25,.84],[.5,.94]]){
      light.flash(time)
      signals.forEach((m,i)=>assert.ok(Math.abs(m.emissiveIntensity/nominal[i]-gain)<1e-6))
    }
    light.flash(.25,.24)
    assert.ok(Math.abs(material.emissiveIntensity/nominal[signals.indexOf(material)]-.84)<1e-6)
    light.power(false)
    light.flash(0)
    assert.ok(signals.every(m=>m.emissiveIntensity===0))
    light.power(true)
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <opaque_fragment>'}
    material.onBeforeCompile(shader)
    const {detectorLevel,detectorGrid}=shader.uniforms
    assert.deepEqual(detectorGrid.value.toArray().slice(2),heavy?[21,6]:[19,3])
    for(const [heat,max_heat,overheated,expected] of [
      [0,100,false,0],[25,100,false,.25],[50,100,false,.5],[100,100,false,1],
      [125,100,false,1],[40,100,true,2],[0,100,false,0],[10,0,false,0]
    ]){
      light.heat({heat,max_heat,overheated})
      assert.equal(detectorLevel.value,expected)
    }
    for(const on of [true,false,true]){
      light.power(on)
      assert.equal(material.emissiveIntensity>0,on)
      assert.equal(material.emissive.r>material.emissive.b,team==='red')
    }
  }
})

