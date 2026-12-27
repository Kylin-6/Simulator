const {test}=require('node:test');
const assert=require('node:assert/strict');
const {robot_designs,rulebook_2027,maps,dt}=require('../config/rules.json');
const {Mission}=require('../frontend/src/mobile/missions.ts');
const {trainingBot}=require('../frontend/src/mobile/training.ts');
const {course,tunnelFit,local,dist}=require('../frontend/src/mobile/routes.ts');

const models=[2736,2737,2738,2775,2776];
const court=maps.rmuc2027;
function robot(model,team='red',slot=robot_designs[model].role==='infantry'?3:7){
  const d=robot_designs[model],[x,y]=court.spawn_points[team][slot];
  return {id:team+'-'+slot,team,slot,model_slot:model,role:d.role,x,y,z:0,vx:0,vy:0,vz:0,
    radius:Math.hypot(...d.chassis_size_m.slice(0,2))/2,heading:team==='red'?0:Math.PI,
    grounded:true,alive:true,weak:false,speed_reference_mps:d.speed_reference_mps,
    transform_allowed:d.transform_allowed,transform_progress:0,step_climb_m:d.step_climb_m,
    heat:0,max_heat:100,ammo:50,last_raw_zones:[]};
}
function frame(...robots){
  const positions=Object.fromEntries(Object.entries(court.positions).map(([k,p])=>[k,
    {...p,controller:p.owner,control:'full',active:[]}]));
  return {robots,court,positions,time:4,tick:Math.round(4/dt),dt,bases:{red:{},blue:{}},
    robot_models:{...robot_designs},rulebook_rules:{terrain_geometry:{...rulebook_2027.terrain_geometry}}};
}

test('mobile route graph requires legal folded height, extended width and a timed transform',()=>{
  for(const model of models){
    const r=robot(model),f=frame(r),d=f.robot_models[model],g=f.rulebook_rules.terrain_geometry;
    const path=()=>course(f,r).plan(r,[17.2,5.65],[]);
    assert.equal(tunnelFit(f,r).seconds,d.transform_time_s);
    assert.ok(path().some(s=>s.link==='tunnel'),String(model));
    for(const change of [
      {folded_height_m:Math.min(...g.tunnel_clearance_m)+.001},
      {extended_m:[d.extended_m[0],g.tunnel_passage_m+.001,d.extended_m[2]]},
      {transform_time_s:0},{capabilities:{...d.capabilities,tunnel:false}}
    ]){
      f.robot_models[model]={...d,...change};
      assert.equal(tunnelFit(f,r),undefined);
      assert.ok(!path().some(s=>s.link==='tunnel'));
    }
    f.robot_models[model]=d;
    assert.ok(path().some(s=>s.link==='tunnel'));
  }
});

test('mobile mixed infantry select the quicker fold, then clearance and seat',()=>{
  for(const team of ['red','blue'])for(const [first,second,lead] of [
    [2736,2738,4],[2736,2737,4],[2737,2736,3],[2737,2737,3],[305,2736,4],[2733,2734,3]
  ]){
    const a=robot(first,team,3),b=robot(second,team,4),f=frame(b,a);
    for(const r of f.robots){
      const m=new Mission();
      m.decide(f,r);
      assert.equal(m.job==='capture',r.slot===lead,team+' '+first+' '+second);
    }
  }
});

test('a flank reaches support through one tunnel and reinforces until control is restored',()=>{
  for(const team of ['blue','red']){
    const wing=robot(2737,team,4),guard=robot(2776,team),lead=robot(2738,team);
    const f=frame(wing,guard,lead),m=new Mission(),post=f.positions[team+'_outpost'];
    const opponent=team==='blue'?'red':'blue';
    m.decide(f,wing);
    assert.equal(m.job,'flank');
    assert.deepEqual(m.goal,local(court,team,[15.35,10.1]));
    assert.equal(m.nav.path.filter(leg=>leg.link==='tunnel').length,1);
    [wing.x,wing.y]=m.goal;
    post.active=[opponent];
    m.decide(f,wing);
    assert.equal(m.job,'relieve');
    assert.ok(!m.nav.path.some(leg=>leg.link==='tunnel'));
    const objective=m.goal;
    post.controller=opponent;post.control='temporary';
    for(const zones of [post.zones,[],post.zones]){
      guard.last_raw_zones=zones;
      f.time+=1;
      m.decide(f,wing);
      assert.equal(m.job,'relieve');
      assert.deepEqual(m.goal,objective);
    }
    post.controller=team;post.control='full';post.active=[team];
    m.decide(f,wing);
    assert.equal(m.job,'flank');
  }
});

