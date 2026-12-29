const test=require('node:test'),assert=require('node:assert/strict')
const {MobileFrames,DrawSample,handsetDpr}=require('../frontend/src/mobile/frameBudget.ts')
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
 q.prepared='loading'
 q.submitted(g)
 q.prepared='first'
 for(let i=0;i<6;i++)assert.equal(q.begin(g),false)
 assert.equal(q.completed,'')
 assert.equal(g.flushed,1)
 g.waiting=false
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'loading')
 q.submitted(g)
 q.prepared='second'
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'first')
 q.submitted(g)
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'second')
 q.submitted(g)
 q.reset()
 assert.equal(g.deleted.length,3)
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
test('every visible callback draws after readiness, even during sustained slow frames',()=>{
 const g=gpu(),q=new MobileFrames()
 q.prepared='first'
 q.submitted(g)
 assert.equal(q.begin(g),false)
 g.waiting=false
 assert.equal(q.begin(g),true)
 assert.equal(q.completed,'first')
 g.waiting=true
 for(const hz of [120,90,60,45,30,15]){
  for(let i=0;i<hz*3;i++){
   q.plan(g,1/hz,false)
   assert.equal(q.drawing,true)
   assert.equal(q.drawDelta,1/hz)
   q.submitted(g)
  }
 }
 assert.equal(g.deleted.length,1)
 assert.equal(g.flushed,1)
 q.prepared='next'
 q.submitted(g)
 q.plan(g,.016,false)
 assert.equal(q.drawing,false)
 assert.equal(q.completed,'first')
 g.waiting=false
 q.plan(g,.017,false)
 assert.equal(q.completed,'next')
 assert.equal(q.drawDelta,.033)
 assert.equal(g.deleted.length,2)
 assert.equal(g.flushed,2)
 q.plan(g,10,true)
 assert.equal(q.drawing,false)
 q.plan(g,.01,false)
 assert.equal(q.drawDelta,.01)
})
test('unmounted scenes cannot acknowledge a stale fence',()=>{
 const g=gpu(),q=new MobileFrames()
 q.prepared='loading'
 q.submitted(g)
 q.reset()
 assert.equal(g.deleted.length,1)
 assert.equal(q.completed,'')
 assert.equal(q.prepared,'')
})
test('handsets keep physical pixels except for the manually selected performance preset',()=>{
 for(const density of [1,1.5,2,2.625,3,4]){
  for(const quality of ['balanced','high'])assert.equal(handsetDpr(density,quality),density)
  assert.equal(handsetDpr(density,'performance'),.8)
 }
})

test('a new WebGL context requires its own first confirmed image',()=>{
 const g=gpu(),q=new MobileFrames()
 q.prepared='match'
 q.submitted(g)
 g.waiting=false
 q.begin(g)
 assert.equal(q.completed,'match')
 assert.equal(q.begin(gpu()),true)
 assert.equal(q.completed,'')
})
