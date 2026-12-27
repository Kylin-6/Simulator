const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const THREE=require('three');
const deps={three:THREE};
function load(name,append=''){
  const scope={exports:{},require:id=>deps[id]??require(id),performance};
  const source=fs.readFileSync(path.join(__dirname,'../frontend/src',name),'utf8');
  vm.runInNewContext(ts.transpileModule(source+append,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
  }}).outputText,scope);
  return scope.exports;
}
for(const name of ['player/options','fieldOcclusion','terrain','world','mobile/device','robotSignals'])deps['./'+name]=load(name+'.ts');
const {fieldRelief}=deps['./fieldOcclusion'];
const {setFieldSurface}=load('fieldSurfaces.ts');
const {fieldLighting}=load('courtLighting.tsx');

test('the shipped field, manifest and game rules all select the same STEP model',()=>{
  const assets=path.join(__dirname,'../frontend/public/assets');
  const file='map-rmuc2027-terrain.glb';
  const maps=files=>files.filter(f=>f.startsWith('map-')&&f.endsWith('.glb'));
  assert.deepEqual(maps(fs.readdirSync(assets)),[file]);
  assert.deepEqual(maps(require('../frontend/public/assets/manifest.json').assets),[file]);
  for(const court of Object.values(require('../config/rules.json').maps)){
    assert.equal(court.asset,'/assets/'+file);
  }
  const bytes=fs.readFileSync(path.join(assets,file));
  const glb=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  for(const name of ['StepFloor','StepSideFaces','CADGantry19A','StepBase_red','StepBase_blue']){
    assert.ok(glb.nodes.some(n=>n.name===name),name);
  }
});

test('relief follows the sloped floor and the top of transformed fixed solids only',()=>{
  const root=new THREE.Group(),bank=new THREE.Group();
  root.add(bank);
  const slope=new THREE.PlaneGeometry(4,2).rotateX(-Math.PI/2),p=slope.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,.2+p.getX(i)*.05);
  root.add(new THREE.Mesh(slope,new THREE.MeshStandardMaterial({name:'MeasuredField'})));
  bank.position.set(1,.5,-.5);
  bank.add(new THREE.Mesh(new THREE.BoxGeometry(.6,.4,.5).toNonIndexed(),new THREE.MeshStandardMaterial({name:'MeasuredKerb'})));
  const hidden=new THREE.Mesh(new THREE.BoxGeometry(3,2,2),new THREE.MeshStandardMaterial({name:'MeasuredSide'}));
  hidden.visible=false;
  root.add(hidden,new THREE.Mesh(new THREE.BoxGeometry(3,2,2),new THREE.MeshStandardMaterial({name:'TeamGlow'})));
  const {map,scale}=fieldRelief(root,4,2);
  const {data,width,height}=map.image;
  function sample(x,z){
    return data[Math.floor((z*scale.z+.5)*height)*width+Math.floor((x*scale.x+.5)*width)]/255*scale.y;
  }
  assert.ok(Math.abs(sample(1,-.5)-.7)<.006);
  assert.ok(Math.abs(sample(1,.5)-.25)<.006);
  assert.ok(Math.abs(sample(-1,.5)-.15)<.006);
  assert.ok(data.every(v=>v>0),'no gaps on shared triangle edges');
  assert.ok(map.generateMipmaps);
  map.dispose();
});

test('the measured field shades the floor and paint together and scatters highlights only on rubber',()=>{
  const root=new THREE.Group(),lighting=fieldLighting(1);
  for(const [name,x,y] of [['MeasuredField',-1,.08],['MeasuredKerb',1,.42],['WhiteFieldPaint',-1,.9]]){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,.02,2),new THREE.MeshStandardMaterial({name}));
    mesh.position.set(x,y-.01,0);
    root.add(mesh);
  }
  const relief=fieldRelief(root,4,2),grain=new THREE.Texture();
  const {data,width,height}=relief.map.image;
  for(const [fraction,h] of [[.25,.08],[.75,.42]]){
    assert.ok(Math.abs(data[width*height/2+width*fraction]/255*relief.scale.y-h)<.005);
  }
  for(const name of ['MeasuredField','WhiteFieldPaint','RedFieldPaint','BlueFieldPaint','MeasuredKerb','MeasuredSide']){
    const material=new THREE.MeshStandardMaterial({name});
    const kind=setFieldSurface(material);
    const rubber=name==='MeasuredField';
    if(rubber){
      assert.equal(kind,'rubber');assert.equal(material.roughness,.96);assert.equal(material.metalness,0);
    }
    lighting.bind(material,{relief,grain},kind);
    const shader={...THREE.ShaderLib.standard,uniforms:{}};
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uRelief.value,relief.map);
    const code=shader.fragmentShader;
    assert.ok(code.includes('outgoingLight*=floorShade'));
    assert.ok(code.indexOf('outgoingLight*=floorShade')<code.indexOf('outgoingLight+=spill'));
    assert.equal(code.includes('reflectedLight.directSpecular*='),rubber);
    assert.equal(code.includes('texture2D(uGrain,'),rubber||name==='MeasuredKerb'||name==='MeasuredSide');
  }
  relief.map.dispose();grain.dispose();
});

