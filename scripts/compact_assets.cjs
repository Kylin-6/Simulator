// Run on Vite's output only, before computing the shared client/host fingerprint.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

function compactGlb(src) {
  if (src.readUInt32LE(0)!==0x46546c67 || src.readUInt32LE(4)!==2 ||
      src.readUInt32LE(12)+28>src.length || src.readUInt32LE(16)!==0x4e4f534a) return src;
  const end=20+src.readUInt32LE(12);
  const doc=JSON.parse(src.toString('utf8',20,end));
  if (doc.buffers?.length!==1 || doc.buffers[0].uri || !doc.bufferViews ||
      src.readUInt32LE(end+4)!==0x004e4942 || end+8+src.readUInt32LE(end)!==src.length ||
      doc.extensionsUsed?.some(name=>name!=='KHR_materials_emissive_strength')) return src;
  const original=src.subarray(end+8);
  const seen=new Map(), pieces=[];
  let size=0;
  for (const view of doc.bufferViews) {
    const offset=view.byteOffset??0;
    if (view.buffer!==0 || offset%4 || offset+view.byteLength>original.length) return src;
    const data=original.subarray(offset,offset+view.byteLength);
    const hash=createHash('sha256').update(data).digest('hex');
    const prev=seen.get(hash);
    if (prev && prev.data.equals(data)) {
      view.byteOffset=prev.offset;
      continue;
    }
    view.byteOffset=size;
    seen.set(hash,{data,offset:size});
    const pad=(4-data.length%4)%4;
    pieces.push(data,Buffer.alloc(pad));
    size+=data.length+pad;
  }
  if (size>=original.length) return src;
  doc.buffers[0].byteLength=size;
  const json=Buffer.from(JSON.stringify(doc));
  const length=json.length+(4-json.length%4)%4;
  const head=Buffer.alloc(28+length,32);
  src.copy(head,0,0,20);
  head.writeUInt32LE(head.length+size,8);
  head.writeUInt32LE(length,12);
  json.copy(head,20);
  head.writeUInt32LE(size,20+length);
  head.writeUInt32LE(0x004e4942,24+length);
  return Buffer.concat([head,...pieces]);
}

function compactAssets(root) {
  const dir=path.join(root,'assets');
  require('./check_display.cjs')(dir);
  for (const name of ['soul-theme','highlight-theme','match-theme','mvp-theme','pick-theme','results-theme','summoning-glory']) {
    const base=path.join(dir,'audio',name);
    if (!fs.statSync(base+'.mp3').size) throw Error('Missing MP3: '+name);
    fs.rmSync(base+'.m4a',{force:true});
  }
  for (const name of fs.readdirSync(dir,{recursive:true})) {
    if (!name.endsWith('.glb')) continue;
    const file=path.join(dir,name);
    const src=fs.readFileSync(file), out=compactGlb(src);
    if (src!==out) fs.writeFileSync(file,out);
  }
}
module.exports={compactAssets,compactGlb};
