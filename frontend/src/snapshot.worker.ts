import {snapshotDecoder} from './liveSnapshot';

self.onmessage=({data}:MessageEvent<{projected:boolean;binary:boolean}>)=>{
  const decode=snapshotDecoder(data.projected,data.binary,true);
  const local=!data.projected;
  let metadata:string|undefined,match:string|null=null;
  self.onmessage=({data:wire}:MessageEvent<string|ArrayBuffer>)=>{
    const message=decode(wire);
    if(local&&message?.type==='static')metadata=undefined;
    if(local&&message?.type==='snapshot'){
      // The local player sends full JSON on every tick. Compare the whole
      // metadata in this worker so the UI can reuse its immutable roster.
      // Leave projected snapshots and their delta baseline untouched.
      const state=message.state;
      const value=state.metadata?JSON.stringify(state.metadata):undefined;
      if(value!==undefined&&value===metadata&&match===state.match_id){
        state.metadata=null;
        message.reuseMetadata=true;
      }
      metadata=value;
      match=state.match_id;
    }
    if(message)self.postMessage(message);
  };
};
