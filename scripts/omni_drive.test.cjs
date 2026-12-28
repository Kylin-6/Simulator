const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {Vector3,Matrix4,Raycaster}=require('three');
const {MeshBVH}=require('three-mesh-bvh');
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {bindFoldingOmni,bindOmniInspection,omniGuide,omniFeedAngle,OMNI_CAD}=require('../frontend/src/rmCad.ts');
const model=require('../player/catalog.json')['drive/models'].models[2733];
async function load(){
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',OMNI_CAD));
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const get=name=>{const o=scene.getObjectByName(name);assert.ok(o,name);return o;};
  const arm=get('FoldArm'),pitch=get('GunPitch'),yaw=get('Turret'),fold=bindFoldingOmni(scene);
  return {scene,get,arm,pitch,yaw,fold};
}
const v=()=>new Vector3();
function surfaces(get,names){
  const list=[];
  for(const name of names)get(name).traverse(o=>{
    if(o.isMesh){
      const geom=o.geometry.clone();
      geom.computeBoundingBox();
      list.push({name,o,box:geom.boundingBox,bvh:new MeshBVH(geom),xf:new Matrix4()});
    }
  });
  return list;
}

test('2733 indexing, inspection and return to the assembled robot',async()=>{
  const {scene,get,arm,pitch,fold,yaw}=await load();
  const view=bindOmniInspection(scene),rotor=get('OmniFeedRotor');
  const before=rotor.position.clone();
  assert.equal(rotor.parent,yaw);
  assert.equal(get('OmniFeedStand').parent,yaw);
  assert.equal(get('OmniYawInput').parent,get('Chassis'));
  assert.equal(get('OmniYawOutput').parent,yaw);
  assert.equal(get('GunPitch_CAD').parent,pitch);
  assert.equal(pitch.parent,arm);
  assert.ok(Math.abs(omniFeedAngle(9)-2*Math.PI)<1e-10);
  for(const phase of [0,.35,.95,.11,0]){
    view(true,false,phase);
    assert.ok(get('OmniInspectionRounds').visible);
    assert.ok(!get('Chassis_CAD').visible&&!get('OmniFeedHousing').visible);
    assert.ok(Math.abs(rotor.rotation.y-2*Math.PI*phase)<1e-9);
    assert.ok(rotor.position.equals(before));
    yaw.rotation.y=phase*3;fold(phase);
    assert.equal(get('OmniYawInput').rotation.y,yaw.rotation.y);
    view(false,true,phase);
    assert.ok(get('Chassis_CAD').visible&&get('OmniFeedHousing').visible);
    assert.ok(!get('OmniInspectionRounds').visible);
    assert.equal(rotor.rotation.y,omniFeedAngle(phase*4));
  }
});


test('2733 VT03 and adjacent CS016UC have separate unobstructed windows throughout folding',async()=>{
  const {scene,get,pitch,fold}=await load();
  const head=get('GunPitch_CAD'),ray=new Raycaster();
  for(const q of [...model.pitch_limits_rad,0])for(const t of [0,.5,1]){
    pitch.rotation.z=q;fold(t);scene.updateMatrixWorld(true);
    for(const [y,z,x] of [[32.6504,-.99934,149.5365],[33,-65,140.025],[33,-57,139.9],[33,-73,139.9]]){
      ray.set(head.localToWorld(v().set(200,y,z).multiplyScalar(.001)),v().set(-1,0,0).transformDirection(head.matrixWorld));
      const hit=ray.intersectObject(scene)[0];
      assert.ok(hit&&Math.abs(200-hit.distance*1000-x)<.015,[q,t,z,hit?.object.name].join());
    }
  }
});

test('2733 round centres clear both elbows and cross the actual pitch bores',async()=>{
  const {scene,get,arm,pitch,fold}=await load();
  const guide=omniGuide(pitch.position.y);
  const solids=surfaces(get,['OmniFeedStand','FoldArm_CAD','GunPitch_CAD']);
  const p=v(),q=v(),min=.0084;
  for(const t of [0,.35,.7,1,.15]){
    pitch.rotation.z=.25*(1-t);fold(t);scene.updateMatrixWorld(true);
    for(const {o,bvh,xf} of solids){
      xf.copy(o.matrixWorld).invert().multiply(arm.matrixWorld);
      for(let i=0;i<=420;i++){
        const s=i/420*guide.length;
        guide.point(s,p);
        if(s+guide.step<=guide.length)assert.ok(guide.point(s+guide.step,q).distanceTo(p)>=2*min-1e-7);
        const hit=bvh.closestPointToPoint(p.applyMatrix4(xf),{},0,min);
        assert.ok(!hit||hit.distance>=min,o.name+' '+s+' '+hit?.distance);
      }
    }
  }
});

