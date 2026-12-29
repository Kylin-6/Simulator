const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require(path.join(path.dirname(require.resolve('three')),'three.module.js'));
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {chassisLighting,cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {stripBatch}=require('../frontend/src/lightStrips.ts');
const {robotStrips,studioStrips}=require('../frontend/src/robotStrips.ts');
const {batchSidePlates}=require('../frontend/src/matchBatches.ts');
const {createTechCore}=require('../frontend/src/techCore.ts');
const rm26=JSON.parse(fs.readFileSync(path.join(__dirname,'../frontend/src/rm26Assets.json'),'utf8'));
const files=[...Object.keys(rm26),'/assets/rm27/NJUST.glb','/assets/rm27/ORIGIN.glb','/assets/rm27/TDT.glb',
  '/assets/rm27/A234.glb','/assets/rm27/balance.glb','/assets/rm27/balance-three.glb',
  '/assets/rm27/robot-2771-spec2027.glb','/assets/rm27/robot-2771-three.glb','/assets/robot-2733-spec2027.glb',
  '/assets/robot-heavy-concept.glb','/assets/robot-heavy-dual.glb','/assets/robot-2711-spec2027.glb',
  '/assets/robot-2712-spec2027.glb','/assets/robot-2771-spec2027.glb'];
async function load(url){
  const bytes=fs.readFileSync(path.join(__dirname,'../frontend/public',url));
  const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  return prepareRobotScene(scene,url,!!animations.length);
}
const position=(g,name,i)=>new T.Vector3().fromBufferAttribute(g.getAttribute(name),i);
for(const url of files)test('Continuous plate pairs, moving mounts and LI01 intervals '+url,async()=>{
  const template=await load(url);
  for(const team of ['red','blue']){
    const asset=cloneForTeam(template,team),state=chassisLighting(asset),restore=batchSidePlates(asset);
    const {windows,draw}=robotStrips(asset,url),plates=windows.filter(w=>!w.mesh.userData.li01Lens&&w.mesh!==state.reader);
    assert.equal(plates.length,8);
    const reader=windows.filter(w=>w.mesh===state.reader);
    assert.equal(reader.length,4);
    for(const {from,to,half} of reader){
      const mid=from.clone().lerp(to,.5);
      assert.ok(Math.abs(from.distanceTo(to)-.044)<1e-6);
      assert.ok(Math.abs(half.y-.0025)<1e-6);
      assert.ok(Math.abs(mid.y)<1e-7&&to.clone().sub(from).cross(half).dot(mid)>0);
    }
    const batch=stripBatch(19),g=batch.mesh.geometry;
    function sample(){
      asset.updateMatrixWorld(true);draw(batch);batch.commit();
      return g.instanceCount;
    }
    const fi=windows.indexOf(reader[0]);
    state.flash(.25,0,1);sample();
    const full=g.getAttribute('tint').getW(fi);
    state.flash(.25,0,.24);sample();
    assert.ok(g.getAttribute('tint').getW(fi)<full);
    const main=windows.findIndex(w=>w.level);
    const aux=windows.filter(w=>w.mesh.name==='LightBarAux');
    if(asset.getObjectByName('LightBarMain')){
      assert.equal(aux.length,2);
      for(const w of aux){
        assert.ok(w.from.z*w.to.z>0);
        assert.ok(Math.abs(w.from.distanceTo(w.to)-.049069279)<1e-6);
      }
    }
    state.power(true,50,100);state.flash(.25,0);
    assert.equal(sample(),windows.length);
    const tint=g.getAttribute('tint'),low=tint.getW(0);
    state.flash(0,0);sample();assert.ok(tint.getW(0)>low);
    state.flash(.25,1);sample();assert.ok(tint.getW(0)>low);
    state.flash(.25,0);sample();
    assert.equal(tint.getX(0)>tint.getZ(0),team==='red');
    if(main>=0){
      const span=()=>position(g,'startPoint',main).distanceTo(position(g,'endPoint',main));
      assert.ok(Math.abs(span()-.1215)<1e-6);
      state.power(true,25,100,true);sample();
      assert.ok(Math.abs(span()-.06075)<1e-6);
      assert.ok(tint.getY(main)>tint.getX(main)&&tint.getY(main)>tint.getZ(main));
      state.power(true,0,100);assert.equal(sample(),windows.length-1);
    }
    state.power(false);assert.equal(sample(),0);
    state.power(true);asset.position.set(7,1,-14);asset.scale.set(1.25,.83,1.7);asset.rotation.y=1.2;
    assert.equal(sample(),windows.length);
    for(const [i,w] of windows.entries()){
      const a=position(g,'startPoint',i),b=position(g,'endPoint',i);
      assert.ok(a.distanceTo(w.from.clone().applyMatrix4(w.mesh.matrixWorld))<2e-6);
      assert.ok(b.distanceTo(w.to.clone().applyMatrix4(w.mesh.matrixWorld))<2e-6);
      assert.ok(w.from.distanceTo(w.to)>.04&&w.from.distanceTo(w.to)<.25);
      assert.ok(position(g,'across',i).length()>.001);
    }
    const parent=plates[0].mesh.parent;
    parent.visible=false;assert.ok(sample()<=windows.length-2);
    parent.visible=true;restore();batch.dispose();
    const scene=new T.Scene();scene.add(asset);
    const clear=studioStrips(scene,asset,url);scene.updateMatrixWorld(true);
    assert.equal(scene.getObjectByName('StripHalos').geometry.instanceCount,windows.length);
    clear();assert.equal(scene.getObjectByName('StripHalos'),undefined);
  }
});
test('The core keeps 37 independent angular ticks and two contiguous side windows',()=>{
  const rig=createTechCore('red');
  const halo=rig.head.getObjectByName('StripHalos');
  assert.ok(halo.isMesh&&halo.material.depthTest&&!halo.material.depthWrite);
  assert.equal(halo.geometry.getAttribute('startPoint').count,39);
  rig.dispose();assert.equal(rig.head.getObjectByName('StripHalos'),undefined);
});

test('The number panel keeps its exterior contour through distant and handset LODs',async()=>{
  const {bindRobotLod,preloadRobotLod}=require('../frontend/src/robotLod.ts');
  const oldFetch=globalThis.fetch;
  try{
    globalThis.fetch=async url=>new Response(fs.readFileSync(url));
    assert.equal((await preloadRobotLod()).length,3);
  }finally{globalThis.fetch=oldFetch;}
  const root=cloneForTeam(await load('/assets/robot-2733-spec2027.glb'),'red');
  const restore=batchSidePlates(root);
  const housing=root.getObjectByName('SideArmorHousing');
  const group=root.children.find(m=>m.name==='PlateBatch'&&m.material===housing.material);
  const camera=new T.PerspectiveCamera(60,1,.01,100);
  let detail='high';
  const change=bindRobotLod(root,true,()=>detail);
  await Promise.resolve();
  const {first,count}=housing.geometry.userData.numberPanel;
  const face=housing.geometry.index.array.slice(first,first+count);
  change(camera,new T.Vector3(0,0,-4),900,false);
  const exterior=housing.geometry;
  assert.deepEqual(exterior.index.array.slice(-count),face);
  change(camera,new T.Vector3(0,0,-60),900,false);
  assert.equal(housing.geometry.index.count,exterior.index.count);
  detail='low';change(camera,new T.Vector3(0,0,-60),900,false);
  assert.equal(housing.geometry.index.count,exterior.index.count);
  assert.equal(group.geometry.index.count,exterior.index.count);
  restore();
});

test('Number ink is upright and centred on its own bounds, with an unrotated mount',()=>{
  const vm=require('node:vm'),ts=require('typescript');
  const source=fs.readFileSync(path.join(__dirname,'../frontend/src/robotRig.ts'),'utf8');
  const calls=[],ctx={measureText:()=>({actualBoundingBoxLeft:28,actualBoundingBoxRight:26,
    actualBoundingBoxAscent:41,actualBoundingBoxDescent:35,width:64}),fillText:(...args)=>calls.push(args)};
  const scope={exports:{},require:()=>T,document:{createElement:()=>({getContext:()=>ctx})}};
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,scope);
  const root=new T.Group(),mount=new T.Group();
  root.userData.whiteArmorDigits=true;mount.name='ArmorNumber0';mount.rotation.x=Math.PI/2;root.add(mount);
  const release=scope.exports.applyArmorNumber(root,'4');
  assert.equal(ctx.font,'bold 120px Arial');assert.deepEqual(calls,[['4',65,67,118]]);
  root.updateMatrixWorld(true);
  const label=mount.children[0];
  assert.ok(new T.Vector3(0,0,-1).transformDirection(label.matrixWorld).y>.99999);
  release();assert.equal(mount.children.length,0);
});
