const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {MeshBVH}=require('three-mesh-bvh');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {bindLauncherRollers}=require('../frontend/src/robotRig.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');

test('A234 display keeps both tyres clear, the belt engaged and the feed joints seated',async()=>{
  const url=require('../player/catalog.json')['drive/models'].models[2773].asset;
  const bytes=readFileSync(join(__dirname,'../frontend/public',url));
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const root=cloneForTeam(prepareRobotScene(scene,url,false),'red');
  const get=name=>{const node=root.getObjectByName(name);assert.ok(node,name);return node;};
  const major=get('Turret'),minor=get('SmallYaw'),pitch=get('GunPitch'),arm=get('FoldArm');
  const drive=get('A234YawDrive'),marks=get('A234BeltMarks'),fold=bindFoldingOmni(root);
  assert.equal(get('A234Carrier').parent,major);
  assert.equal(get('A234YawBelt').parent,major);
  assert.equal(get('A234YawOutput').parent,minor);
  assert.ok(Math.abs(drive.position.y-get('A234YawOutput').position.y-minor.position.y)<1e-8);
  const lower=get('A234FeedLower'),middle=get('A234FeedRiser'),upper=get('A234FeedUpper');
  const loom=get('A234TrimLoom');
  assert.equal(get('A234DeckLoom').parent,major);
  assert.equal(get('A234ArmLoom').parent,arm);
  assert.equal(get('A234HeadLoom').parent,pitch);
  const other=loom.clone();
  // A conduit ring has eight distinct vertices and a duplicate UV seam.
  const centre=row=>{
    const p=loom.position.clone().set(0,0,0),vertex=p.clone();
    for(let j=0;j<8;j++)p.add(loom.getVertexPosition(row*9+j,vertex));
    return loom.localToWorld(p.multiplyScalar(1/8));
  };
  const point=(obj,y,z)=>obj.localToWorld(obj.position.clone().set(0,y,z));
  for(let i=0;i<=120;i++){
    const phase=i*Math.PI/60;
    major.rotation.y=Math.PI/2*Math.sin(phase);
    pitch.rotation.z=0;
    fold((1-Math.cos(phase))/2);
    root.updateMatrixWorld(true);
    assert.equal(drive.rotation.y,minor.rotation.y);
    assert.ok(centre(0).distanceTo(major.localToWorld(major.position.clone().set(-.0448,.106,.070)))<1e-7);
    assert.ok(centre(68).distanceTo(point(arm,0,.054))<.00025);
    assert.deepEqual(other.morphTargetInfluences,[0,0]);
    assert.ok(Math.abs(marks.position.length()-.04125*Math.abs(minor.rotation.y))<1e-8);
    assert.ok(point(lower,arm.position.y,-.0598).distanceTo(point(middle,0,-.0598))<1e-8);
    assert.ok(point(middle,pitch.position.y,-.0512).distanceTo(point(upper,0,-.0512))<1e-8);
  }

  const tree=g=>new MeshBVH(g.clone(),{indirect:true});
  const fixed=['GunPitch_Carbon','GunPitch_Purple','GunPitch_MachinedAlloy','A234WheelGuards','Launcher3508Motors','A234HeadLoom']
    .map(get).map(m=>[m,tree(m.geometry)]);
  const spin=bindLauncherRollers(root);
  const tyres=['LeftRoller','RightRoller'].map(get).map(m=>{
    // Sweep both annular faces and both walls of the 60 × 46 × 21 mm tyre.
    const g=m.geometry.clone();
    const p=g.attributes.position;
    const tyre=Array.from(g.index.array).filter(i=>Math.hypot(p.getX(i),p.getZ(i))>.022);
    assert.equal(tyre.length,48*8*3);
    g.setIndex(tyre);
    return [m,tree(g)];
  });
  for(let i=0;i<32;i++){
    spin(i*2*Math.PI/32);
    pitch.updateWorldMatrix(true,true);
    for(const [w,a] of tyres)for(const [m,b] of fixed){
      const matrix=w.matrixWorld.clone().invert().multiply(m.matrixWorld);
      assert.equal(a.bvhcast(b,matrix,{intersectsTriangles:(u,v)=>u.intersectsTriangle(v)}),false,w.name+' / '+m.name);
    }
  }
  const carrier=tree(get('A234Carrier').geometry);
  for(const name of ['LightBarMain','LightBarAux']){
    const lamp=get(name);
    const matrix=get('A234Carrier').matrixWorld.clone().invert().multiply(lamp.matrixWorld);
    assert.equal(carrier.bvhcast(tree(lamp.geometry),matrix,{intersectsTriangles:(a,b)=>a.intersectsTriangle(b)}),false,name);
  }
});
