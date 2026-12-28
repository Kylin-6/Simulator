export function read(b){
  const end=20+b.readUInt32LE(12),doc=JSON.parse(b.toString('utf8',20,end))
  const data=doc.bufferViews.map(v=>b.subarray(end+8+(v.byteOffset??0),end+8+(v.byteOffset??0)+v.byteLength))
  return {doc,data,node:name=>doc.nodes.find(n=>n.name===name)}
}
export function pack(doc,data){
  let size=0
  const chunks=[]
  data.forEach((b,i)=>{
    Object.assign(doc.bufferViews[i],{byteOffset:size,byteLength:b.length})
    const pad=Buffer.alloc((-b.length)&3)
    chunks.push(b,pad)
    size+=b.length+pad.length
  })
  doc.buffers[0].byteLength=size
  const json=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((-json.length)&3,32),len=json.length+pad.length
  const words=(...v)=>Buffer.from(Uint32Array.from(v).buffer)
  return Buffer.concat([words(0x46546c67,2,len+size+28,len,0x4e4f534a),json,pad,words(size,0x004e4942),...chunks])
}

