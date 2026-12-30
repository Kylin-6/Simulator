const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {prepareRobotScene}=require('../frontend/src/customModels.ts');
const {cloneForTeam}=require('../frontend/src/teamMaterials.ts');
const {HEAVY_CONCEPT}=require('../frontend/src/heavyConcept.ts');
const {models,builtin_skins}=require('../player/catalog.json')['drive/models'];
const {robot_designs}=require('../config/rules.json');
const drives=Object.values(models).filter(m=>['omni','mecanum'].includes(m.chassis_type));
const assets=new Map(drives.map(m=>[m.asset,m.slot]));
for(const skin of builtin_skins)if(assets.has(models[skin.base_model].asset))assets.set(skin.asset,skin.base_model);
const code=Math.round(.55*255)*256+Math.round(.04*255);

async function load(url){
  const b=readFileSync('frontend/public'+url);
  return (await new GLTFLoader().parseAsync(Uint8Array.from(b).buffer,'')).scene;
}
function wheel(root,url,i){
  const joint=root.getObjectByName((url===HEAVY_CONCEPT?'HCWheel':'Wheel_')+i);
  assert.ok(joint,url);
  const meshes=[];
  joint.traverse(m=>{if(m.isMesh)meshes.push(m);});
  return meshes;
}
function bothPlates(g,marked,vertices){
  const sides=[0,0],p=g.attributes.position;
  for(let j=0;j<p.count;j++)if(marked(j))sides[Number(p.getZ(j)>0)]++;
  assert.deepEqual(sides,[vertices,vertices]);
  // Every triangle on the perimeter and in a through-hole must stay with
  // its plate. No interpolated metal/carbon triangles at fasteners.
  const ix=g.index.array;
  for(let j=0;j<ix.length;j+=3){
    const a=marked(ix[j]);
    if(marked(ix[j+1])!==a||marked(ix[j+2])!==a)assert.fail('split finish at triangle '+j/3);
  }
}

const provincial='/assets/rm27/NJUSTProvincial.glb';
for(const [url,id] of assets)test((url===provincial?'four original CAD steering tyres ':'both carbon cheeks and original wheel hardware ')+url,async()=>{
  const scene=await load(url);
  const raw=Array.from({length:4},(_,i)=>wheel(scene,url,i).map(m=>m.geometry));
  const template=prepareRobotScene(scene,url,false),robot=cloneForTeam(template,'red');
  const dogleg=id===2771||models[id].chassis_type==='mecanum';
  for(let i=0;i<4;i++){
    const meshes=wheel(robot,url,i);
    assert.equal(meshes.length,raw[i].length);
    // provincialCorner loads the original unpainted steering CAD assembly.
    if(url===provincial){
      const cad=require('./rm26/allianceSteering.json').wheel_13[0];
      assert.equal(robot.getObjectByName('Wheel_'+i).userData.cad,cad);
      assert.equal(meshes.length,1);
      const g=meshes[0].geometry;
      assert.equal(g.attributes.position,raw[i][0].attributes.position);
      assert.equal(g.attributes.normal,raw[i][0].attributes.normal);
      assert.equal(g.index,raw[i][0].index);
      assert.equal(g.attributes.color,undefined);
      g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      assert.ok(Math.abs(max.x-min.x-.1097)<.0001 && Math.abs(max.y-min.y-.1097)<.0001);
      assert.ok(Math.abs(max.z-min.z-.020)<.0001);
      continue;
    }
    let changed=0;
    for(const [k,mesh] of meshes.entries()){
      const src=raw[i][k],g=mesh.geometry,old=src.attributes.color.array,c=g.attributes.color.array;
      assert.equal(g.attributes.position,src.attributes.position);
      assert.equal(g.attributes.normal,src.attributes.normal);
      assert.equal(g.index,src.index);
      if(c===old)continue;
      changed++;
      assert.equal(mesh.material.name,dogleg?'RobotMatteGraphite':'MachinedAlloy');
      bothPlates(g,j=>c[4*j+3]===code,dogleg?480:888);
      for(let j=0;j<c.length;j+=4){
        if(c[j+3]===code){
          assert.notEqual(old[j+3],code);
          assert.ok(c[j]>0&&c[j]<c[j+2]);
        }else for(let n=0;n<4;n++)if(c[j+n]!==old[j+n])assert.fail('hardware changed at vertex '+j/4);
      }
      const shader={vertexShader:'#include <color_vertex>',fragmentShader:'#include <metalnessmap_fragment>'};
      mesh.material.onBeforeCompile(shader);
      assert.ok(shader.vertexShader.includes('code=='+code+'.0'));
      assert.ok(shader.fragmentShader.includes('p.xy:p.xz'));
    }
    assert.equal(changed,1);
  }
},{timeout:60000});

for(const id of [2711,2771])test('construction-manual wheel discs, axle and roller pins '+id,async()=>{
  const url=robot_designs[id].asset,scene=await load(url);
  const root=prepareRobotScene(scene,url,false);
  for(let i=0;i<4;i++){
    const [mesh]=wheel(root,url,i),g=mesh.geometry,{aSurface,aFinish}=g.attributes;
    const marked=j=>Math.abs(aSurface.getX(j)-.55)<1e-5&&Math.abs(aSurface.getY(j)-.04)<1e-5;
    bothPlates(g,marked,284);
    for(let j=0;j<aFinish.count;j++)assert.equal(aFinish.getW(j)===aFinish.getW(0),marked(j));
  }
},{timeout:60000});
