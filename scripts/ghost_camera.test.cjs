const test=require('node:test'),assert=require('node:assert/strict');
const {GhostCamera}=require('../frontend/src/ghostCamera.ts');
test('locked ghost ignores pointer warps while preserving fast sweeps',()=>{
  const canvas=Object.assign(new EventTarget(),{getAttribute:()=>null,removeAttribute(){}});
  const saved=[globalThis.window,globalThis.document,globalThis.PointerEvent];
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{pointerLockElement:canvas,exitPointerLock(){}});
  globalThis.PointerEvent=Event;
  const ghost=new GhostCamera(),detach=ghost.attach(canvas);
  const turns=[];
  ghost.turn=(x,y)=>turns.push([x,y]);
  const emit=(x,y,samples)=>window.dispatchEvent(Object.assign(new Event('pointermove'),{
    movementX:x,movementY:y,getCoalescedEvents:()=>samples
  }));
  try{
    emit(900,-450);
    emit(3,2,[]);
    emit(200,0,[{movementX:100,movementY:1},{movementX:0,movementY:700},{movementX:100,movementY:-1}]);
    emit(0,95);
    emit(0,2);
    emit(0,-85);
    emit(0,-2);
    emit(0,45);
    emit(0,48);
    document.pointerLockElement=null;
    emit(4,5);
    assert.deepEqual(turns,[[3,2],[100,1],[100,-1],[0,2],[0,-2],[0,45],[0,48]]);
  }finally{
    detach();
    [globalThis.window,globalThis.document,globalThis.PointerEvent]=saved;
  }
});
test('vertical travel and pitch stops preserve heading',()=>{
  const {PerspectiveCamera}=require('three');
  const g=new GhostCamera(),cam=new PerspectiveCamera(),step=()=>g.step(cam,{width:28,height:15},.05);
  step();
  const heading=cam.rotation.y,height=cam.position.y;
  g.hold('KeyF',true);step();assert.ok(cam.position.y>height);
  g.hold('KeyF',false);g.hold('KeyC',true);step();assert.equal(cam.position.y,height);
  for(const sign of [-1,1]){
    for(let i=0;i<200;i++){g.turn(0,sign*10);step();assert.equal(cam.rotation.y,heading);assert.ok(Math.abs(cam.rotation.x)<Math.PI/2);}
    const stop=cam.rotation.x;
    g.turn(0,-sign);step();assert.ok(Math.abs(cam.rotation.x-stop-sign*.0023)<1e-10);
  }
});
