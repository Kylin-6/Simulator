import type {Frame} from '../types';
import type {Formation} from '../player/transport';
import type {Mission} from './missions';
import {trainingBot} from './training';

// One worker per match. Keep path planning and ballistic searches off the UI
// thread, using the previous tick locally instead of posting it back to Rust.
const memory=new Map<string,Mission>(),bots=new Map<string,ReturnType<typeof trainingBot>>();
let frame:Frame,modes:Formation['modes'];
type ModuleAPI={
  memory:WebAssembly.Memory;
  prepare:(size:number)=>number;
  execute:()=>number;
};
// Vite writes this worker into assets/ below the web player document.
const engine=fetch(import.meta.env.MODE==='web'?'../soul_mobile.wasm':'/soul_mobile.wasm').then(async response=>{
  if(!response.ok)throw new Error('无法读取本地仿真引擎');
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer());
  return instance.exports as unknown as ModuleAPI;
});
const encoder=new TextEncoder(),decoder=new TextDecoder();
self.onmessage=async({data})=>{
  try{
    if(data.op==='init'){
      modes=data.modes;
      delete data.modes;
    }else if(data.op==='step'){
      for(const r of frame.robots){
        if(modes[r.team][r.slot]!=='ai')continue;
        if(frame.tick%2===0)bots.set(r.id,trainingBot(frame,r,memory));
        data.commands[r.team][r.slot]=bots.get(r.id);
      }
    }
    const wasm=await engine,bytes=encoder.encode(JSON.stringify(data));
    const start=wasm.prepare(bytes.length);
    new Uint8Array(wasm.memory.buffer,start,bytes.length).set(bytes);
    const size=wasm.execute();
    // Rust may grow linear memory while serializing the answer.
    const address=wasm.prepare(size);
    const reply=JSON.parse(decoder.decode(new Uint8Array(wasm.memory.buffer,address,size)));
    // Only init includes the court and hardware. Keep sending dynamic fields alone.
    if(!reply.error)frame=data.op==='init'?reply:Object.assign(frame,reply);
    self.postMessage(reply);
  }catch(error){self.postMessage({error:String(error)});}
};
export {};
