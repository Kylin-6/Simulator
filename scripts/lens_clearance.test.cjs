const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {bindLensClearance}=require('../frontend/src/lensClearance.ts');
const {bindGroundOptics,rideLens}=require('../frontend/src/groundOptics.ts');
const {bindFoldingOmni}=require('../frontend/src/foldingOmni.ts');
const {terrainHeight}=require('../frontend/src/terrain.ts');
const {STEP_FIELD}=require('../frontend/src/robotLod.ts');
const {maps,robot_designs}=require('../config/rules.json');
const court={...maps.rmuc2027,...require('../config/player_terrain_2027.json')};
const v=(...p)=>new T.Vector3(...p);
const radius=(near,aspect)=>near*Math.hypot(1,Math.tan(32*Math.PI/180)*Math.hypot(1,aspect));
async function load(url){
  const loader=new GLTFLoader();
  loader.register(()=>({name:'geometryOnly',loadTexture:async()=>new T.Texture()}));
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
  return (await loader.parseAsync(Uint8Array.from(bytes).buffer,'')).scene;
}
function box(w,h,d,x,y,z,rotation=0){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({name:'MeasuredKerb'}));
  mesh.position.set(x,y,z);mesh.rotation.y=rotation;
  return mesh;
}

test('corners clear a grazing wall without moving a free lens or changing open-field depth',()=>{
  const guard=bindLensClearance(box(4,1,.02,0,.5,-.01),8,8);
  for(const aspect of [4/3,16/9,21/9,32/9]){
    const base=v(0,0,.32),eye=v(.1,.22,.028),raw=eye.clone();
    const near=guard(base,eye,64,aspect,.1);
    assert.ok(eye.equals(raw));
    assert.ok(near<.1&&near>0&&radius(near,aspect)<eye.z);
    for(const z of [.003,.001,0,-.001,-.024]){
      const fixed=v(.1,.22,z),n=guard(base,fixed,64,aspect,.1);
      assert.ok(fixed.equals(v(.1,.22,z)));
      if(z>0)assert.ok(n>0&&radius(n,aspect)<z);
      else assert.ok(n>0&&n<.001);
    }
    const open=v(.2,.47,2);
    assert.equal(guard(base,open,64,aspect,.1),.1);
    assert.ok(open.equals(v(.2,.47,2)));
    assert.equal(guard(base,open,64,aspect,.01),.01);
  }
});

test('a rotating mount stays rigid and sees the entry side of a thin angled wall',()=>{
  const angle=.73,normal=v(0,0,1).applyAxisAngle(v(0,1,0),angle);
  const wall=box(4,2,.004,0,.5,0,angle),guard=bindLensClearance(wall,8,8);
  for(const side of [-1,1])for(const aspect of [1.6,2.4]){
    const base=normal.clone().multiplyScalar(.2*side);
    for(let i=0;i<=180;i++){
      const eye=base.clone().add(v(.42,.29,0).applyAxisAngle(v(0,1,0),i*Math.PI/90));
      const raw=eye.clone(),near=guard(base,eye,64,aspect,.1);
      assert.ok(eye.equals(raw));
      const gap=side*eye.dot(normal)-.002;
      const offset=v().fromBufferAttribute(wall.geometry.attributes.lensProjection,0);
      if(gap<=0)assert.ok(near>0&&gap-side*offset.dot(normal)>radius(near,aspect));
      else if(gap>.001)assert.ok(near>0&&radius(near,aspect)<gap);
    }
  }
});

test('both teams can pass below, beside and above actual STEP roofs without crossing them',async()=>{
  const field=await load(STEP_FIELD);
  const guard=bindLensClearance(field,court.width,court.height);
  for(const s of [1,-1])for(const [x,y,dx,dz] of [[9.31,12.72,1,0],[14.92,13.46,0,1],[13.97,14.43,0,1]]){
    const base=v(s*(x-court.width/2),terrainHeight(court,x,y),s*(y-court.height/2));
    const pivot=base.clone().add(v(0,.125,0));
    const surfaces=dir=>new T.Raycaster(pivot,dir,0,1).intersectObject(field,true);
    const [bottom,top]=surfaces(v(0,1,0));
    assert.ok(top.point.y>bottom.point.y);
    const eye=base.clone().setY(top.point.y+.03);
    const near=guard(base,eye,64,16/9,.1);
    assert.ok(near>0&&near<.001);
    assert.equal(eye.y,top.point.y+.03);
    const above=base.clone().setY(top.point.y),up=above.clone().add(v(.01,.21,0)),raw=up.clone();
    assert.ok(guard(above,up,64,16/9,.1)>0);
    assert.ok(up.equals(raw));
    for(const side of [-1,1]){
      const axis=v(dx*side,0,dz*side),wall=surfaces(axis)[0];
      const close=pivot.clone().addScaledVector(axis,wall.distance+.045);
      const n=guard(base,close,64,21/9,.1);
      assert.ok(n>0&&n<.001);
      assert.ok(Math.abs(close.distanceTo(wall.point)-.045)<1e-6);
    }
  }
});