test('mobile sentries support only with cover, then protect the outpost or base',()=>{
  for(const model of [2775,2776]){
    const r=robot(model),ally=robot(2736),f=frame(r,ally),m=new Mission();
    const decide=()=>{m.decide(f,r);return m.job};
    f.positions.blue_outpost.active=['red'];
    assert.equal(decide(),'defend');
    ally.last_raw_zones=['red_central'];
    assert.equal(decide(),'support');
    f.positions.blue_outpost.controller='red';
    f.bases.blue.armor_open=true;
    assert.equal(decide(),'siege');
    f.positions.red_outpost.active=['blue'];
    assert.equal(decide(),'defend');
    f.positions.red_base.active=['blue'];
    assert.equal(decide(),'base');
    r.weak=true;
    assert.equal(decide(),'recover');
  }
});

test('mobile crossing locks fire, waits for alignment, yields and unfolds past the exit',()=>{
  for(const model of models)for(const team of ['red','blue']){
    const r=robot(model,team),f=frame(r),m=new Mission(),memory=new Map([[r.id,m]]);
    f.time=2;f.tick=Math.round(f.time/f.dt);
    m.goal=local(court,team,[17.2,5.65]);
    const path=course(f,r).plan(r,m.goal,[]),i=path.findIndex(p=>p.link==='tunnel');
    assert.ok(i>0);
    const a=path[i-1].to,b=path[i].to,d=dist(a,b),ux=(b[0]-a[0])/d,uy=(b[1]-a[1])/d;
    const place=(p,k)=>Object.assign(p,{x:a[0]+ux*k,y:a[1]+uy*k});
    m.nav.crossing={a,b,kind:'tunnel'};
    const step=()=>{
      const move=trainingBot(f,r,memory);
      assert.equal(move.fire,false);
      assert.equal(move.pitch,0);
      assert.equal(move.aim,move.heading??r.heading);
      if(r.role==='sentry')assert.equal(move.posture,'move');
      return move;
    };
    place(r,0);
    r.heading=Math.atan2(uy,ux)+Math.PI/2;
    assert.equal(step().transform,true);
    r.transform_progress=1;
    assert.deepEqual(step().move,[0,0]);
    r.heading=Math.atan2(uy,ux);
    r.transform_progress=.9;
    assert.deepEqual(step().move,[0,0]);
    r.transform_progress=1;
    const fit=tunnelFit(f,r),offset=(fit.passage-fit.width)/2+.01;
    r.x-=uy*offset;r.y+=ux*offset;
    const nudge=step().move;
    assert.ok(Math.abs(nudge[0]*ux+nudge[1]*uy)<1e-8);
    assert.ok(nudge[1]*ux-nudge[0]*uy<0);
    place(r,0);
    const action=step();
    assert.ok(action.move[0]*ux+action.move[1]*uy>0);
    place(r,d/2);
    const ahead=robot(2736,team,4);
    place(ahead,d/2+r.radius+ahead.radius+.04);
    f.robots.push(ahead);
    for(const direction of [1,-1]){
      ahead.vx=direction*ux;ahead.vy=direction*uy;
      assert.equal(step().brake,true);
    }
    f.robots.pop();
    assert.equal(step().transform,true);
    place(r,d);
    assert.equal(step().transform,false);
    r.transform_progress=.5;
    assert.equal(step().transform,false);
    r.transform_progress=0;
    const target=robot(2736,team==='red'?'blue':'red');
    place(target,d+1);
    f.robots.push(target);
    assert.equal(trainingBot(f,r,memory).fire,true);
  }
});

test('a blocked RM26 chassis backs out folded even past the normal retry timeout',()=>{
  for(const model of models){
    const r=robot(model),f=frame(r),m=new Mission(),memory=new Map([[r.id,m]]);
    m.goal=[17.2,5.65];
    const path=course(f,r).plan(r,m.goal,[]),i=path.findIndex(p=>p.link==='tunnel');
    const a=path[i-1].to,b=path[i].to;
    m.nav.crossing={a,b,kind:'tunnel'};
    r.x=(a[0]+b[0])/2;r.y=(a[1]+b[1])/2;
    r.transform_progress=1;
    trainingBot(f,r,memory);
    f.time+=8;
    const retry=trainingBot(f,r,memory);
    assert.equal(retry.transform,true);
    assert.equal(retry.fire,false);
    assert.ok(retry.move[0]*(b[0]-a[0])+retry.move[1]*(b[1]-a[1])<0);
    [r.x,r.y]=a;
    assert.equal(trainingBot(f,r,memory).transform,false);
    assert.equal(m.nav.crossing,undefined);
  }
});
