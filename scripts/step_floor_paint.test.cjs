const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {removeStaticDartStations}=require('../frontend/src/dartStations.ts');
const {bindStepFloorPaint}=require('../frontend/src/fieldSurfaces.ts');
const {batchMeasuredFloor}=require('../frontend/src/matchBatches.ts');
const {fieldParts,readFieldBake}=require('../frontend/src/fieldBake.ts');
const {STEP_FIELD}=require('../frontend/src/robotLod.ts');

test('STEP spawn stripes keep only the printed floor, retaining both base returns and upper pads',async()=>{
  const T=await import('three');
  const loader=new GLTFLoader().register(()=>({name:'geometryOnly',loadTexture:async()=>new T.Texture()}));
  const bytes=readFileSync('frontend/public'+STEP_FIELD);
  const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
  const root=cloneForTeam(scene);
  removeStaticDartStations(root);
  for(const name of ['StepBase_red','StepBase_blue','StepOutpost_red','StepOutpost_blue'])root.getObjectByName(name)?.removeFromParent();
  assert.equal(root.getObjectByName('StepFloor').userData.stepInstance,24852);
  const bake=readFieldBake(readFileSync('frontend/src/fieldBake.bin'));
  const white=root.getObjectByName('CourtChapter4_WhiteFieldPaint').geometry;
  const checks=['RedFieldPaint','BlueFieldPaint'].map(name=>{
    const mesh=root.getObjectByName('CourtChapter4_'+name),source=mesh.geometry;
    const {index,attributes:{position}}=source,kept=[],bars=new Map();
    let upper=0,returns=0;
    for(let i=0;i<index.count;i+=3){
      const tri=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      const height=tri.map(j=>position.getY(j));
      if(Math.max(...height)<.3){
        const z=tri.map(j=>position.getZ(j));
        const centre=Math.round(500*(Math.max(...z)+Math.min(...z)));
        bars.set(centre,(bars.get(centre)||0)+1);
      }else{
        if(Math.min(...height)>.8)upper++;else returns++;
        kept.push(...tri);
      }
    }
    assert.deepEqual([...bars].sort((a,b)=>a[0]-b[0]),[[-200,22],[0,22],[200,22]]);
    assert.deepEqual([upper,returns],[152,4]);
    return {mesh,source,kept,material:mesh.material};
  });
  for(let pass=0;pass<2;pass++){
    const restore=bindStepFloorPaint(root);
    assert.equal(fieldParts(root).key,bake.key);
    const undo=batchMeasuredFloor(root);
    try{
      assert.equal(root.getObjectByName('StepFloor').visible,false);
      assert.equal(root.getObjectByName('MeasuredFloorBatch').geometry.index.count,9915);
      assert.equal(root.getObjectByName('CourtChapter4_WhiteFieldPaint').geometry,white);
      for(const {mesh,source,kept,material} of checks){
        assert.equal(mesh.material,material);
        assert.deepEqual([...mesh.geometry.index.array],kept);
        assert.equal(scene.getObjectByName(mesh.name).geometry,source);
        assert.equal(source.index.count,666);
      }
    }finally{undo();restore();}
    for(const {mesh,source} of checks)assert.equal(mesh.geometry,source);
  }
});

test('paint filtering uses world positions and keeps details between the bars',async()=>{
  const T=await import('three');
  const root=new T.Group();
  const g=new T.BufferGeometry(),m=new T.MeshStandardMaterial({name:'RedFieldPaint'});
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, .1,0,0, 0,0,.01, 0,.18,0, 0,0,.10, .1,0,.10, .1,0,.11,
  ],3));
  g.setIndex([4,5,6, 0,1,2, 0,1,3]);
  const paint=new T.Mesh(g,m),other=new T.Mesh(g,m);
  paint.position.set(-10.25,.2,0);
  root.add(paint,other);
  const undo=bindStepFloorPaint(root);
  assert.deepEqual([...paint.geometry.index.array],[4,5,6,0,1,3]);
  assert.equal(other.geometry,g);
  undo();
  assert.equal(paint.geometry,g);
  g.dispose();m.dispose();
});
