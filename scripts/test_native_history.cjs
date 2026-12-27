// Run against a fresh directory. No real player journal is opened by this test.
const {Database} = require('bun:sqlite');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const game = process.argv[2];
const exe = path.resolve(game || 'player/target/release', 'artinx-player' + (process.platform === 'win32' ? '.exe' : ''));
const dist = path.resolve(game || '.', 'frontend/dist');
fs.mkdirSync('build', {recursive: true});
const root = fs.mkdtempSync(path.resolve('build/history-test-'));
const old = path.join(root,'cup-data');
const journal = path.join(old,'arena.sqlite3');
const native = path.join(root,'native');
const id = '0123456789abcdef';
const current = id.repeat(2);
const metadata = {teams:{red:{version:'red'},blue:{version:'blue'}}};

async function session(lan, test) {
  const app = spawn(exe,['--port','0','--dist',dist,...(lan ? ['--lan'] : [])], {
    cwd:root, windowsHide:true, env:{...process.env,RMUC_USER_DATA:root},
    stdio:['ignore','pipe','pipe']
  });
  try {
    const [data] = await once(app.stdout, 'data', {signal:AbortSignal.timeout(15000)});
    const url = String(data).trim().split(' ').pop()+'api/';
    await test((route, options) => fetch(url+route,options));
  } finally {app.kill();}
}

async function run(){
  fs.mkdirSync(native);
  fs.writeFileSync(path.join(native,current+'.record'),JSON.stringify({id:current,metadata,created:1}));
  await session(false, async api=>{
    assert.equal((await (await api('matches')).json()).length,1);
    assert(!fs.existsSync(journal));
    for(const name of ['replays','videos'])fs.mkdirSync(path.join(old,name),{recursive:true});
    fs.writeFileSync(journal,'invalid');
    assert.equal((await (await api('matches')).json()).length,1);
    fs.renameSync(journal,journal+'.bad');
    const db=new Database(journal);
    db.run('CREATE TABLE matches(id TEXT PRIMARY KEY,created_at TEXT,status TEXT,metadata TEXT,result TEXT,replay_path TEXT,error TEXT,video_path TEXT)');
    db.run('INSERT INTO matches VALUES(?,?,?,?,?,?,?,?)',[id,'2026-01-02T03:04:05+00:00','finished',JSON.stringify(metadata),'{}','/previous/replays/'+id+'.json',null,'/previous/videos/'+id+'.mp4']);
    db.close();
    const before=fs.readFileSync(journal);
    assert.deepEqual(await (await api('replays')).json(),[]);
    fs.writeFileSync(path.join(old,'replays',id+'.json'),'{"frames":[]}');
    fs.writeFileSync(path.join(old,'videos',id+'.mp4'),'0123456789');
    const rows=await (await api('matches')).json();
    assert.deepEqual(rows.map(r=>r.id),[id,current]);
    assert(rows[0].read_only && rows[0].has_video && rows[0].has_replay);
    assert(!('replay_path' in rows[0]) && !('video_path' in rows[0]));
    assert.deepEqual(await (await api('matches/'+id)).json(),rows[0]);
    assert.equal((await api('matches/'+id,{method:'DELETE'})).status,404);
    assert.deepEqual(await (await api('replays/'+id)).json(),{frames:[]});
    const video=await api('matches/'+id+'/video',{headers:{range:'bytes=2-4'}});
    assert.equal(video.status,206);
    assert.equal(await video.text(),'234');
    assert.deepEqual(fs.readFileSync(journal),before);
  });
  await session(true, async api=>{
    for (const route of ['matches','matches/'+id,'replays/'+id,'matches/'+id+'/video']) {
      assert.equal((await api(route)).status,404);
    }
  });
  console.log('Native history, read-only import, playback, range and LAN isolation passed');
}
run().catch(error=>{console.error(error);process.exitCode=1});
