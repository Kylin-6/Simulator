const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const budgets=[
  ['rm27/balance.glb',35020,42706],
  ['rm27/robot-2771-spec2027.glb',68860,76486],
  ['robot-2733-spec2027.glb',48848,51620],
  // H01 includes the fork, moving feed, four-bar and perforated body panels.
  ['robot-heavy-concept.glb',168000,251000],
];

// SW sheet bodies 5 (lens), 31 (hood) and 47 (foot). All probes use mm
// from the upper pitch pivot. A second camera exists above or to the side.
for(const [file,x,y,z] of [
  ['rm27/balance.glb',50.06,33.6,0],
  ['rm27/robot-2771-spec2027.glb',50.06,33.6,0],
  ['rm27/robot-2771-three.glb',50.06,33.6,0],
  ['robot-2733-spec2027.glb',75.9225,27.15,-8.325],
]){
  test('VT03 mounting plane, envelope and lens on pitch: '+file,async()=>{
    const b=fs.readFileSync(path.join(__dirname,'../frontend/public/assets',file));
    const root=(await new GLTFLoader().parseAsync(Uint8Array.from(b).buffer,'')).scene;
    const head=root.getObjectByName('GunPitch_CAD');
    assert.equal(head.parent.name,'GunPitch');
    assert.deepEqual(head.children.filter(o=>o.isMesh).map(o=>o.material.name),['RobotMatteGraphite','MachinedAlloy']);
    const camera=head.children[0];
    const probe=(point,axis,expected)=>{
      const origin=head.localToWorld(new T.Vector3(...point).multiplyScalar(.001));
      const dir=new T.Vector3(...axis).transformDirection(head.matrixWorld);
      const hits=new T.Raycaster(origin,dir,0,.1).intersectObject(camera);
      assert.ok(hits.length&&Math.abs(hits[0].distance*1000-expected)<.01,point.join(','));
    };
    for(const angle of [-.31,0,.48]){
      head.parent.rotation.z=angle;
      root.updateMatrixWorld(true);
      // The inset lens faces +X and is not blocked by the 34 x 25 front window.
      probe([x+90,y+18.6,z+1],[-1,0,0],90-73.602);
      probe([x+90,y+15,z+19],[-1,0,0],90-78.505);
      probe([x+61,y+42,z+2],[0,-1,0],42-37.55);
      for(const side of [-1,1]){
        // On 2733 the CAD guard is outside the VT03. Check its outer
        // wall too, then measure the sensor side from the gap inside it.
        const guard=file==='robot-2733-spec2027.glb'&&side===-1;
        if(guard)probe([x+63,y+.8,z-34],[0,0,1],34-(42.27+z));
        const start=guard?31:34;
        probe([x+63,y+.8,z+side*start],[0,0,-side],start-30.212);
        probe([x+63,y-1,z+side*27],[0,1,0],1);
      }
    }
  });
}

