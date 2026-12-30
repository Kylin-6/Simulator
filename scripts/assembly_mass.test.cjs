const {test}=require('node:test');
const assert=require('node:assert/strict');
const catalog=require('../player/catalog.json')['drive/models'];
const rules=require('../config/rules.json').robot_designs;
const profiles=require('../simulation/src/mechanical_profiles.json');
const units=kg=>Math.round(kg*100);

test('2027 assembly masses sum in 10 g increments, including both interchangeable heads',()=>{
  const rows=catalog.seasons['2027'].legal_models.flatMap(id=>[305,2736,2771].includes(id)?[id,id]:[id]);
  assert.deepEqual(profiles.map(p=>p.id).sort((a,b)=>a-b),rows.sort((a,b)=>a-b));
  assert.equal(new Set(profiles.map(p=>JSON.stringify([p.id,p.alt]))).size,rows.length);
  for(const p of profiles){
    const d=rules[p.id];
    for(const kg of [p.gimbal_kg,p.chassis_kg]){
      assert.ok(kg>0);
      assert.equal(kg,units(kg)/100);
    }
    const total=units(p.chassis_kg)+units(p.gimbal_kg);
    assert.equal(total,units(d.mass_kg)+units(d.launcher_module_kg??0),String(p.id));
    if(d.launcher_module_kg)assert.equal(p.chassis_kg,d.mass_kg);
    assert.equal(units(catalog.models[p.id].mass_kg),units(d.mass_kg));
  }
});

test('each moving link references a preceding parent with finite metric frames',()=>{
  for(const p of profiles)for(const tree of [p.tree,...(p.air_tree?[p.air_tree]:[])]){
    assert.equal(tree[0].parent,-1);
    for(const [i,link] of tree.entries()){
      if(i)assert.ok(link.parent>=0&&link.parent<i,p.id+' '+link.label);
      for(const drive of link.drives){
        assert.equal(drive.frames.length,drive.samples.length);
        assert.ok(drive.frames.every(f=>f.length===7&&f.every(Number.isFinite)));
      }
    }
  }
});

test('one fixed axis per joint reconstructs rig samples and both pins coincide at rest',()=>{
  const {Matrix4,Vector3,Quaternion}=require('three');
  function pose(f){
    assert.ok(f.length===7&&f.every(Number.isFinite));
    return new Matrix4().compose(new Vector3(...f),new Quaternion(...f.slice(3)).normalize(),new Vector3(1,1,1));
  }
  function compare(a,b,limit,name){
    const d=a.clone().invert().multiply(b);
    const err=new Vector3().setFromMatrixPosition(d).length();
    assert.ok(err<limit,name+' pin error '+err);
    assert.ok(new Quaternion().setFromRotationMatrix(d).normalize().angleTo(new Quaternion())<0.00003,name);
  }
  for(const p of profiles)for(const tree of [p.tree,...(p.air_tree?[p.air_tree]:[])]){
    const world=[];
    for(const r of tree){
      world.push((world[r.parent]?.clone()??new Matrix4()).multiply(pose(r.rest)));
      assert.ok(r.weight>0);
      const basis=pose(r.basis),anchor=pose(r.rest).multiply(basis);
      for(const clip of r.drives){
        assert.equal(clip.samples.length,clip.values.length);
        clip.values.forEach((x,j)=>{
          const motion=r.linear?new Matrix4().makeTranslation(x,0,0):new Matrix4().makeRotationX(x);
          const body=anchor.clone().multiply(motion).multiply(basis.clone().invert());
          compare(body,pose(clip.frames[j]),0.00015,p.id+' '+r.label);
        });
      }
    }
    for(const [i,r] of tree.entries())for(const c of r.loops){
      assert.ok(c.other!==i&&c.other!==r.parent);
      compare(world[c.other].clone().multiply(pose(c.a)),world[i].clone().multiply(pose(c.b)),.000002,r.label);
    }
  }
});
