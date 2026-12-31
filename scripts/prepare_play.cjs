const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');

const run = (...args) => execFileSync(process.execPath, args, {stdio:'inherit'});
const cache = 'build/play-inputs.json';
fs.mkdirSync('build', {recursive:true});
let saved = {};
try { saved = JSON.parse(fs.readFileSync(cache,'utf8')); }
catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; }

function fingerprint(files) {
  const hash = createHash('sha256');
  function visit(file) {
    const stat = fs.statSync(file, {bigint:true});
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(file).sort()) visit(path.join(file,name));
    } else {
      hash.update(JSON.stringify([file,String(stat.size),String(stat.mtimeNs)]));
    }
  }
  files.forEach(visit);
  return hash.digest('hex');
}

const deps = fingerprint(['package.json','bun.lock','bunfig.toml']);
if (saved.deps !== deps || !fs.existsSync('node_modules/.bin/vite.exe') || !fs.existsSync('node_modules/.bin/tsc.exe')) {
  run('install','--frozen-lockfile');
}
const native = fingerprint(['simulation/src','simulation/Cargo.toml','simulation/Cargo.lock',
  'player/Cargo.toml','player/Cargo.lock','player/catalog.json','config','android/res/raw/artinx_room.crt','scripts/player_build.cjs','scripts/zig_tool.rs']);
const web = fingerprint(['android/engine/src','android/engine/Cargo.toml','android/engine/Cargo.lock','simulation/src','simulation/Cargo.toml',
  'frontend/public','frontend/assets','frontend/src','frontend/index.html',
  'frontend/host.html','frontend/client.html','frontend/tsconfig.json','frontend/vite.config.ts',
  'scripts/compact_assets.cjs','scripts/check_display.cjs','scripts/player_build.cjs','config','player/catalog.json']);
const exe = 'player/target/release/artinx-player.exe';
if (saved.native !== native || !fs.existsSync(exe) || saved.exe !== fingerprint([exe])) run('run','build:player');
const dist = 'frontend/dist';
if (saved.deps !== deps || saved.web !== web || !fs.existsSync(dist) || saved.dist !== fingerprint([dist])) run('run','build');
for (const file of [exe,dist+'/index.html',dist+'/build.txt',dist+'/release.json']) fs.accessSync(file);
const state = {deps,native,web,exe:fingerprint([exe]),dist:fingerprint([dist])};
if (JSON.stringify(state) !== JSON.stringify(saved)) fs.writeFileSync(cache, JSON.stringify(state));
