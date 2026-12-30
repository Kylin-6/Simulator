import {renderGrain} from './fieldGrain';
self.onmessage=({data}:MessageEvent<boolean>)=>{
  const pixels=renderGrain(false,data);
  const transfer=[pixels.pigment.buffer];
  if(pixels.normal)transfer.push(pixels.normal.buffer);
  self.postMessage(pixels,{transfer});
};
