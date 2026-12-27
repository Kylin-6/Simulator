// node scripts/test_rm26_decisions.cjs [--full]
// Use the same Rust scheduler, terrain, controller interval and first frame
// flags as the local player. No direct fold commands are supplied by the test.
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const assert=require('node:assert/strict')
const path=require('node:path')
const models=[2736,2737,2738,2775,2776]
const hardware=require('../config/rules.json').robot_designs
const sides=['red','blue']
const match={map:'rmuc2027',seed:42,player_terrain:true,duration:420}
const initial={player_drive:true,player_field:true,player_pickup_lift:true,step_base_armor:true}
const engine=path.resolve(__dirname,'../simulation/target/release/rmuc-sim'+(process.platform==='win32'?'.exe':''))

async function verify(){
  const child=spawn(engine,[],{windowsHide:true,stdio:['pipe','pipe','inherit']})
  const input=createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]()
  async function next(){
    const line=await input.next()
    assert.ok(!line.done,'simulation stopped before replying')
    const data=JSON.parse(line.value)
    assert.equal(data.error,undefined)
    return data
  }
  async function call(op,args){
    child.stdin.write(JSON.stringify({op,...args})+'\n')
    return next()
  }
  async function step(commands){
    const frame=await call('builtin_step',{commands,manual:{red:{},blue:{}},patrols:[]})
    return [frame,await next()]
  }
  async function portals(model){
    const slot=hardware[model].role==='sentry'?7:3
    const lineups={red:[{slot,model}],blue:[{slot,model}]}
    const {court}=await call('init',{...match,lineups})
    const robots={},route={},passed=new Set(),recovered=new Set(),aligned=new Set()
    for(const team of sides){
      const id=team+'-'+slot
      const zone=i=>court.zones.find(z=>z.id===team+'_road_tunnel_'+i)
      const a=zone(0),b=zone(2),sign=Math.sign(b.y-a.y)
      // The reverse side deliberately starts off-centre; issue a fresh marker
      // while inside so resuming the passage cannot release the fold early.
      robots[id]={x:a.x+(team==='blue'?.12:0)*sign,y:a.y-.93*sign,heading:sign*Math.PI/2}
      route[id]={goal:[b.x,b.y+.44*sign],a,b,sign,reset:false}
    }
    let frame=await call('init',{...match,lineups,training_scenario:{robots}})
    const seats=sides.map(team=>({team,slot,kind:'ground'}))
    await call('builtin_setup',{interval:2,orders:{},seats})
    for(let tick=0;tick<10/frame.dt&&recovered.size<2;tick++){
      const commands={red:{},blue:{},...(!tick?initial:{})}
      for(const r of frame.robots){
        const q=route[r.id]
        const replan=r.team==='blue'&&!q.reset&&(r.y-q.a.y)*q.sign>.18
        if(replan){
          q.reset=true
          q.goal=[q.goal[0]+.12*q.sign,q.goal[1]+.22*q.sign]
        }
        const {motion}=await call('builtin_route',{id:r.id,goal:q.goal,reset:!tick||replan,
          commander:slot===7,reachable:true})
        if(motion.transform||r.transform_progress>1e-8){
          assert.equal(motion.fire,false,r.id+' retains fire')
          assert.equal(motion.pitch,0)
          if(!motion.transform)assert.ok(passed.has(r.id),'early unfold '+r.id)
        }
        commands[r.team][slot]=motion
      }
      ;[frame]=await step(commands)
      for(const e of frame.events)assert.notEqual(e.type,'invalid_action',JSON.stringify(e))
      for(const r of frame.robots){
        const q=route[r.id]
        if((r.y-q.a.y)*q.sign>=0&&(q.b.y-r.y)*q.sign>=0){
          assert.ok(r.transform_progress>.999,r.id+' enters too high')
          aligned.add(r.id)
        }
        if(r.crossing_buffs?.tunnel_through)passed.add(r.id)
        if(passed.has(r.id)&&r.transform_progress<1e-8&&(r.y-q.b.y)*q.sign>.15)recovered.add(r.id)
      }
    }
    assert.equal(aligned.size,2)
    assert.equal(passed.size,2)
    assert.equal(recovered.size,2)
    assert.equal(route['blue-'+slot].reset,true)
    console.log(model,'red and blue cleared the roof and unfolded, blue rerouted inside')
  }

  async function scrimmage(){
    const lineup=(i,j,s)=>[{slot:1,model:2711},{slot:3,model:i},{slot:4,model:j},
      {slot:6,model:2762},{slot:7,model:s}]
    const lineups={red:lineup(2736,2737,2775),blue:lineup(2738,305,2776)}
    let frame=await call('init',{...match,lineups})
    const orders={red:{},blue:{}},seats=[],seen=new Map()
    for(const r of frame.robots){
      const {team,slot,role}=r
      if(role==='aerial'){
        orders[team][slot]={drones:Object.fromEntries(r.drones.map(d=>[d.index,{attack:true}]))}
      }else seats.push({team,slot,kind:role==='heavy'?'heavy':'ground'})
      if(models.includes(r.model_slot))seen.set(r.id,{model:r.model_slot,folds:0,crossings:0,travel:0,unfolds:0})
    }
    assert.equal(seen.size,models.length)
    await call('builtin_setup',{interval:2,seats,orders})
    const duration=process.argv.includes('--full')?match.duration:45
    const rejected=[]
    for(let i=0;i<duration/frame.dt&&frame.status!=='finished';i++){
      const [after,actions]=await step({red:{},blue:{},...(!i?initial:{})})
      for(const r of frame.robots){
        const info=seen.get(r.id)
        if(!info)continue
        const a=actions[r.team][r.slot],current=after.robots.find(v=>v.id===r.id)
        if(a.transform||r.transform_progress>1e-8)assert.ok(!a.fire,r.id+' fires during transit at '+frame.time)
        if(current.transform_progress>.999&&r.transform_progress<=.999)info.folds++
        if(r.alive&&current.alive&&r.transform_progress>1e-8&&current.transform_progress<=1e-8)info.unfolds++
        if(r.alive&&current.alive)info.travel+=Math.hypot(current.x-r.x,current.y-r.y)
      }
      for(const event of after.events){
        const info=seen.get(event.robot)
        if(!info)continue
        if(event.type==='terrain_buff'&&event.kind==='tunnel_through')info.crossings++
        if(event.type==='invalid_action')rejected.push([after.time,event])
      }
      frame=after
    }
    console.log('5v5',frame.time,frame.status,frame.winner)
    for(const info of seen.values()){
      console.log(info.model,info.travel.toFixed(2)+' m',info.folds+' folds',info.crossings+' crossings',info.unfolds+' restores')
      assert.ok(info.travel>1,'idle AI '+info.model)
    }
    assert.deepEqual(rejected.slice(0,5),[])
    assert.ok([...seen.values()].some(info=>info.crossings>0))
    if(process.argv.includes('--full')){
      assert.equal(frame.status,'finished')
      for(const info of seen.values()){
        assert.ok(info.crossings>0,'no crossing '+info.model)
        assert.ok(info.unfolds>0,'did not unfold '+info.model)
      }
    }
  }
  try{
    for(const model of models)await portals(model)
    await scrimmage()
  }finally{child.stdin.end()}
}
verify().catch(error=>{console.error(error);process.exitCode=1})
