// The 305 and 2771 have identical GunPitch_CAD interfaces. Copy only the
// two CAD primitives. All other buffers, pivots and calibration stay on 305.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {builtin_skins}=require('../player/catalog.json')['drive/models'];
const file=id=>'frontend/public'+builtin_skins.find(s=>s.id===id).asset;
function read(id){
  const bytes=fs.readFileSync(file(id)),end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString('utf8',20,end));
  const node=name=>doc.nodes.find(n=>n.name===name);
  const head=node('GunPitch_CAD'),pitch=node('GunPitch');
  assert.ok(pitch.children.includes(doc.nodes.indexOf(head)));
  const data=doc.bufferViews.map(v=>{
    const start=end+8+(v.byteOffset??0);
    return bytes.subarray(start,start+v.byteLength);
  });
  return {doc,head,pitch,data,primitives:doc.meshes[head.mesh].primitives};
}
const base=read('balance'),donor=read('dogleg-three'),{doc,data}=base;
assert.ok(base.pitch.translation.every((x,i)=>Math.abs(x-donor.pitch.translation[i])<1e-9));
assert.deepEqual(base.head.translation,donor.head.translation);
assert.equal(donor.head.extras.friction_wheels,3);
base.head.extras=donor.head.extras;
function copy(i,j){
  const a=doc.accessors[i],b=donor.doc.accessors[j],index=a.bufferView;
  assert.equal(doc.accessors.filter(x=>x.bufferView===index).length,1);
  doc.accessors[i]={...b,bufferView:index};
  doc.bufferViews[index]={...donor.doc.bufferViews[b.bufferView]};
  data[index]=donor.data[b.bufferView];
}
assert.equal(base.primitives.length,donor.primitives.length);
base.primitives.forEach((p,i)=>{
  const q=donor.primitives[i];
  assert.deepEqual(doc.materials[p.material],donor.doc.materials[q.material]);
  assert.deepEqual(Object.keys(p.attributes),Object.keys(q.attributes));
  copy(p.indices,q.indices);
  for(const k of Object.keys(p.attributes))copy(p.attributes[k],q.attributes[k]);
});
let length=0;
const parts=[];
doc.bufferViews.forEach((v,i)=>{
  v.byteOffset=length;
  const padding=(-v.byteLength)&3;
  parts.push(data[i],Buffer.alloc(padding));
  length+=v.byteLength+padding;
});
doc.buffers[0].byteLength=length;
const json=Buffer.from(JSON.stringify(doc)),size=(json.length+3)&~3;
const header=Buffer.alloc(size+28,32);
[0x46546c67,2,header.length+length,size,0x4e4f534a].forEach((n,i)=>header.writeUInt32LE(n,i*4));
json.copy(header,20);
header.writeUInt32LE(length,size+20);
header.writeUInt32LE(0x004e4942,size+24);
fs.writeFileSync(file('balance-three'),Buffer.concat([header,...parts]));
