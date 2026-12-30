import {touch,webBuild} from './mobile/device';
import type {GrainPixels} from './fieldGrain';
import {cacheFieldGrain} from './fieldSurfaces';
import {SpriteRenderer,spriteRenderStats} from './spriteRenderer';
import {installSnapshotWorker} from './liveSnapshot';

const desktop=!touch&&!webBuild&&typeof Worker!=='undefined'&&navigator.hardwareConcurrency>=4;
if(desktop)installSnapshotWorker(()=>new Worker(new URL('./snapshot.worker.ts',import.meta.url),
  {type:'module',name:'match-snapshots'}));
export function createSpriteRenderer(canvas:HTMLCanvasElement,glow:number,smoke:number){
  spriteRenderStats.delete(canvas);
  if(!desktop)return;
  try{
    const worker=new Worker(new URL('./spriteRender.worker.ts',import.meta.url),{type:'module',name:'sprite-render'});
    const renderer=new SpriteRenderer(worker,glow,smoke);
    spriteRenderStats.set(canvas,renderer.stats);
    return renderer;
  }catch{return;}
}

// Start the field raster while the GLBs and the baked light maps are loading.
// Resolve only after the exact textures are available. A missing worker, 2D
// context or chunk leaves fieldFinish's synchronous path intact.
let pending:Promise<void>|undefined,normalRequested=false;
export let fieldWorker=false;
export function preloadFieldGrain(detail:boolean){
  if(!desktop||typeof OffscreenCanvas==='undefined')return;
  if(pending&&(!detail||normalRequested))return pending;
  normalRequested=detail;
  return pending=new Promise<void>(resolve=>{
    let worker:Worker;
    try{worker=new Worker(new URL('./fieldGrain.worker.ts',import.meta.url),{type:'module',name:'field-grain'});}
    catch{resolve();return;}
    function finish(){
      clearTimeout(timeout);
      worker.terminate();
      resolve();
    }
    const timeout=setTimeout(finish,5000);
    worker.onerror=worker.onmessageerror=(event:Event)=>{event.preventDefault();finish();};
    worker.onmessage=({data}:MessageEvent<GrainPixels>)=>{
      try{cacheFieldGrain(data);fieldWorker=true;}finally{finish();}
    };
    try{worker.postMessage(detail);}catch{finish();}
  });
}
