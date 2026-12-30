// Run from the repository root with the freshly built rmuc-sim binary.
// Timings include JSON transport, action execution and policy observation.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
const bin=process.argv[2]??'simulation/target/release/rmuc-sim'+(process.platform==='win32'?'.exe':'');
const child=spawn(bin,[],{windowsHide:true,stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]();
const read=async()=>{
 const line=await lines.next();
 assert.ok(!line.done,'simulator stopped');
 const obj=JSON.parse(line.value);
 assert.ok(!obj.error,obj.error);
 return obj;
};
async function call(q){
 child.stdin.write(JSON.stringify(q)+'\n');
 return read();
}
const reset={seed:42,duration:420,map:'rmuc2027',player_terrain:true};
const action=i=>({player_drive:true,red:{4:{move:i%40<20?[.6,.2]:[-.3,.2],aim:.4}},blue:{4:{move:[-.2,.4]}}});
const requests=[{team:'red',slots:[4],mechanics:true}];
const steps=(at,n)=>Array.from({length:n},(_,j)=>action(at+j));
const report=(name,start,n)=>{
 const seconds=(performance.now()-start)/1000;
 console.log(name,JSON.stringify({seconds,ticks:n,ticks_per_s:n/seconds,substeps_per_s:6*n/seconds}));
};
const check=obs=>{
 const rig=obs.mechanics['4'].carrier;
 assert.ok(rig.joints.length>10);
 assert.ok(rig.joints.every(row=>row.slice(4).every(Number.isFinite)));
 return rig.closure_error_m;
};
try {
 const n=120, stride=4;
 await call({op:'init',...reset});
 let start=performance.now();
 for(let i=0;i<n;i++){
   await call({op:'step',static:false,commands:action(i)});
   if((i+1)%stride===0){
     await call({op:'observations',static:false,requests:[{team:'red',slots:[4]}]});
     await read();
   }
 }
 report('step + observations',start,n);
 const expected=await call({op:'digest'});
 await call({op:'init',...reset});
 let max=0;
 start=performance.now();
 for(let i=0;i<n;i+=stride){
   const out=await call({op:'rollout',steps:steps(i,stride),requests});
   assert.equal(out.advanced,stride);
   max=Math.max(max,check(out.observations[0]));
 }
 report('rollout + mechanics',start,n);
 assert.deepEqual(await call({op:'digest'}),expected);
 console.log('digest matched, sampled closure error (m)',max);
 for(const count of [4,16]){
   const lanes=Array.from({length:count},(_,i)=>({reset:{...reset,seed:42+i},steps:steps(0,stride),requests}));
   const first=await call({op:'rollout_batch',lanes});
   first.forEach(row=>check(row.observations[0]));
   for(const lane of lanes)delete lane.reset;
   start=performance.now();
   for(let i=stride;i<=48;i+=stride){
     for(const lane of lanes)lane.steps=steps(i,stride);
     const rows=await call({op:'rollout_batch',lanes});
     assert.equal(rows.length,count);
     for(const row of rows){
       assert.equal(row.tick,i+stride);
       check(row.observations[0]);
     }
   }
   report('rollout_batch x'+count,start,count*48);
 }
} finally {
 child.stdin.end();
 lines.return();
}