test('ground light follows posed lamps, cuts out with the plate, and retains unpowered wheel contact',()=>{
  const lighting=fieldLighting(1),m=new THREE.MeshStandardMaterial();
  lighting.bind(m,{relief:fieldRelief(new THREE.Group(),4,2),grain:new THREE.Texture()},'rubber');
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  m.onBeforeCompile(shader);
  const {uGroundCount,uGroundCentre,uPlate,uWheelPair}=shader.uniforms;
  const robot={id:'blue-3',team:'blue',role:'infantry',x:2,y:1,z:0,radius:.35,alive:true,grounded:true};
  const feed={paused:true,frame:{court:{width:4,height:2,terrain:[]},robots:[robot]}};
  const mount=new THREE.Group(),wheel=new THREE.Group();
  const lamp=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({emissive:0x2f8cff,emissiveIntensity:1.5}));
  mount.add(lamp);mount.position.set(.25,.2,0);wheel.position.set(.125,.08,.125);
  mount.updateMatrixWorld();wheel.updateMatrixWorld();
  lighting.plates.set(robot.id,[lamp]);lighting.axles.set(robot.id,[wheel]);
  lighting.update(feed);
  assert.equal(uGroundCount.value,1);
  const tiles=shader.uniforms.uGroundTiles.value;
  for(let z=0;z<16;z++)for(let x=0;x<32;x++)
    assert.equal(!!(tiles[z]&(1<<x)),x>=14&&x<=17&&z>=6&&z<=9);
  assert.equal(uGroundCentre.value[0].w,-robot.radius);
  assert.ok(uPlate.value[0].w>0);
  assert.equal(uPlate.value[0].x,.25);
  mount.position.y=.4;mount.updateMatrixWorld();lighting.update(feed);
  assert.equal(uPlate.value[0].y,.4);
  mount.visible=false;lighting.update(feed);
  assert.equal(uPlate.value[0].w,0);
  mount.visible=true;lamp.material.emissiveIntensity=0;lighting.update(feed);
  assert.equal(uPlate.value[0].w,0);
  lamp.material.emissiveIntensity=1.5;robot.alive=false;lighting.update(feed);
  assert.equal(uGroundCentre.value[0].w,0);
  assert.equal(uPlate.value[0].w,0);
  assert.equal(uWheelPair.value[0].x,.125);
  robot.alive=true;lighting.update(feed);
  assert.ok(uPlate.value[0].w>0);
  robot.grounded=false;lighting.update(feed);
  assert.equal(uGroundCount.value,0);
  assert.ok(tiles.every(row=>row===0));
});


test('FI02: four recessed windows use the plate diffuser and follow the chassis',()=>{
  const {signalGeometry,readerPower,reader}=deps['./robotSignals'];
  const g=signalGeometry(1),root=new THREE.Group();
  root.position.set(4,.18,-3);root.rotation.y=Math.PI/2;root.updateMatrixWorld();
  const r={role:'sentry',team:'blue',alive:true,invulnerable:true,last_raw_zones:[]};
  const plate=new THREE.MeshStandardMaterial({emissive:'#407bff',color:'#023895',emissiveIntensity:1.85});
  const points=[];
  const draw=()=>{
    points.length=0;
    g.draw(root,r,0,plate,(p,color,k)=>{
      assert.equal(color,plate.emissive);assert.equal(k,plate.emissiveIntensity);
      points.push(root.worldToLocal(p.clone()));
    });
    g.end();
    return g.geometry.drawRange.count;
  };
  assert.equal(draw(),10*6);
  assert.equal(points.length,12);
  for(const p of points){
    assert.ok(Math.abs(p.y-reader.y)<1e-6);
    assert.ok(Math.abs(Math.abs(p.x)-reader.x)<1e-6||Math.abs(Math.abs(p.z)-reader.z)<1e-6);
  }
  assert.equal(readerPower(r,.25),1);
  r.last_raw_zones=['blue_base'];
  assert.ok(readerPower(r,.25)<readerPower(r,0));
  r.alive=false;assert.equal(draw(),6*6);assert.equal(points.length,0);
  r.alive=true;r.role='aerial';assert.equal(draw(),0);
  r.role='sentry';root.visible=false;assert.equal(draw(),0);
  g.geometry.dispose();plate.dispose();
});

