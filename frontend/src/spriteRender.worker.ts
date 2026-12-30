import {advanceSprites,transfers,type SpriteJob} from './spriteVertices';
self.onmessage=({data}:MessageEvent<SpriteJob>)=>{
  advanceSprites(data);
  self.postMessage(data,{transfer:transfers(data)});
};
