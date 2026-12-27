const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),net=require('node:net');
const root=process.cwd(),dir=fs.mkdtempSync(path.resolve('build/tls-'));
const ip=process.argv[2],openssl=process.argv[3]||'openssl';
const exe=path.resolve('player/target/release/artinx-player.exe');
process.chdir(dir);
fs.mkdirSync("scripts");fs.mkdirSync("frontend");fs.symlinkSync(path.join(root,"frontend/dist"),"frontend/dist","junction");
const ssl=s=>cp.execFileSync(openssl,s.split(' '),{windowsHide:true,stdio:'pipe'});
for(const name of ['server','ca']) ssl('req -x509 -newkey rsa:2048 -nodes -keyout '+name+'.key -out '+name+'.crt -days 1 -subj /CN='+name+(name==='server'?' -addext subjectAltName=IP:'+ip+' -addext basicConstraints=critical,CA:FALSE':''));
ssl('req -newkey rsa:2048 -nodes -keyout client.key -out client.csr -subj /CN=test');
ssl('x509 -req -in client.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 -out client.crt');
fs.copyFileSync('ca.crt','players.crt');fs.copyFileSync('server.crt','scripts/server.crt');
const code=String(require('node:crypto').randomInt(10000000,99999999));
fs.writeFileSync('room',code);fs.writeFileSync('room.artinx','ARTINX-ROOM-1 '+code+'\n'+fs.readFileSync('client.crt')+fs.readFileSync('client.key'));
let kids=[];
function start(args){const c=cp.spawn(exe,args,{stdio:['ignore','pipe','inherit'],windowsHide:true,env:{...process.env,ARTINX_ROOM_IP:ip,CREDENTIALS_DIRECTORY:dir}});kids.push(c);return c}
async function run(){
const port=await new Promise(resolve=>{const srv=net.createServer();srv.listen(0,ip,()=>{const p=srv.address().port;srv.close(()=>resolve(p))})});
fs.writeFileSync('scripts/cloud-address.txt','https://'+ip+':'+port+'/');
start(['--room','--port',String(port)]);
const local=start(['--port','0']);
const url=await new Promise((resolve,reject)=>{local.once('exit',reject);local.stdout.once('data',d=>resolve(String(d).trim().split(' ').pop()))});
console.log(url);
const post=(url,data)=>fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
const denied=await post(url+'api/local/cloud/connect',{code:'00000000'});assert.equal(denied.status,409);
const status=await(await fetch(url+'api/local/cloud')).json();console.log(status);assert(status.online);
const entry=await(await post(url+'api/local/cloud/connect',{})).json();assert(entry.port);
const bridge='http://127.0.0.1:'+entry.port+'/api/';
assert.equal((await fetch(bridge+'host/state')).status,404);
const join=await(await post(bridge+'lan/join',{team:'blue',slot:7,model:2771,name:'test'})).json();assert(join.player_id);
assert.equal((await post(bridge+'lan/ready',{player_id:join.player_id,ready:true})).status,200);
const panel='http://127.0.0.1:'+port+'/api/host/';
assert.equal((await post(panel+'start',{})).status,200);
const st=await(await post(bridge+'lan/state',{player_id:join.player_id})).json();assert(st.match);
const ws=new WebSocket(bridge.replace('http:','ws:')+'drive/ws');
ws.onopen=()=>ws.send(JSON.stringify({player_id:join.player_id,match_id:st.match.match_id,compact:true,flow:true}));
await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('no snapshot')),5000);ws.onmessage=e=>{if(JSON.parse(e.data).type==='snapshot'){clearTimeout(t);resolve()}}});ws.close();console.log('mTLS, invitation, panel, lobby and WebSocket OK');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>kids.forEach(c=>c.kill()));