for(const [file,faces,vertices] of budgets){
  test('baked ground finish and original mesh budget: '+file,async()=>{
    const b=fs.readFileSync(path.join(__dirname,'../frontend/public/assets',file));
    const root=(await new GLTFLoader().parseAsync(Uint8Array.from(b).buffer,'')).scene;
    const finishes=new Set();
    let triangles=0,points=0;
    root.traverse(o=>{
      if(!o.isMesh)return;
      const g=o.geometry,{color,position}=g.attributes;
      triangles+=g.index.count/3;
      points+=position.count;
      assert.ok(g.index.array.every(i=>i<position.count));
      if(!['RobotMatteGraphite','MachinedAlloy'].includes(o.material.name))return;
      assert.equal(color.itemSize,4);
      assert.equal(color.count,position.count);
      assert.ok(color.normalized&&color.array instanceof Uint16Array);
      for(let i=3;i<color.array.length;i+=4)finishes.add(color.array[i]);
    });
    // Keep the original chassis limits and account for one full SM01 export.
    const sm01=root.getObjectByName('MuzzleSpeedModule')&&file!=='robot-heavy-concept.glb';
    // Budget the four neck/drive batches independently of the chassis and optics.
    let driveFaces=0,drivePoints=0;
    if(file.startsWith('rm27/')){
      for(const name of ['BalanceNeck','Turret_CAD','BalanceCrank','BalanceCoupler']){
        root.getObjectByName(name).traverse(o=>{
          if(o.isMesh){driveFaces+=o.geometry.index.count/3;drivePoints+=o.geometry.attributes.position.count;}
        });
      }
      assert.ok(driveFaces<=23000&&drivePoints<=32000);
    }
    // Budget the 2733 CAD feed, pitch frames and yaw drive separately.
    if(file==='robot-2733-spec2027.glb'){
      for(const name of ['OmniFeedStand','OmniFeedHousing','OmniFeedRotor','OmniYawInput','OmniYawOutput',
          'FoldArm_CAD','PitchCrank_CAD','PitchCoupler_CAD','AntennaCarrier_CAD','AntennaLink_CAD','Turret_CAD',
          'GunPitch_CAD_1','GunPitch_CAD_2']){
        root.getObjectByName(name).traverse(o=>{
          if(o.isMesh){driveFaces+=o.geometry.index.count/3;drivePoints+=o.geometry.attributes.position.count;}
        });
      }
      assert.ok(driveFaces<=67000&&drivePoints<=82000);
    }
    if(file==='rm27/balance.glb'||file==='rm27/robot-2771-spec2027.glb'){
      const limits=[['BalanceYawBelt',1200,1200]];
      if(file==='rm27/robot-2771-spec2027.glb')limits.push(
        // Four bored, chamfered spacers and their through bolts share this batch.
        ['DoglegYawMount',6000,7400],['BalanceYawInput',1900,2600],['BalanceYawOutput',4050,5400]);
      for(const [name,faces,vertices] of limits){
        const g=root.getObjectByName(name).geometry;
        assert.ok(g.index.count/3<=faces&&g.attributes.position.count<=vertices,name);
        driveFaces+=g.index.count/3;
        drivePoints+=g.attributes.position.count;
      }
    }
    // The 305 frame, wheel carriers and moving links replace the original
    // 16,076-face chassis. Keep the head and unrelated models on their old budgets.
    if(file==='rm27/balance.glb'){
      let shellFaces=0,shellPoints=0,batches=0;
      for(const name of ['Chassis_CAD','LegR_Thigh','LegL_Thigh','Wheel_0','Wheel_1']){
        root.getObjectByName(name).traverse(o=>{
          if(!o.isMesh)return;
          shellFaces+=o.geometry.index.count/3;
          shellPoints+=o.geometry.attributes.position.count;
          batches++;
        });
      }
      assert.equal(batches,36);
      assert.ok(shellFaces<=181000&&shellPoints<=229000);
      driveFaces+=shellFaces-16076;
      drivePoints+=shellPoints-21928;
      // The TB48 cradle and both yaw shafts have independent local transforms.
      for(const [name,faces,vertices] of [['BalanceTB48',4600,7400],
        ['BalanceYawInput',1900,2600],['BalanceYawOutput',4050,5400]]){
        const g=root.getObjectByName(name).geometry;
        assert.ok(g.index.count/3<=faces&&g.attributes.position.count<=vertices,name);
        driveFaces+=g.index.count/3;
        drivePoints+=g.attributes.position.count;
      }
    }
    // Seven panels and the Orin enclosure replace the low-poly shell and box.
    const bay=file.startsWith('rm27/');
    assert.ok(triangles-driveFaces<=faces+(sm01?11174:0)+(bay?7600:0));
    assert.ok(points-drivePoints<=vertices+(sm01?12928:0)+(bay?9200:0));
    assert.ok(finishes.size>=7);
    if(!file.startsWith('rm27/'))return;
    const pitch=root.getObjectByName('GunPitch'),head=pitch.getObjectByName('GunPitch_CAD');
    // Local Y=33.6 mm is the top of the shared longitudinal aluminium plate.
    // Isolate its top skin from the bearing, camera housing and motor hubs.
    root.updateMatrixWorld(true);
    const down=new T.Vector3(0,-1,0);
    const solid=(x,z,y=.034)=>{
      const origin=pitch.localToWorld(new T.Vector3(x/1000,y,z/1000));
      const ray=new T.Raycaster(origin,down.clone().transformDirection(pitch.matrixWorld),0,.0008);
      return ray.intersectObject(head,true).length>0;
    };
    assert.ok(solid(-49,0),'bridge between the two rear windows');
    assert.ok(solid(-110,0),'back rail');
    for(const x of [-79,-19])assert.equal(solid(x,0),false,'rear cutout');
    for(const sign of [-1,1]){
      assert.equal(solid(-65,sign*46),false,'no rectangular overhang');
      assert.ok(solid(-73,sign*15),'keep the side rails around the windows');
      assert.ok(solid(-78.63,sign*19.5),'omit the row of small slots');
      assert.equal(solid(70.37,sign*36.75),false,'motor bore');
    }
    for(const angle of [-.31,0,.48]){
      pitch.rotation.z=angle;root.updateMatrixWorld(true);
      const origin=pitch.localToWorld(new T.Vector3(-.049,.034,0));
      const ray=new T.Raycaster(origin,down.clone().transformDirection(pitch.matrixWorld),0,.0008);
      assert.ok(ray.intersectObject(head,true).length>0);
    }
  });
}