test('the 17 mm charge stays with the feed and only the moving projectile has a short streak',()=>{
  for(const name of ['types','ricochets'])deps['./'+name]=load(name+'.ts');
  const {FxWorld}=load('Effects.tsx','\nexport {FxWorld};');
  const r={id:'red-7',x:14,y:7.5,z:.15,role:'sentry',alive:true,ammo:2,muzzle_height_m:.45,aim:0,pitch:0};
  const p={x:15,y:7.5,z:.6,id:1,vx:23,vy:0,vz:0,radius:.0084,role:'sentry'};
  const frame={court:{width:28,height:15},robots:[r],projectiles:[p],dt:.05};
  function sample(){
    const fx=new FxWorld(),balls=new THREE.InstancedMesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial(),2);
    fx.tracers({frame,previous:null},1,balls);
    fx.sparks.commit();fx.glow.commit();
    const spark=fx.sparks.geometry,light=fx.glow.geometry;
    assert.equal(spark.instanceCount,1);
    assert.ok(Math.abs(balls.instanceMatrix.array[0]-p.radius)<1e-6);
    const width=spark.getAttribute('aEnd').getX(0)-spark.getAttribute('aStart').getX(0);
    const colour=new THREE.Vector3().fromBufferAttribute(light.getAttribute('aColor'),light.drawRange.count-1);
    const feed=new THREE.Vector3().fromBufferAttribute(light.getAttribute('position'),0);
    return {width,feed,colour,points:light.drawRange.count};
  }
  const a=sample();
  assert.equal(a.points,2);
  assert.ok(a.colour.y>a.colour.x&&a.colour.x>a.colour.z);
  assert.ok(a.width>.1&&a.width<.22);
  r.aim=2.7;r.pitch=-.6;
  assert.deepEqual(sample().feed,a.feed);
  r.quaternion=[0,Math.sin(.1),0,Math.cos(.1)];
  const tilted=sample().feed;
  assert.ok(tilted.x>.07&&tilted.y<a.feed.y);
  assert.ok(Math.abs(tilted.distanceTo(new THREE.Vector3(0,.15,0))-.395)<1e-6);
  r.ammo=0;assert.equal(sample().points,1);
  r.ammo=2;r.alive=false;assert.equal(sample().points,1);
  r.alive=true;r.role='heavy';p.role='heavy';p.radius=.02125;
  assert.equal(sample().points,1);
  assert.ok(Math.abs(sample().width-23*.035)<1e-5);
});

test('A234 and PlateFace exports distinguish armour from LI01 and speed modules',()=>{
  const {plateLamp,frontOnZ}=deps['./robotSignals'];
  const files=['/assets/rm27/A234.glb','/assets/rm27/ORIGIN.glb','/assets/rm27/NJUST.glb',
    ...Object.keys(require('../frontend/src/rm26Assets.json'))];
  for(const url of files){
    const file=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
    const g=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));
    let count=0;
    g.nodes.forEach((node,i)=>{
      const parent=g.nodes.find(n=>n.children?.includes(i));
      if(node.mesh==null)return;
      for(const p of g.meshes[node.mesh].primitives){
        const mesh={name:node.name,parent,material:g.materials[p.material]};
        if(!plateLamp(mesh,url))continue;
        const bb=g.accessors[p.attributes.POSITION];
        const [width,height,depth]=bb.max.map((v,j)=>v-bb.min[j]);
        assert.equal(frontOnZ(mesh),width>depth,url);
        assert.ok(height<.07&&Math.max(width,depth)>.13,url);
        count++;
      }
    });
    assert.equal(count,4,url);
  }
});
