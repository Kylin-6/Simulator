const fs=require('node:fs'), path=require('node:path')
const root=path.resolve(__dirname,'../../build/duels')
fs.mkdirSync(path.join(root,'out'),{recursive:true})
process.chdir(root)
