const test=require('node:test'),assert=require('node:assert/strict')
const {MobileFrames,DrawSample}=require('../frontend/src/mobile/frameBudget.ts')
test('draw sampling counts submissions, includes stalls and drops paused time',()=>{
 const stats=new DrawSample()
 stats.draw(100)
 for(let i=1;i<195;i++)assert.equal(stats.draw(100+25*i),undefined)
 assert.deepEqual(stats.draw(5100),{frames:195,ms:5000,fps:39,p95:25,over100:1})
 stats.reset()
 assert.equal(stats.draw(20000),undefined)
})
function gpu(){
 return {
  SYNC_GPU_COMMANDS_COMPLETE:1,TIMEOUT_EXPIRED:2,WAIT_FAILED:3,
  lost:false,waiting:true,deleted:[],flushed:0,
  isContextLost(){return this.lost},
  fenceSync(condition,flags){assert.deepEqual([condition,flags],[1,0]);return {}},
  flush(){this.flushed++},
  clientWaitSync(fence,flags,ns){
   assert.deepEqual([flags,ns],[0,0])
   return this.waiting?this.TIMEOUT_EXPIRED:4
  },
  deleteSync(fence){this.deleted.push(fence)}
 }
}
test('mobile only acknowledges a finished draw made after the models mounted',()=>{
 const g=gpu(),q=new MobileFrames()
 assert.equal(q.begin(g),true)
 q.submitted(g)
 q.prepared='first'
 for(let i=0;i<6;i++)assert.equal(q.begin(g),false)
 assert.equal(q.completed,'')
 assert.equal(q.overloaded,true)
 assert.equal(g.flushed,1)
 g.waiting=false
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'')
 q.submitted(g)
 q.prepared='second'
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'first')
 q.submitted(g)
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'second')
 q.submitted(g)
 q.reset()
 assert.equal(g.deleted.length,4)
 assert.equal(q.completed,'')
})
test('context loss and failed waits cannot ready a match or permanently block drawing',()=>{
 const g=gpu(),q=new MobileFrames()
 q.prepared='match'
 q.submitted(g)
 g.clientWaitSync=()=>g.WAIT_FAILED
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'')
 q.submitted(g)
 g.lost=true
 assert.equal(q.begin(g),false)
 assert.equal(q.completed,'')
 g.lost=false
 assert.equal(q.begin(g),true)
 assert.equal(q.prepared,'')
})
test('an acknowledged scene pipelines only three pictures and drains before a new match',()=>{
 const g=gpu(),q=new MobileFrames()
 q.prepared='first'
 q.submitted(g)
 assert.equal(q.begin(g),false)
 g.waiting=false
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'first')
 g.waiting=true
 for(let i=0;i<3;i++){assert.equal(q.begin(g),true);q.submitted(g)}
 assert.equal(q.begin(g),false)
 assert.equal(g.flushed,1)
 q.prepared='next'
 assert.equal(q.begin(g),false)
 g.waiting=false
 assert.equal(q.begin(g),true)
 assert.equal(g.deleted.length,4)
 assert.equal(q.completed,'first')
 q.submitted(g)
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'next')
 assert.equal(g.flushed,2)
 for(let i=0;i<3;i++){assert.equal(q.begin(g),true);q.submitted(g)}
 q.reset()
 assert.equal(g.deleted.length,8)
})
test('sustained long frames lower cost, single hitches and hidden tabs do not',()=>{
 const q=new MobileFrames()
 q.sample(1,false)
 q.sample(.016,false)
 for(let i=0;i<5;i++)q.sample(2,true)
 assert.equal(q.overloaded,false)
 for(let i=0;i<3;i++)q.sample(.45,false)
 assert.equal(q.overloaded,true)
 for(let i=0;i<120;i++)q.sample(1/60,false)
 assert.equal(q.overloaded,false)
})
test('a handset hovering around 30 Hz lowers cost and does not oscillate',()=>{
 const g=gpu(),q=new MobileFrames()
 g.waiting=false
 for(let i=0;i<180;i++){q.plan(g,1/30,false);q.submitted(g)}
 assert.equal(q.overloaded,true)
 for(let i=0;i<180;i++){q.plan(g,1/35,false);q.submitted(g)}
 assert.equal(q.overloaded,true)
 for(let i=0;i<120;i++){q.plan(g,1/50,false);q.submitted(g)}
 assert.equal(q.overloaded,false)
})
test('the budget follows submitted pictures and carries skipped time into wheel motion',()=>{
 const g=gpu(),q=new MobileFrames()
 for(let i=0;i<32;i++){
  g.waiting=false
  q.plan(g,1/60,false)
  assert.equal(q.drawing,true)
  if(i)assert.ok(Math.abs(q.drawDelta-.05)<1e-8)
  q.submitted(g)
  g.waiting=true
  for(let j=0;j<2;j++){
   q.plan(g,1/60,false)
   assert.equal(q.drawing,false)
  }
 }
 assert.equal(q.overloaded,true)
 g.waiting=false
 for(let i=0;i<125;i++){q.plan(g,1/60,false);q.submitted(g)}
 assert.equal(q.overloaded,false)
 q.reset()
 assert.equal(q.drawing,false)
 assert.equal(q.drawDelta,0)
})
