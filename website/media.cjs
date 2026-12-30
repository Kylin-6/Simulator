const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const path=require('node:path');
const cache=new Map();
module.exports=function mediaFile(file){
  if(!cache.has(file)){
    const digest=createHash('sha256').update(readFileSync(path.join(__dirname,'media',file))).digest('hex').slice(0,12);
    const {name,ext}=path.parse(file);
    cache.set(file,name+'.'+digest+ext);
  }
  return cache.get(file);
};