test('folding in the near tunnel always uses the model pose and restores visibility when clear',async()=>{
  const field=await load(STEP_FIELD),guard=bindLensClearance(field,court.width,court.height);
  for(const slot of [2734,2776]){
    const root=new T.Group(),asset=await load(robot_designs[slot].asset);
    root.add(asset);
    const lens=bindGroundOptics(asset),fold=bindFoldingOmni(asset);
    const cam=new T.PerspectiveCamera(64,16/9,.1,160);
    root.position.set(14.92-court.width/2,terrainHeight(court,14.92,13.46),13.46-court.height/2);
    let clipped=0,clear=0;
    for(let i=0;i<=100;i++){
      asset.getObjectByName('Turret').rotation.y=0;
      asset.getObjectByName('GunPitch').rotation.z=0;
      fold(1-Math.abs(i-50)/50);
      const pose=lens.sample({},0,0);
      assert.ok(pose.base.equals(root.position));
      rideLens(cam,pose);
      const n=guard(pose.base,cam.position,cam.fov,cam.aspect,.1);
      const above=new T.Raycaster(cam.position,v(0,1,0),0,.5).intersectObject(field,true)[0];
      if(above)assert.ok(above.distance>radius(n,cam.aspect));
      assert.ok(cam.getWorldDirection(v()).distanceTo(pose.forward)<1e-6);
      assert.ok(cam.position.equals(pose.position));
      if(n<.001)clipped++;else clear++;
    }
    assert.ok(clear&&clipped,JSON.stringify({slot,clear,clipped}));
  }
});

test('a grazing roof covers the upper rays only, preserving the original mesh and all open rays',()=>{
  const roof=box(.8,.08,1,0,.29,0),original=roof.geometry;
  const guard=bindLensClearance(roof,8,8),base=v(0,0,0),eye=v(0,.27,0);
  const near=guard(base,eye,64,1.6,.1);
  const {position,lensProjection}=roof.geometry.attributes;
  const projected=new T.Mesh(roof.geometry.clone(),roof.material);
  projected.position.copy(roof.position);
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i).add(v().fromBufferAttribute(lensProjection,i));
    projected.geometry.attributes.position.setXYZ(i,p.x,p.y,p.z);
  }
  projected.updateMatrixWorld();
  const hits=dir=>new T.Raycaster(eye,dir.normalize(),near,2).intersectObject(projected).length;
  assert.ok(hits(v(1,.4,0))>0);
  assert.equal(hits(v(1,-.4,0)),0);
  assert.equal(hits(v(1,0,0)),0);
  assert.deepEqual(position.array,original.attributes.position.array);
  guard.reset();
  assert.ok(lensProjection.array.every(x=>x===0));
  guard.dispose();
  assert.equal(roof.geometry,original);
});

test('a side contact affects only the wall in a batch and clears on the next free pose',()=>{
  const {mergeGeometries}=require('three/examples/jsm/utils/BufferGeometryUtils.js');
  const wall=box(2,1,.02,0,0,0),front=wall.geometry.clone().translate(0,.5,-.01);
  const distant=wall.geometry.clone().translate(0,.5,-2);
  wall.geometry=mergeGeometries([front,distant]);
  const guard=bindLensClearance(wall,8,8),eye=v(0,.25,-.04),base=v(0,0,.22);
  const n=guard(base,eye,64,1.6,.1);
  const {position,lensProjection}=wall.geometry.attributes;
  for(let i=0;i<position.count;i++){
    const shift=v().fromBufferAttribute(lensProjection,i);
    if(i<front.attributes.position.count){
      assert.ok(shift.z<eye.z-radius(n,1.6));
      assert.equal(Math.hypot(shift.x,shift.y),0);
    }else assert.equal(shift.lengthSq(),0);
  }
  assert.ok(eye.equals(v(0,.25,-.04)));
  assert.equal(guard(base,v(0,.25,.3),64,1.6,.1),.1);
  assert.ok(lensProjection.array.every(x=>x===0));
  guard.dispose();
});

test('305 replay tick 2649: a low chassis pivot exits the STEP slope without lifting it',async()=>{
  const field=await load(STEP_FIELD),guard=bindLensClearance(field,court.width,court.height);
  const base=v(3.939992418043108,.3850775505576981,-.030092725372978357);
  const floor=terrainHeight(court,base.x+court.width/2,base.z+court.height/2);
  assert.ok(base.y+.125<floor);
  for(const dx of [-.1,0,.1]){
    const eye=base.clone().add(v(dx,.52,0));
    assert.equal(guard(base,eye,64,1278/464,.01),.01);
    field.traverse(m=>{
      const projection=m.geometry?.attributes.lensProjection;
      if(projection)assert.ok(projection.array.every(x=>x===0));
    });
  }
  guard.dispose();
});
