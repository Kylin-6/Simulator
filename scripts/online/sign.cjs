'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {version,product,verify}=require('./update.cjs');
const [secret,out]=process.argv.slice(2);
const info={product,version};
info.signature=crypto.sign(null,Buffer.from(JSON.stringify(info)),fs.readFileSync(secret)).toString('base64');
verify(info);
if(process.argv.includes('--delta')){
  const path=require('node:path');
  info.delta=JSON.parse(require('node:child_process').execFileSync('python',['-B',path.join(__dirname,'delta.py'),path.dirname(out)]));
  info.deltaSignature=crypto.sign(null,Buffer.from(JSON.stringify([product,version,info.delta])),fs.readFileSync(secret)).toString('base64');
}
fs.writeFileSync(out,JSON.stringify(info)+'\n');
