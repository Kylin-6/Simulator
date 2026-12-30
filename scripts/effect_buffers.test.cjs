const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const THREE=require('three');
const deps={three:THREE,'./player/options':{options:{effects:'high'}}};
function load(file,extra=''){
  const source=fs.readFileSync(path.join(__dirname,'../frontend/src',file),'utf8');
  const scope={exports:{},require:id=>deps[id]??require(id),performance};
  vm.runInNewContext(ts.transpileModule(source+extra,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX
  }}).outputText,scope);
  return scope.exports;
}

test('wake shape survives wraparound, tail expiry and high-rate interpolation while ages advance',()=>{
  const {DroneWake}=load('droneWake.ts');
  const wake=new DroneWake('blue'),ribbon=wake.group.children[0];
  const {position,tangentDir,age}=ribbon.geometry.attributes;
  const drone={state:'flying',vx:3,vy:1,vz:0};
  const points=[];
  let moves=0,expired=0,interpolated=0;
  for(let i=0;i<590;i++){
    const now=i/180,point=new THREE.Vector3(3*now,Math.sin(now),-now);
    if(i===480)drone.state='disabled';
    const previous=points.length;
    while(points.length&&now-points.at(-1).time>.64)points.pop();
    const inserted=drone.state==='flying'&&(!points.length||now-points[0].time>=1/72);
    if(inserted)points.unshift({time:now,point});
    points.length=Math.min(48,points.length);
    const version=position.data.version;
    wake.update(drone,point,now,'run');
    assert.equal(ribbon.visible,points.length>1);
    if(!ribbon.visible)continue;
    if(inserted||points.length!==previous){
      assert.equal(position.data.version,version+1);
      if(inserted)moves++;else expired++;
    }else{
      assert.equal(position.data.version,version);interpolated++;
    }
    assert.equal(position.data,tangentDir.data);
    assert.equal(ribbon.geometry.drawRange.count,6*(points.length-1));
    const vector=new THREE.Vector3();
    for(let j=0;j<points.length;j++){
      const direction=new THREE.Vector3().subVectors(points[Math.max(0,j-1)].point,
        points[Math.min(points.length-1,j+1)].point);
      for(const k of [2*j,2*j+1]){
        assert.deepEqual(vector.fromBufferAttribute(position,k).toArray(),points[j].point.toArray().map(Math.fround));
        assert.deepEqual(vector.fromBufferAttribute(tangentDir,k).toArray(),direction.toArray().map(Math.fround));
        assert.equal(age.getX(k),Math.fround((now-points[j].time)/.64));
      }
    }
    const current=age.version;
    wake.update(drone,point,now,'run');
    assert.equal(age.version,current);
  }
  assert.ok(moves>48&&expired>0&&interpolated>48);
  wake.dispose();
});

test('live and rebounding balls keep identity rotation and exact Three.js instance transforms',()=>{
  for(const name of ['types','collisionFlashes','terrain','ricochets','world'])deps['./'+name]=load(name+'.ts');
  const {FxWorld}=load('effects.tsx','\nexport {FxWorld};');
  const fx=new FxWorld(),balls=new THREE.InstancedMesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial(),320);
  const court={width:28,height:15,obstacles:[],terrain:[]};
  const frame={court,robots:[],projectiles:[],dt:.05};
  const dummy=new THREE.Object3D(),expected=new Float32Array(320*16);
  const rebound={x:10,y:7,z:.61,vx:2,vy:-.5,vz:.8,radius:.0084,age:.04};
  fx.rebounds.count=1;
  Object.assign(fx.rebounds.slots[0],rebound);
  for(const n of [0,1,320,5,0,319]){
    frame.projectiles=Array.from({length:n},(_,i)=>({
      x:i*.07,y:i*.01,z:.62,vx:22,vy:.3,vz:.8,id:i,radius:i%2?.02125:.0084,role:i%2?'heavy':'infantry'
    }));
    fx.tracers({frame,previous:null},1,balls);
    fx.sparks.commit();fx.glow.commit();
    const ordered=[...frame.projectiles,rebound].slice(0,320);
    assert.equal(balls.count,ordered.length);
    assert.equal(balls.instanceMatrix.updateRanges[0].count,ordered.length*16);
    ordered.forEach((p,i)=>{
      dummy.position.set(p.x-court.width/2,p.z,p.y-court.height/2);
      dummy.scale.setScalar(p.radius);dummy.updateMatrix();dummy.matrix.toArray(expected,i*16);
    });
    assert.deepEqual(balls.instanceMatrix.array.subarray(0,balls.count*16),expected.subarray(0,balls.count*16));
  }
});
