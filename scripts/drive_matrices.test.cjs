const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const deps={three:T};
function load(name){
  const scope={exports:{},Uint16Array,require:id=>deps[id]??require(id)};
  const source=fs.readFileSync(path.join(__dirname,'../frontend/src',name+'.ts'),'utf8');
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText,scope);
  return deps['./'+name]=scope.exports;
}
const {batchMobileHardware,batchMatchJoints}=load('matchBatches');
const {bindDriveMatrices}=load('driveMatrices');

function compare(node,parent=new T.Matrix4()){
  const local=node.matrixAutoUpdate?new T.Matrix4().compose(node.position,node.quaternion,node.scale):node.matrix;
  const world=node.matrixWorldAutoUpdate?parent.clone().multiply(local):node.matrixWorld;
  assert.ok(node.matrix.equals(local),node.name+' local');
  assert.ok(node.matrixWorld.equals(world),node.name+' world');
  for(const child of node.children)compare(child,world);
}

test('a moving chassis updates its descendants once, without recomposing unchanged mounts',()=>{
  const scene=new T.Scene(),chassis=new T.Group(),sensor=new T.Mesh(),mount=new T.Mesh();
  scene.add(chassis);chassis.add(sensor,mount);sensor.position.z=.7;
  const cleanup=batchMobileHardware(scene,new T.Frustum(),new Set());
  const original=scene.updateMatrixWorld,restore=bindDriveMatrices(scene);
  let composes=0,products=0;
  sensor.matrix.compose=function(...args){composes++;return T.Matrix4.prototype.compose.apply(this,args)};
  sensor.matrixWorld.multiplyMatrices=function(...args){products++;return T.Matrix4.prototype.multiplyMatrices.apply(this,args)};
  scene.updateMatrixWorld();
  composes=products=0;
  for(let i=0;i<10;i++)scene.updateMatrixWorld();
  assert.equal(composes,0);assert.equal(products,0);
  chassis.rotation.x=.15;
  scene.updateMatrixWorld();compare(scene);
  assert.equal(composes,0);assert.equal(products,1);
  chassis.position.y=.4;chassis.scale.x=-.7;
  mount.position.x=.0000000001;
  scene.updateMatrixWorld();compare(scene);
  assert.equal(composes,0);assert.equal(products,2);
  assert.equal(mount.updateMatrixWorld,T.Object3D.prototype.updateMatrixWorld);
  sensor.position.z=.701;
  scene.updateMatrixWorld();compare(scene);
  assert.equal(composes,1);assert.equal(products,3);
  restore();cleanup();
  assert.equal(scene.updateMatrixWorld,original);
});

test('explicit camera queries, hidden poses and a jump back to the previous pose all stay exact',()=>{
  const scene=new T.Scene(),turret=new T.Group(),barrel=new T.Group(),eye=new T.Group(),wheel=new T.Mesh();
  scene.add(turret,wheel);turret.add(barrel);barrel.add(eye);
  eye.position.x=.02;barrel.position.y=1;
  const cleanup=batchMobileHardware(scene,new T.Frustum(),new Set());
  const restore=bindDriveMatrices(scene);
  scene.updateMatrixWorld();
  const point=new T.Vector3();
  for(let i=0;i<60;i++){
    scene.position.y=i*.1;
    turret.visible=i%3===0;
    turret.rotation.y=Math.sin(i);
    barrel.position.y+=.004;
    eye.getWorldPosition(point);
    barrel.position.y-=.004;
    scene.updateMatrixWorld();compare(scene);
    if(i===30){
      turret.position.x=2;
      eye.getWorldPosition(point);
      turret.position.x=0;
      scene.updateMatrixWorld();compare(scene);
    }
  }
  scene.position.set(0,0,0);turret.rotation.set(0,0,0);
  scene.updateMatrixWorld(true);compare(scene);
  scene.updateMatrixWorld();compare(scene);
  restore();cleanup();
});

