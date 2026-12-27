const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {compactGlb}=require('./compact_assets.cjs');

function unpack(bytes){
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString('utf8',20,end));
  const bin=bytes.subarray(end+8);
  assert.equal(bytes.readUInt32LE(end),bin.length);
  delete doc.buffers[0].byteLength;
  const views=doc.bufferViews.map(v=>{
    const start=v.byteOffset??0;
    delete v.byteOffset;
    assert.equal(start%4,0);
    assert.ok(start+v.byteLength<=bin.length);
    return bin.subarray(start,start+v.byteLength);
  });
  return {doc,views};
}

test('packing preserves every GLB descriptor and view byte',()=>{
  const root=path.resolve(__dirname,'../frontend/public/assets');
  let saved=0;
  for(const name of fs.readdirSync(root,{recursive:true})){
    if(!name.endsWith('.glb'))continue;
    const src=fs.readFileSync(path.join(root,name)),out=compactGlb(src);
    if(src===out)continue;
    const before=unpack(src),after=unpack(out);
    assert.deepEqual(after.doc,before.doc,name);
    before.views.forEach((data,i)=>assert.ok(data.equals(after.views[i]),name+' view '+i));
    saved+=src.length-out.length;
  }
  assert.ok(saved>0);
});
