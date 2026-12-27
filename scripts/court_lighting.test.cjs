const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const THREE=require('three');
const deps={three:THREE};
function load(name){
  const scope={exports:{},require:id=>deps[id]??require(id),performance};
  const source=fs.readFileSync(path.join(__dirname,'../frontend/src',name),'utf8');
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
  }}).outputText,scope);
  return scope.exports;
}
for(const name of ['fieldOcclusion','terrain','world','mobile/device','robotSignals'])deps['./'+name]=load(name+'.ts');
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
});
