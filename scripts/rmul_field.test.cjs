const test=require('node:test'),assert=require('node:assert/strict');
const T=require('three');
const court=require('../config/rmul2027.json');
const {leagueGeometry,leagueZoneTint}=require('../frontend/src/leagueField.ts');
const {terrainHeight,pointInPolygon}=require('../frontend/src/terrain.ts');
const {TEAM_COLORS}=require('../frontend/src/types.ts');

test('RMUL 2027 figures 3-5 to 3-10: mirrored supply, dock, control and tunnel cards',()=>{
  assert.deepEqual([court.width,court.height,court.floor_slope_deg],[12,8,0]);
  const card=id=>court.zones.find(z=>z.id===id);
  assert.deepEqual(card('central').polygon,[[4.5,2.5],[7.5,2.5],[7.5,5.5],[4.5,5.5]]);
  for(const side of ['red','blue']){
    const supply=card(side+'_supply'),bench=card(side+'_workbench');
    const spread=Object.values(court.spawn_points[side]);
    assert.equal(spread.length,3);
    for(const [i,[x,y]] of spread.entries()){
      assert.equal(terrainHeight(court,x,y),.003);
      for(const dx of [-.325,.325])for(const dy of [-.30,.30])
        assert.ok(pointInPolygon(x+dx,y+dy,supply.polygon));
      for(const [ox,oy] of spread.slice(i+1))assert.ok(Math.hypot(ox-x,oy-y)>.88);
    }
    const [x,y]=court.spawn_points[side]['1'];
    assert.ok(Math.hypot(bench.x-x,bench.y-y)<=bench.radius);
    const deck=card(side+'_highland'),tunnel=card(side+'_tunnel');
    assert.equal(deck.owner,null);
    assert.equal(terrainHeight(court,deck.x,deck.y),deck.card_z_m);
    assert.equal(terrainHeight(court,tunnel.x,tunnel.y),tunnel.card_z_m);
    assert.deepEqual([supply.group,supply.order,tunnel.group,tunnel.order],[side,1,side,2]);
  }
  assert.equal(leagueZoneTint('red_highland',{owner:'blue'}),TEAM_COLORS.blue);
  assert.equal(leagueZoneTint('central',{owner:'red'}),TEAM_COLORS.red);
  assert.notEqual(leagueZoneTint('central',{owner:'red',contested:true}),TEAM_COLORS.red);
});

test('RMUL measured 3D surfaces match the Rapier probes including metal plate clearance',()=>{
  const {top,side,margin}=leagueGeometry(court);
  assert.equal(margin,.3);
  const mat=new T.MeshBasicMaterial();
  const objects=[new T.Mesh(top,mat),new T.Mesh(side,mat)];
  const v=(...p)=>new T.Vector3(...p);
  try{
    for(const d of [1,-1]){
      function cast(x,y,z,dx,dy,dz){
        const ray=new T.Raycaster(v(d*(x-6),z,d*(y-4)),v(d*dx,dz,d*dy).normalize(),0,Math.hypot(dx,dy,dz));
        return ray.intersectObjects(objects)[0]?.distance;
      }
      for(const [x,y,z] of [[.375,.225,.4],[1.25,1,.003],[1.9,4.1,0],[3.5,3.2,.2012],[2.6,3.2,.2],
        [4.4,3.2,.4],[3.5,.54,.27],[3.5,.03,.24],[3.5,1.05,.24],[6,4,.01]]){
        const actual=.8-cast(x,y,.8,0,0,-1);
        assert.ok(Math.abs(actual-z)<1e-6,'height '+x+','+y+' got '+actual);
      }
      assert.equal(cast(2.4,.54,.249,2.2,0,0),undefined);
      assert.ok(Math.abs(cast(2.4,.54,.26,2.2,0,0)-.925)<1e-6);
      assert.ok(Math.abs(cast(3.5,.54,.1,0,0,1)-.15)<1e-6);
      assert.ok(Math.abs(cast(.5,3.2,.18,-1,0,0)-.5)<1e-6);
      assert.equal(cast(.5,3.2,.41,-1,0,0),undefined);
    }
  } finally {top.dispose();side.dispose();mat.dispose();}
});
