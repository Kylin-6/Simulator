const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'))
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {prepareRobotScene}=require('../frontend/src/customModels.ts')
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts')
const {bindGroundOptics}=require('../frontend/src/groundOptics.ts')
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts')
const read=f=>fs.readFileSync(path.join(__dirname,'..',f))
const json=f=>JSON.parse(read(f))
const assets=json('frontend/src/rm26Assets.json')
const designs=json('config/rules.json').robot_designs
const hardware=json('player/catalog.json')['drive/models']
const slots=[2736,2737,2738,2775,2776]
const samples=read('simulation/src/rm26_envelope.in').toString().split(/\r?\n/)
const table=key=>JSON.parse(samples.find(l=>l.startsWith('static '+key+':')).split('=')[1].slice(0,-1))
const poses=samples.filter(l=>/^\[-?\d/.test(l)).map(l=>JSON.parse(l.slice(0,-1)))
const point=(o,v=new T.Vector3())=>o.localToWorld(v)
const bounds=o=>new T.Box3().setFromObject(o,true)
const near=(v,x,why='',eps=2e-6)=>assert.ok(Math.abs(v-x)<eps,why+' '+v+' != '+x)
const close=(p,a,label)=>p.toArray().forEach((x,i)=>near(x,a[i],label))

async function robot(slot){
  const url=designs[slot].asset,bytes=read('frontend/public'+url)
  assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,12),assets[url])
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const root=cloneForTeam(prepareRobotScene(scene,url,false),'blue')
  const get=n=>{const o=root.getObjectByName(n);assert.ok(o,n+' for '+slot);return o}
  const set=bindFoldingOmni(root)
  const pose=(p,yaw=0,pitch=0)=>{
    get('Turret').rotation.y=yaw
    get('GunPitch').rotation.z=pitch
    set(p);root.updateMatrixWorld(true)
  }
  pose(0)
  return {root,get,pose}
}

