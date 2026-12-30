const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {MeshBVH}=require('three-mesh-bvh');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {bindHeavyConcept,previewHeavy,heavyUnit}=require('../frontend/src/heavyConcept.ts');
const {models,builtin_skins}=require('../player/catalog.json')['drive/models'];
const list=[...new Set([...Object.values(models),...builtin_skins].filter(m=>m.role!=='aerial').map(m=>m.asset))];
const up=new T.Vector3(0,1,0);
const local=(link,x,y,z)=>link.localToWorld(new T.Vector3(x,y,z));
const level=o=>assert.ok(new T.Vector3(0,1,0).transformDirection(o.matrixWorld).distanceTo(up)<1e-5,o.parent.name);
for(const url of list)test('UW01 mounting and cable '+url,async()=>{
  const data=readFileSync(path.join(__dirname,'../frontend/public',url));
  const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
  const root=cloneForTeam(prepareRobotScene(scene,url,!!animations.length),'red');
  const get=n=>root.getObjectByName(n);
  root.updateMatrixWorld(true);
  const uw=get('UW01'),native=get('AntennaCarrier');
  if(url==='/assets/rm27/Taurus3National.glb'||url==='/assets/rm27/Taurus7.glb'){
    const cad=require('../frontend/src/uw01Cad.json');
    assert.ok(uw.isMesh);
    assert.equal(uw.geometry.index.count,cad.idx.length);
    assert.deepEqual(uw.geometry.attributes.position.array,Float32Array.from(cad.pos,v=>v/100000));
    assert.equal(uw.parent,get('AftBay'));
    assert.ok(uw.position.distanceTo(new T.Vector3(-.147,.030,.146))<1e-6);
    assert.equal(get('UW01Cable').parent,uw.parent);
    assert.ok(!get('UW01Rack'));
    const box=new T.Box3().setFromObject(uw,true);
    assert.ok(Math.abs(box.max.y-.2455)<1e-6);
    const plate=new MeshBVH(get('AftBay_Frame').geometry.clone());
    const seat=plate.raycastFirst(new T.Ray(uw.position.clone().addScaledVector(up,.01),up.clone().negate()),T.DoubleSide);
    assert.ok(seat&&seat.point.distanceTo(uw.position)<1e-6);
    for(const part of [uw,get('UW01Cable')]){
      const tree=new MeshBVH(part.geometry.clone());
      for(const name of ['LightBarHousing','LightBarMain']){
        const lamp=get(name),geometry=lamp.geometry.clone();
        if(!geometry.index)geometry.setIndex(Array.from({length:geometry.attributes.position.count},(_,i)=>i));
        assert.ok(!tree.intersectsGeometry(geometry,part.matrixWorld.clone().invert().multiply(lamp.matrixWorld)),name);
      }
    }

  }
  assert.ok(get('UW01Cable')?.isMesh);
  assert.equal(root.getObjectsByProperty('name','UW01').length,native?0:1);
  if(native)return;
  level(uw);
  assert.ok(Math.abs(new T.Box3().setFromObject(uw,true).getSize(new T.Vector3()).y-.0335)<1e-6);
  if(get('BalanceNeck')){
    const rack=get('UW01Rack'),p=rack.geometry.attributes.position,c=rack.geometry.attributes.color;
    const centers=[[-130.42,8],[-83.32,-2],[-66.81,-52],[-23.5,-104],[-11.34,-47.08],[21.29,-60.81],[23.5,-104]];
    for(const [x,y] of centers){
      const z=[];
      for(let i=0;i<p.count;i++)if(c.getX(i)>.4&&Math.hypot(p.getX(i)*1000-x,p.getY(i)*1000-y)<3.1)z.push(p.getZ(i));
      assert.ok(Math.abs(Math.max(...z)-Math.min(...z)-.020)<1e-6);
    }
  }
  if(get('UW01Follower')){
    const rig=bindHeavyConcept(root,heavyUnit()),rod=get('UW01Follower'),end=get('UW01Coupler');
    for(const t of [0,2,4,6,9,12,13,20,22,24,8,0]){
      previewHeavy(rig,t,true);
      root.updateMatrixWorld(true);
      level(uw);
      const receiver=rig.yaw.worldToLocal(uw.getWorldPosition(new T.Vector3()));
      const elbow=rig.yaw.worldToLocal(end.getWorldPosition(new T.Vector3()));
      assert.ok(Math.abs(receiver.x-elbow.x+.116)<1e-6,'UW01 must stay aft of the elbow');
      assert.ok(local(rod,.3,0,.194).distanceTo(local(end,.043,.006,.194))<1e-6);
    }
  }
  if(!Object.values(models).find(m=>m.asset===url)?.transform_allowed)return;
  const fold=bindFoldingOmni(root),grille=get('RearGrille_Frame');
  const body=new MeshBVH(uw.geometry.clone(),{indirect:true});
  if(grille)grille.geometry.boundsTree=new MeshBVH(grille.geometry,{indirect:true});
  for(let i=0;i<=60;i++){
    get('Turret').rotation.y=0;get('GunPitch').rotation.z=0;fold(i/60);root.updateMatrixWorld(true);
    level(uw);
    if(grille)assert.ok(!body.intersectsGeometry(grille.geometry,uw.matrixWorld.clone().invert().multiply(grille.matrixWorld)));
    const vt=get('VT03')||get('VT03Inverted')||get('VT03Upright');
    const housing=new T.Box3(new T.Vector3(-.02275,0,-.02275),new T.Vector3(.02275,.0335,.02275)).applyMatrix4(uw.matrixWorld);
    const video=new T.Box3().setFromObject(vt,true);
    const closest=video.clampPoint(housing.getCenter(new T.Vector3()),new T.Vector3());
    assert.ok(housing.distanceToPoint(closest)>=.150,'VT03 clearance at '+i);
  }
  assert.ok(new T.Box3().setFromObject(uw,true).max.y<.25);
});
