const fs=require('node:fs'),crypto=require('node:crypto');
const files={};
for(const file of fs.readdirSync('frontend/phone/assets').sort()){
  if(!/\.(js|css|bin)$/.test(file))continue;
  const bytes=fs.readFileSync('frontend/phone/assets/'+file);
  files['phone/assets/'+file]=[crypto.createHash('sha256').update(bytes).digest('hex'),bytes.length];
}
fs.writeFileSync('frontend/phone/release.json',JSON.stringify(files));
