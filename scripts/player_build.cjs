// Shared build identity for the room and the installed player.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const root = path.resolve('frontend/dist');
if (process.argv.includes('--rust')) {
  const args = ['rustc','--locked','--release','--manifest-path','player/Cargo.toml'];
  const rust = (...args) => execFileSync('rustc', args, {encoding:'utf8'}).trim();
  if (rust('-vV').split(/\r?\n/).includes('host: x86_64-pc-windows-gnu')) {
    const local=path.resolve('build/zig-tools/ziglang/zig.exe');
    const zig=process.env.ARTINX_ZIG || Bun.which('zig') || (fs.existsSync(local)?local:null);
    if (zig && !process.env.CC && (!Bun.which('gcc') || !Bun.which('dlltool'))) {
      const tools=path.resolve('build/native-tools');
      fs.mkdirSync(tools,{recursive:true});
      const cc=path.join(tools,'cc.exe');
      if (!fs.existsSync(cc) || fs.statSync('scripts/zig_tool.rs').mtimeMs>fs.statSync(cc).mtimeMs) {
        rust('scripts/zig_tool.rs','-o',cc);
        for(const name of ['ar.exe','dlltool.exe'])fs.copyFileSync(cc,path.join(tools,name));
      }
      Object.assign(process.env,{ARTINX_ZIG:zig,CC:cc,AR:path.join(tools,'ar.exe'),PATH:tools+path.delimiter+process.env.PATH});
    }
    const linker = path.join(rust('--print','sysroot'),'lib/rustlib/x86_64-pc-windows-gnu/bin/rust-lld.exe');
    args.push('--','-C','linker='+linker,'-C','linker-flavor=ld.lld');
  }
  execFileSync('cargo',args,{stdio:'inherit',env:{...process.env}});
} else {
  // Offline first-person tutorial uses the same simulator as browser and phone.
  const target='wasm32-unknown-unknown';
  execFileSync('cargo',['build','--locked','--release','--target',target,'--manifest-path','android/engine/Cargo.toml'],{stdio:'inherit'});
  fs.mkdirSync(path.join(root,'assets/guide'),{recursive:true});
  fs.copyFileSync(path.join('android/engine/target',target,'release/soul_mobile.wasm'),path.join(root,'assets/guide/engine.bin'));
  require('./compact_assets.cjs').compactAssets(root);
  const files = ['client.html','host.html','index.html'].filter(p=>fs.existsSync(path.join(root,p)));
  const queue = [...files], chunks = new Set();
  for (const p of fs.readdirSync(path.join(root,'assets'),{recursive:true,withFileTypes:true})) {
    if (!p.isFile() || p.name.includes('-custom.')) continue;
    const key=path.relative(root,path.join(p.parentPath,p.name)).split(path.sep).join('/');
    if (/^assets\/[^/]+\.(js|css|bin)$/.test(key)) chunks.add(key);
    else files.push(key);
  }
  while (queue.length) {
    const data=fs.readFileSync(path.join(root,queue.pop()));
    for (const key of chunks) if (data.includes(path.basename(key))) {
      chunks.delete(key);
      files.push(key);
      if (!key.endsWith('.bin')) queue.push(key);
    }
  }
  const sha=createHash('sha256'), entries={};
  for(const key of files.sort()) {
    sha.update(key+'\0');
    const bytes=fs.readFileSync(path.join(root,key));
    const digest=createHash('sha256').update(bytes).digest();
    sha.update(digest);
    if (key==='index.html'||(key.startsWith('assets/')&&!key.endsWith('.html'))) entries[key]=[digest.toString('hex'),bytes.length];
  }
  const build=sha.digest('hex');
  fs.writeFileSync(path.join(root,'build.txt'),build+'\n');
  fs.writeFileSync(path.join(root,'release.json'),JSON.stringify({build,version:require('../package.json').version,files:entries})+'\n');
}
