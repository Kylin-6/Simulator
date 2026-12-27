/// <reference types="vite/client" />
// The worker owns a single Rust instance. Transfer only the dynamic portion after init.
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
    const wasm=await engine,bytes=encoder.encode(JSON.stringify(data));
    const start=wasm.prepare(bytes.length);
    new Uint8Array(wasm.memory.buffer,start,bytes.length).set(bytes);
    const size=wasm.execute();
    // Rust may grow linear memory while serializing the answer.
    const address=wasm.prepare(size);
    self.postMessage(JSON.parse(decoder.decode(new Uint8Array(wasm.memory.buffer,address,size))));
  }catch(error){self.postMessage({error:String(error)});}
};
export {};
