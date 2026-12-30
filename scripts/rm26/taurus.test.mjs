import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {Vector3} from 'three'
import {bindFoldingInfantry} from '../../frontend/src/foldingInfantry.ts'

for(const name of ['Taurus3','Taurus3National','Taurus7']){
  const bytes=readFileSync(new URL('../../frontend/public/assets/rm27/'+name+'.glb',import.meta.url))
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const get=k=>scene.getObjectByName(k)
  const pose=bindFoldingInfantry(scene)
  const point=(k,x=0,y=0,z=0)=>get(k).localToWorld(new Vector3(x,y,z).multiplyScalar(.001)).multiplyScalar(1000)
  const error={crank:0,rod:0,tie:0,upper:0}
  const check=(key,a,b)=>{error[key]=Math.max(error[key],a.distanceTo(b))}
  for(let i=0;i<=600;i++){
    get('GunPitch').rotation.z=0
    pose(i/600)
    if(name==='Taurus3'){
      check('crank',point('TaurusLiftCrank',40),point('TaurusLiftRod'))
      check('rod',point('TaurusLiftRod',39.86785656),point('ElevationLink',0,64.8207432))
      check('tie',point('UwbCoupler',-29.99575992,146.96988967),point('UwbTray',-52,4.2))
      continue
    }
    check('crank',point('TaurusLiftCrank',16.5),point('TaurusLiftRod'))
    check('rod',point('TaurusLiftRod',Math.hypot(45,15)-16.5),point('ElevationLink',-12,13))
    check('tie',point('PitchTie',0,123),point('LevelCarrier',-25,0,65))
  }
  for(let deg=-20;deg<=60;deg++){
    get('GunPitch').rotation.z=deg*Math.PI/180
    pose(0)
    if(name==='Taurus3')check('upper',point('TaurusPitchMotor'),point('GunPitch'))
    else check('upper',point('TaurusPitchCrank',0,12),point('TaurusPitchRod',-33))
  }
  console.log(name,'peak pin offset (mm)',error)
  assert.ok(Math.max(...Object.values(error))<.1)
}
