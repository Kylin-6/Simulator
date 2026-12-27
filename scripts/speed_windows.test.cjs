const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {prepareRobotScene}=require('../frontend/src/customModels.ts')
const {cloneForTeam,chassisLighting}=require('../frontend/src/teamMaterials.ts')
const rm26=JSON.parse(fs.readFileSync(path.join(__dirname,'../frontend/src/rm26Assets.json'),'utf8'))
const rigs=[
  ...Object.keys(rm26),'/assets/rm27/NJUST.glb','/assets/rm27/ORIGIN.glb','/assets/rm27/TDT.glb',
  '/assets/rm27/balance.glb','/assets/rm27/robot-2771-spec2027.glb','/assets/robot-2733-spec2027.glb','/assets/rm27/A234.glb',
  '/assets/robot-heavy-concept.glb','/assets/robot-heavy-dual.glb'
]
for(const url of rigs)test('Both detector windows follow team and power '+url,async()=>{
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url))
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const template=prepareRobotScene(scene,url,false)
  for(const team of ['red','blue']){
    const root=cloneForTeam(template,team)
    const detector=root.getObjectByName('SM01Windows')??root.getObjectByName('MuzzleSpeedModule')
    assert.ok(detector,url)
    const lamps=[]
    detector.traverse(o=>{if(o.isMesh&&o.material.name==='TeamGlow')lamps.push(o)})
    assert.equal(lamps.length,1)
    const {geometry,material}=lamps[0]
    geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox
    const heavy=url==='/assets/robot-heavy-concept.glb'||url==='/assets/robot-heavy-dual.glb'
    assert.ok(max.x-min.x>=(heavy ? .105 : .086))
    assert.ok(max.y-min.y>=(heavy ? .026 : .0109))
    assert.ok(max.z-min.z>=(heavy ? .074 : .040))
    if(!heavy)assert.ok(Math.abs(max.y-min.y-.011)<1e-6,'SM01 clear opening')
    if(detector.name==='MuzzleSpeedModule'){
      const shell=detector.children.find(o=>o.material?.name==='DetectorShell')
      assert.ok(shell)
      assert.equal(shell.material.color.getHex(),0x191b20)
      assert.equal(shell.material.roughness,.64)
      assert.equal(shell.material.metalness,.19)
    }
    const light=chassisLighting(root)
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

