'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {version,product,verify}=require('./update.cjs');
const [secret,out]=process.argv.slice(2);
const info={product,version};
info.signature=crypto.sign(null,Buffer.from(JSON.stringify(info)),fs.readFileSync(secret)).toString('base64');
verify(info);
fs.writeFileSync(out,JSON.stringify(info)+'\n');
