const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const catalog=require('../player/catalog.json')['drive/models'];
const models=Object.fromEntries(catalog.seasons['2027'].legal_models.map(id=>[id,catalog.models[id].asset]));
// Use the same fittings, lights, surface finishes and team paint as the hangar.
const kit=require('esbuild').buildSync({
 stdin:{contents:"export {HEAVY_CONCEPT,bindHeavyConcept,heavyUnit,previewHeavy} from './frontend/src/heavyConcept';export {prepareRobotScene} from './frontend/src/customModels'; export {cloneForTeam} from './frontend/src/teamMaterials';",resolveDir:process.cwd()},
 bundle:true,write:false,platform:'browser',format:'esm',external:['three'],define:{'process.env.NODE_ENV':'"production"'},
}).outputFiles[0].text;
(async()=>{
const b=await chromium.launch({channel:'msedge',args:['--enable-gpu']});
try {
const p=await b.newPage();
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
await p.route('http://localhost/**',r=>{
const name=new URL(r.request().url()).pathname.slice(1);
if(!name)return r.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>'});
if(name==='kit.js')return r.fulfill({contentType:'text/javascript',body:kit});
if(!name.startsWith('node_modules/three/')&&!name.startsWith('frontend/public/assets/'))return r.abort();
return r.fulfill({path:path.resolve(name),contentType:name.endsWith('.js')?'text/javascript':'model/gltf-binary'});
});
await p.goto('http://localhost/');
for(const [id,name] of Object.entries(models)){
if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue;
const data=await p.evaluate(async({id,name})=>{
const T=await import('three'),{GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
const {RoomEnvironment}=await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setSize(1300,1050);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1300/1050,.001,1000);
const {prepareRobotScene,cloneForTeam}=await import('/kit.js');
const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/frontend/public'+name);
const model=cloneForTeam(prepareRobotScene(gltf.scene,name,!!gltf.animations.length),'red',true);
const {HEAVY_CONCEPT,bindHeavyConcept,heavyUnit,previewHeavy}=await import('/kit.js');
const heavy=name===HEAVY_CONCEPT?bindHeavyConcept(model,heavyUnit()):null;
function poseArm(){
  if(!heavy)return;
  previewHeavy(heavy,0,false);
  for(let side=0;side<2;side++)heavy.suspension(side,0,0);
  model.updateMatrixWorld(true);
  const coupling=model.getObjectByName('HCConnector');
  const gap=coupling.getWorldPosition(new T.Vector3()).distanceTo(heavy.forearm.getWorldPosition(new T.Vector3()));
  const angle=coupling.getWorldQuaternion(new T.Quaternion()).angleTo(heavy.forearm.getWorldQuaternion(new T.Quaternion()));
  if(gap>1e-6||angle>1e-5||!heavy.forearm.visible||heavy.launcher.visible)throw Error(JSON.stringify({gap,angle,forearm:heavy.forearm.visible,launcher:heavy.launcher.visible}));
}
poseArm();
scene.add(model);
const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture;
scene.environmentIntensity=.38;
function light(c,v,x,y,z){const l=new T.DirectionalLight(c,v);l.position.set(x,y,z);scene.add(l)}
light(0xfff4ff,2.1,4,5,-1);light(0xb48aff,5,-2,1.5,3);light(0xff4d5d,3.6,-2,.5,-3);light(0xaacfff,1.8,3,2,3);
const box=new T.Box3();
if(heavy){
  // Exclude the parked launcher and empty payload slots from the portrait.
  const bounds=new T.Box3();
  model.traverseVisible(node=>{
    if(!node.isMesh)return;
    if(node.isInstancedMesh){
      if(!node.count)return;
      node.computeBoundingBox();bounds.copy(node.boundingBox);
    }else{
      if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
      bounds.copy(node.geometry.boundingBox);
    }
    box.union(bounds.applyMatrix4(node.matrixWorld));
  });
}else box.setFromObject(model,true);
const center=box.getCenter(new T.Vector3());
model.position.sub(center);model.updateMatrixWorld(true);
const dir=new T.Vector3(1,id==='2764'?.94:.55,1.32).normalize();
camera.position.copy(dir).multiplyScalar(box.getSize(new T.Vector3()).length()*2);
camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
let bounds=new T.Box3();
if(id==='2764'||heavy){
  // The hangar's repeated rails and carriages use per-instance transforms.
  model.traverseVisible(o=>{
    if(!o.isMesh)return;
    const m=new T.Matrix4(),joint=new T.Matrix4(),v=new T.Vector3(),a=o.geometry.attributes.position;
    for(let j=0;j<(o.isInstancedMesh?o.count:1);j++){
      m.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld);
      if(o.isInstancedMesh){o.getMatrixAt(j,joint);m.multiply(joint)}
      for(let i=0;i<a.count;i++)bounds.expandByPoint(v.fromBufferAttribute(a,i).applyMatrix4(m).applyMatrix4(camera.projectionMatrix));
    }
  });
}else model.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position,m=new T.Matrix4().multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld);let v=new T.Vector3();
for(let i=0;i<a.count;i++)bounds.expandByPoint(v.fromBufferAttribute(a,i).applyMatrix4(m).applyMatrix4(camera.projectionMatrix));});
const size=bounds.getSize(new T.Vector3()),mid=bounds.getCenter(new T.Vector3());
camera.zoom=1.91/Math.max(size.x,size.y);
camera.updateProjectionMatrix();camera.projectionMatrix.elements[8]=mid.x*camera.zoom;camera.projectionMatrix.elements[9]=mid.y*camera.zoom;
renderer.render(scene,camera);
const src=renderer.domElement.toDataURL('image/webp',.94);renderer.dispose();renderer.forceContextLoss();return src;
},{id,name});
fs.writeFileSync('website/media/'+id+'.webp',Buffer.from(data.split(',')[1],'base64'));console.log(id,data.length)
}
}finally{await b.close()}
})()