test('Balance and both dogleg heads have carbon cheeks without the old double wall',async()=>{
  const {bindBalancePitch}=require('../frontend/src/balancePitch.ts');
  const carbon=Math.round(.40*255)*256+Math.round(.31*255);
  for(const file of ['balance','robot-2771-spec2027','robot-2771-three']){
    const b=fs.readFileSync(path.join(__dirname,'../frontend/public/assets/rm27',file+'.glb'));
    const root=(await new GLTFLoader().parseAsync(Uint8Array.from(b).buffer,'')).scene;
    if(file==='balance')bindBalancePitch(root);
    const pitch=root.getObjectByName('GunPitch'),head=pitch.getObjectByName('GunPitch_CAD');
    assert.equal(head.userData.friction_wheels===3,file==='robot-2771-three');
    const cheek=head.children.find(m=>m.material.name==='MachinedAlloy').geometry;
    const {position:p,color}=cheek.attributes;
    for(const side of [-1,1]){
      let count=0;
      for(let i=0;i<p.count;i++){
        if(Math.abs(p.getZ(i)-side*.034)<1e-6&&p.getY(i)>.075&&color.array[4*i+3]===carbon)count++;
      }
      assert.ok(count>12,file+' carbon plate '+side);
    }
    for(const angle of [-.25,0,.48]){
      pitch.rotation.z=angle;
      root.updateMatrixWorld(true);
      const origin=pitch.localToWorld(new T.Vector3(-.05,.003,.039));
      const dir=new T.Vector3(0,0,-1).transformDirection(pitch.matrixWorld);
      const hits=new T.Raycaster(origin,dir,0,.014).intersectObject(pitch,true);
      assert.ok(hits.every(h=>h.distance>=.00499),file+' old outer housing');
    }
  }
});

test('Balance feed stays on yaw and the 4310 four-bar closes throughout pitch',async()=>{
  const {bindBalanceDrive,splitHeadRollers,install3508}=require('../frontend/src/balancePitch.ts');
  for(const file of ['balance','robot-2771-spec2027','robot-2771-three']){
    const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public/assets/rm27',file+'.glb'));
    const root=(await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')).scene;
    const get=name=>root.getObjectByName(name);
    splitHeadRollers(root);install3508(root);
    const yaw=get('Turret'),pitch=get('GunPitch'),neck=get('BalanceNeck');
    const crank=get('BalanceCrank'),bar=get('BalanceCoupler'),drive=bindBalanceDrive(root);
    assert.equal(neck.parent,yaw);
    assert.equal(bar.parent,yaw);
    assert.equal(crank.parent,pitch);
    assert.equal(get('Turret_CAD').parent,pitch);
    const wheels=file==='robot-2771-three'?['DoglegRoller0','DoglegRoller1','DoglegRoller2']:['LeftRoller','RightRoller'];
    for(const wheel of wheels)assert.equal(get(wheel).parent,get('GunPitch_CAD'));
    for(const [name,side] of [['BalanceUVRight',1],['BalanceUVLeft',-1]]){
      const board=get(name);
      assert.equal(board.parent,pitch);
      assert.ok(board.position.distanceTo(new T.Vector3(.0265,0,side*.0105))<1e-7);
      board.geometry.computeBoundingBox();
      const box=board.geometry.boundingBox.clone().translate(board.position);
      assert.ok(box.min.x>.016&&box.max.x<.037);
      assert.ok(side>0?box.min.z>.010:box.max.z<-.010);
    }
    // Planar skins of the computer bay must not share normals with hole walls.
    const g=get('GunPitch_CAD_1').geometry,{position,normal}=g.attributes;
    let bottom=0;
    for(let i=0;i<g.index.count;i+=3){
      const ids=[0,1,2].map(k=>g.index.getX(i+k));
      if(!ids.every(j=>Math.abs(position.getY(j)+.0414)<1e-6&&position.getZ(j)<-.028&&position.getX(j)<-.019))continue;
      for(const j of ids)assert.ok(Math.abs(normal.getY(j))>.99,file+' bay floor');
      bottom++;
    }
    assert.ok(bottom>20);
    const lug=new T.Vector3(.01550131,-.04542807,0);
    for(const angle of [-.31,0,.48,-.12]){
      yaw.rotation.y=angle*2;pitch.rotation.z=angle;drive(angle);root.updateMatrixWorld(true);
      const end=bar.localToWorld(new T.Vector3(-.095,-.0054,0));
      assert.ok(end.distanceTo(crank.localToWorld(lug.clone()))<1e-7);
      assert.ok(bar.getWorldPosition(new T.Vector3()).distanceTo(yaw.localToWorld(pitch.position.clone().add(lug)))<1e-7);
    }
  }
});