test('attachments, camera-mode remount and custom subtree callbacks preserve native order',()=>{
  const scene=new T.Scene(),base=new T.Group(),rack=new T.Group(),part=new T.Mesh(),alt=new T.Group();
  scene.add(base,rack,alt);base.add(part);
  base.position.y=1;alt.position.y=5;
  const seen=[];
  rack.updateMatrixWorld=function(force){
    seen.push(part.matrixWorld.elements[13]);
    T.Group.prototype.updateMatrixWorld.call(this,force);
  };
  const standard=scene.updateMatrixWorld;
  for(let round=0;round<3;round++){
    const restore=bindDriveMatrices(scene);
    seen.length=0;
    base.add(part);
    scene.updateMatrixWorld();scene.updateMatrixWorld();
    base.position.y+=.5;scene.updateMatrixWorld();
    assert.deepEqual(seen,[1,1,1.5]);
    base.position.y=1;
    alt.add(part);scene.updateMatrixWorld();compare(scene);
    // The rack is visited before alt, so through this callback the new
    // parent takes effect only after the first render of the new layout.
    scene.updateMatrixWorld();
    assert.deepEqual(seen,[1,1,1.5,1.5,5]);
    const added=new T.Group();added.position.x=4;alt.add(added);
    scene.updateMatrixWorld();compare(scene);
    added.removeFromParent();
    scene.updateMatrixWorld();compare(scene);
    restore();
    assert.equal(scene.updateMatrixWorld,standard);
  }
});

test('manual matrices and replacing an update method keep child transforms and callbacks live',()=>{
  const scene=new T.Scene(),hub=new T.Group(),lamp=new T.Mesh();
  hub.add(lamp);scene.add(hub);
  const restore=bindDriveMatrices(scene);
  scene.updateMatrixWorld();scene.updateMatrixWorld();
  hub.matrixAutoUpdate=false;
  hub.matrix.makeTranslation(1,2,3);
  scene.updateMatrixWorld();compare(scene);
  hub.matrix.makeRotationY(.2);scene.updateMatrixWorld();compare(scene);
  hub.matrixAutoUpdate=true;
  hub.position.x=12;
  scene.updateMatrixWorld();compare(scene);
  const second=new T.Group();scene.add(second);
  scene.updateMatrixWorld();
  let runs=0;
  second.add(lamp);scene.updateMatrixWorld();
  second.updateMatrixWorld=function(force){runs++;this.rotation.y+=.1;T.Object3D.prototype.updateMatrixWorld.call(this,force);};
  lamp.position.y=1;
  scene.updateMatrixWorld();compare(scene);
  scene.updateMatrixWorld();compare(scene);
  scene.updateMatrixWorld();compare(scene);
  assert.equal(runs,3);
  lamp.matrixWorldAutoUpdate=false;lamp.matrixWorld.makeTranslation(-1,-2,4);
  scene.updateMatrixWorld();compare(scene);
  restore();
});

test('joint and hardware masks still reflect visibility, restored mounts and light-only casters',()=>{
  const scene=new T.Scene(),frame=new T.Group(),lens=new T.Frustum();
  const body=new T.MeshStandardMaterial({name:'RobotMatteGraphite',vertexColors:true});
  body.customProgramCacheKey=()=>'rm27-cad-finish';
  const led=new T.MeshStandardMaterial({name:'TeamGlow'});
  scene.add(frame);
  for(let i=0;i<4;i++){
    const carrier=new T.Group();
    carrier.position.set(i,0,-3);
    frame.add(carrier);
    const metal=new T.PlaneGeometry(.1,.1);
    metal.deleteAttribute('uv');
    metal.setAttribute('color',new T.BufferAttribute(new Uint16Array(16),4,true));
    const joint=new T.Mesh(metal,body),lamp=new T.Mesh(new T.PlaneGeometry(.1,.1),led);
    joint.castShadow=lamp.castShadow=true;joint.receiveShadow=lamp.receiveShadow=true;
    carrier.add(joint,lamp);
  }
  const unjoint=batchMatchJoints(frame,false,lens);
  const unbatch=batchMobileHardware(scene,lens,new Set(),true);
  const restore=bindDriveMatrices(scene);
  const joints=scene.getObjectByName('JointBatch'),hardware=scene.getObjectByName('MobileHardware');
  for(let i=0;i<8;i++){
    const mount=frame.children[1];
    mount.visible=i%3!==1;
    mount.position.y=.02*i;
    frame.position.y=.01*i;
    const right=i%2===0?1.5:5;
    lens.setFromProjectionMatrix(new T.Matrix4().makeOrthographic(-1,right,1,-1,.1,10));
    scene.updateMatrixWorld();
    for(const mesh of [joints,hardware]){
      const shown=mount.visible?0:1;
      const count=(right===5?4:2)-shown;
      assert.equal(mesh.geometry.drawRange.count,count*6);
      mesh.onBeforeShadow();
      assert.equal(mesh.geometry.drawRange.count,(4-shown)*6);
      mesh.onAfterShadow();
      assert.equal(mesh.geometry.drawRange.count,count*6);
    }
  }
  restore();unbatch();unjoint();
});