test('2733 pitch leaves the lower pair untouched and preserves pending uploads',async()=>{
  const {get,pitch,fold}=await load();
  const {position,normal}=get('OmniLinkHarness').geometry.attributes;
  fold(0);
  const split=2*37*8*3,lower=position.array.slice(0,split);
  for(const attr of [position,normal])attr.clearUpdateRanges();
  pitch.rotation.z=.1;fold(0);
  assert.deepEqual(position.array.subarray(0,split),lower);
  for(const attr of [position,normal]){
    assert.deepEqual(attr.updateRanges,[{start:split,count:attr.array.length-split}]);
  }
  fold(.2);
  for(const attr of [position,normal]){
    assert.deepEqual(attr.updateRanges,[{start:0,count:attr.array.length}]);
  }
});

test('2733 cable lengths, clearance and repeatability through the full pitch and fold ranges',async()=>{
  const {scene,get,arm,pitch,fold}=await load();
  const pos=get('OmniLinkHarness').geometry.attributes.position;
  const solids=surfaces(get,['Turret_CAD','OmniFeedStand','FoldArm_CAD','GunPitch_CAD','PitchCrank_CAD','PitchCoupler_CAD',
    'Chassis_CAD','AntennaCarrier_CAD','AntennaLink_CAD','OmniFeedHousing','OmniFeedRotor']);
  const lengths=[.135,.135,.126,.126,.121,.121];
  assert.equal(pos.count,lengths.length*37*8);
  const upper=get('OmniCrossHarness'),lower=get('OmniBaseHarness');
  assert.equal(upper.parent,arm);
  assert.equal(lower.parent,get('Turret'));
  const bridges=[upper,lower].map(mesh=>{
    const g=mesh.geometry.clone();
    g.computeBoundingBox();
    assert.ok(g.boundingBox.min.z<-.08&&g.boundingBox.max.z>.07,mesh.name);
    g.boundsTree=new MeshBVH(g);
    return {mesh,g};
  });
  const relative=new Matrix4();
  const pitched=new Set(['GunPitch_CAD','PitchCrank_CAD','PitchCoupler_CAD']);
  const p=v(),q=v(),last=v(),[low,high]=model.pitch_limits_rad;
  fold(0);const neutral=pos.array.slice();
  for(let i=0;i<=8;i++)for(let j=0;j<=24;j++){
    pitch.rotation.z=low+(high-low)*i/8;
    fold(j/24);scene.updateMatrixWorld(true);
    for(const {xf,o} of solids)xf.copy(o.matrixWorld).invert().multiply(arm.matrixWorld);
    for(const {mesh,g} of bridges){
      for(const {name,o,bvh} of solids){
        // All other surfaces repeat the same relative pose at every pitch.
        if(i>0&&!pitched.has(name))continue;
        // End blocks and clips seat on these two supports.
        if(name===(mesh===upper?'FoldArm_CAD':'OmniFeedStand'))continue;
        relative.copy(o.matrixWorld).invert().multiply(mesh.matrixWorld);
        assert.ok(!bvh.intersectsGeometry(g,relative),mesh.name+' '+[name,i,j]);
      }
    }
    relative.copy(upper.matrixWorld).invert().multiply(lower.matrixWorld);
    assert.ok(!bridges[0].g.boundsTree.intersectsGeometry(bridges[1].g,relative));
    for(let cable=0;cable<lengths.length;cable++){
      let length=0;
      for(let k=0;k<=36;k++){
        const id=(cable*37+k)*8;
        p.fromBufferAttribute(pos,id).add(q.fromBufferAttribute(pos,id+4)).multiplyScalar(.5);
        if(k)length+=p.distanceTo(last);
        last.copy(p);
        if(k<2||k>34)continue; // terminal contact
        const radius=p.distanceTo(q);
        for(const {bvh,box,xf,o} of solids){
          q.copy(p).applyMatrix4(xf);
          if(box.distanceToPoint(q)>radius)continue;
          const hit=bvh.closestPointToPoint(q,{},0,radius);
          assert.ok(!hit||hit.distance>=radius,o.name+' '+[i,j,cable,k]);
        }
      }
      assert.ok(Math.abs(length-lengths[cable])<.00002);
    }
  }
  pitch.rotation.z=0;fold(0);assert.deepEqual(pos.array,neutral);
});