test('RM26 roster has three infantry and two sentries in both the catalogue and game',()=>{
  assert.equal(poses.length,slots.length*61)
  assert.deepEqual(Object.keys(assets),slots.map(slot=>designs[slot].asset))
  for(const slot of slots){
    assert.equal(designs[slot].role,slot>=2775?'sentry':'infantry')
    assert.equal(designs[slot].asset,hardware.models[slot].asset)
    assert.equal(hardware.seasons['2027'].legal_models.filter(m=>m===slot).length,1)
    assert.ok(designs[slot].folded_height_m<=.25)
  }
})
for(const [index,slot] of slots.entries())test('RM26 '+slot+' geometry, motion, armour, camera and clearance agree with simulation',async()=>{
  const {root,get,pose}=await robot(slot)
  const sight=bindGroundOptics(root)
  const head=get('GunPitch'),turret=get('Turret'),bore=get('Bore'),aim=get('AimCamera'),eye=get('OpticalCenter')
  const vt=root.getObjectByName('VT03Inverted'),minor=root.getObjectByName('SmallYaw')
  const radar=root.getObjectByName('Radar')
  const base=table('YAW_X')[index],offset=table('SMALL_YAW_X')[index]
  near(base,turret.position.x);near(offset,minor?.position.x??0)
  assert.equal(!!minor,slot===2775);assert.equal(!!radar,slot===2775)
  const optics=table('OPTICS')[index]
  close(eye.position,optics,'eye')
  near(bore.position.x,designs[slot].muzzle_reach_m)
  near(bore.position.y,optics[3])
  near(bore.position.z,0)
  assert.equal(vt.parent,head)
  near(new T.Vector3(0,1,0).applyQuaternion(vt.quaternion).y,-1)
  close(point(eye),point(vt).toArray(),'upright optical frame')
  if(slot===2776){
    assert.ok(aim.position.z>bore.position.z&&bore.position.z>vt.position.z)
    for(const cam of [aim,vt]){
      near(Math.abs(cam.position.z-bore.position.z),cam===vt ? .055562 : .0425,'module centre')
      near(cam.position.y,bore.position.y)
    }
  }else assert.ok(vt.position.z>bore.position.z&&bore.position.z>aim.position.z)
  if(slot===2775||slot===2736){
    const bay=get('AftBay'),lamp=get('LI01')
    assert.equal(bay.parent,turret)
    assert.equal(lamp.parent,bay)
    const face=new T.Vector3(1,0,0).transformDirection(lamp.matrixWorld)
    if(slot===2775){
      assert.ok(lamp.position.z<-.18&&face.z<-.9,'lamp on the left of the sentry')
    }else assert.ok(lamp.position.x<-.18&&face.x<-.9,'lamp at the rear of the infantry')
  }
  if(minor){
    assert.equal(minor.parent,turret)
    assert.ok(minor.position.x>0)
    assert.equal(radar.parent,turret)
    assert.ok(radar.position.x>minor.position.x)
    assert.equal(root.getObjectsByProperty('name','Radar').length,1)
  }
  const sideSensors=slot===2776?['LeftMID360','RightMID360'].map(get):[]
  for(const [i,r] of sideSensors.entries()){
    assert.equal(r.parent,get('Chassis'))
    assert.ok(r.position.z*(i?1:-1)>0,'scanner behind its side plate')
  }
  const radar0=radar?.position.clone(),sweep=poses.slice(index*61,index*61+61)
  const entry=bounds(root)
  for(const [j,row] of sweep.entries()){
    pose(j/60)
    const box=bounds(root)
    near(box.min.y,0,'ground');near(box.max.y,row[0],'roof')
    near(point(get('Chassis')).y,row[1],'chassis')
    near(point(head).x,row[19],'pivot x');near(point(head).y,row[3],'pivot height')
    near(point(get('Wheel_0')).x,row[4]);near(point(get('Wheel_2')).x,row[5])
    near(Math.abs(point(get('Wheel_0')).z),row[6])
    near(new T.Vector3(1,0,0).transformDirection(head.matrixWorld).x,1,'level head')
    for(const [i,k] of [0,3,2,1].entries()){
      const c=point(get('PlateFace'+k),new T.Vector3(0,0,.009))
      const [x,z,y]=row.slice(7+i*3,10+i*3);close(c,[x,y,z],'plate '+i)
    }
    for(const key of ['FeedBase','FeedSpine','FeedUpper'])assert.ok(get(key).children.length,key)
    if(slot===2737||slot===2738){
      const rim=bounds(get('RecessedBase'))
      near(rim.max.y-point(get('Chassis')).y,.064,'recessed base height',.0002)
    }
    if(slot===2738){
      for(let i=0;i<4;i++){
        const wheel=point(get('Wheel_'+i))
        const upper=point(get('DamperBody'+i)),lower=point(get('DamperRod'+i))
        near(upper.z,wheel.z,'top eye on wheel centre plane')
        near(lower.z,wheel.z,'bottom eye on wheel centre plane')
        const axis=new T.Vector3(0,-1,0).transformDirection(get('DamperBody'+i).matrixWorld)
        near(axis.dot(lower.sub(upper).normalize()),1,'coaxial damper')
        const plates=bounds(get('Swing'+i)),tyre=bounds(get('Wheel_'+i))
        assert.ok(plates.min.z<tyre.min.z&&plates.max.z>tyre.max.z,'fork straddles the tyre')
      }
    }
    if(slot===2776){
      near(row[19],0,'vertical travel')
      near(point(get('FrontSlide')).x,-point(get('RearSlide')).x,'slide symmetry')
      near(row[5]-sweep[0][5],row[7]-sweep[0][7],'front wheel and armour travel')
      near(row[4]-sweep[0][4],row[13]-sweep[0][13],'rear wheel and armour travel')
      for(const k of [10,16])near(row[k],sweep[0][k],'stationary side armour')
      for(const name of ['Right','Left']){
        const f=bounds(get(name+'FrontTongue')),r=bounds(get(name+'RearTongue'))
        assert.ok(r.max.x-f.min.x>.05,'side overlap')
        for(const end of ['Front','Rear']){
          const a=bounds(get(end+'RunnerBridge'+name[0]))
          const b=bounds(get((end==='Front'?'Forward':'Aft')+'Guide'+name+'Guide'))
          assert.ok(a.intersectsBox(b),'runner contact '+end+name+' '+j)
          assert.ok(Math.min(a.max.y,b.max.y)-Math.max(a.min.y,b.min.y)>.035,'runner engagement')
        }
      }
    }else if(slot===2775||slot===2736){
      const hinge=point(get('ElevationLink')),upper=point(head)
      near(hinge.distanceTo(upper),.123,'rigid link')
      close(point(get('FeedBase')),hinge.toArray(),'lower connection')
      close(point(get('FeedSpine'),new T.Vector3(0,.123,0)),upper.toArray(),'upper connection')
    }
    if(j===0||j===60){
      const light=get('LightBarMain')
      const normal=new T.Vector3(1,0,0).transformDirection(light.matrixWorld)
      for(let q=-11;q<=11;q++){
        const from=point(light,new T.Vector3(0,0,q*.01)).addScaledVector(normal,.5)
        const hit=new T.Raycaster(from,normal.clone().negate(),0,.501).intersectObject(root,true)[0]
        assert.ok(hit?.object===light,slot+' obscured lamp at frame '+j+', point '+q)
      }
      for(const o of [bore,eye,aim]){
        const from=point(o).add(new T.Vector3(.003,0,0))
        const hit=new T.Raycaster(from,new T.Vector3(1,0,0),0,.5).intersectObject(root,true)[0]
        assert.ok(!hit,slot+' '+o.name+' behind '+hit?.object.name+' at '+j)
      }
    }
  }
  if(slot===2776){
    near(bounds(root).max.x-entry.max.x,.024)
    near(bounds(root).min.x-entry.min.x,-.024)
    near(sweep[0][3],.285,'raised pitch height')
    near(sweep.at(-1)[3],.195,'lowered pitch height')
    near(sweep[0][3]-sweep.at(-1)[3],.090,'lift travel')
  }else assert.ok(sweep.at(-1)[19]<sweep[0][19])
  for(const [p,a,b] of [[0,1.1,.18],[.05,-1.25,-.11],[.55,2,.25],[1,1,.2]]){
    pose(p,a,b)
    const view=sight.sample({},a,b)
    const t=Math.max(0,1-p/get('Chassis').userData.foldAlignment),yaw=a*t,pitch=b*t
    const small=minor?Math.sin(yaw)*Math.PI/18:0
    near(turret.rotation.y,yaw-small);near(minor?.rotation.y??0,small)
    if(radar)close(point(radar),point(turret,radar0.clone()).toArray(),'scanner follows major yaw')
    close(view.position,point(eye).toArray(),'camera')
    close(view.muzzle,point(bore).toArray(),'bore')
    close(view.forward,[Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.sin(yaw)*Math.cos(pitch)],'aim')
  }
})


test('Taurus folding and aiming keep the two drives and loom attached in the exported rig',async()=>{
  for(const slot of [2736,2775]){
    const {get,pose}=await robot(slot)
    const at=(name,x=0,y=0,z=0)=>point(get(name),new T.Vector3(x,y,z))
    const samePin=(a,b,label)=>near(a.distanceTo(b),0,slot+' '+label)
    const foldLength=Math.hypot(.045,.015)-.0165
    const [lo,hi]=designs[slot].pitch_limits_rad
    for(const name of ['TaurusSleeves','TaurusUpperPlug','TaurusLowerPlug','TaurusPitchMotor','TaurusLiftMotor']){
      assert.ok(get(name).children.some(n=>n.isMesh),name+' hardware')
    }
    const check=()=>{
      samePin(at('TaurusLiftCrank',.0165),at('TaurusLiftRod'),'lower crank')
      samePin(at('TaurusLiftRod',foldLength),at('ElevationLink',-.012,.013),'fold arm')
      samePin(at('TaurusPitchCrank',0,.012),at('TaurusPitchRod',-.033),'upper crank')
      samePin(at('TaurusPitchRod'),at('GunPitch',0,.012),'upper output')
      samePin(at('TaurusSleeves'),at('TaurusLowerPlug'),'lower loom attachment')
      samePin(at('TaurusSleeves',0,.123),at('TaurusUpperPlug'),'upper loom attachment')
      assert.ok(get('TaurusSleeves').parent.position.z>0&&bounds(get('FeedSpine')).getCenter(new T.Vector3()).z<0,'opposite sides')
    }
    for(let i=0;i<=60;i++){pose(i/60);check()}
    for(let i=0;i<=80;i++){pose(0,0,lo+(hi-lo)*i/80);check()}
  }
})

test('The two TCR vehicles share the upper assembly and fold path',async()=>{
  const omni=await robot(2737),legs=await robot(2738)
  for(const name of ['Bore','VT03Inverted','AimCamera','OpticalCenter','UwbTray','UwbCoupler']){
    const a=omni.get(name),b=legs.get(name)
    close(a.position,b.position.toArray(),name+' local offset')
  }
  for(const name of ['GunPitch','FeedUpper','UwbTray','FeedSpine']){
    const geometry=car=>car.get(name).children.find(o=>o.isMesh).geometry
    const digest=car=>{
      const g=geometry(car),hash=createHash('sha256')
      hash.update(g.attributes.position.array);hash.update(g.index.array)
      return hash.digest('hex')
    }
    assert.equal(digest(omni),digest(legs),name+' mesh')
  }
  for(let i=0;i<=60;i++){
    omni.pose(i/60);legs.pose(i/60)
    const a=omni.get('ElevationLink'),b=legs.get('ElevationLink')
    near(a.quaternion.angleTo(b.quaternion),0,'common folding trajectory',.001)
  }
})
