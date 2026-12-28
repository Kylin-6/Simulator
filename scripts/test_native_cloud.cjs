const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),net=require('node:net');
const root=process.cwd(),dir=require('./test_directory.cjs')('tls-');
const ip=process.argv[2],openssl=process.argv[3]||'openssl';
const exe=path.resolve('player/target/release/artinx-player.exe');
process.chdir(dir);
fs.mkdirSync("scripts");fs.mkdirSync("frontend");fs.symlinkSync(path.join(root,"frontend/dist"),"frontend/dist","junction");
const ssl=s=>cp.execFileSync(openssl,s.split(' '),{windowsHide:true,stdio:'pipe'});
for(const name of ['server','ca']) ssl('req -x509 -newkey rsa:2048 -nodes -keyout '+name+'.key -out '+name+'.crt -days 1 -subj /CN='+name+(name==='server'?' -addext subjectAltName=IP:'+ip+' -addext basicConstraints=critical,CA:FALSE':''));
ssl('req -newkey rsa:2048 -nodes -keyout client.key -out client.csr -subj /CN=test');
ssl('x509 -req -in client.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 -out client.crt');
fs.copyFileSync('ca.crt','players.crt');fs.copyFileSync('server.crt','scripts/server.crt');
const code='X+& '+require('node:crypto').randomBytes(12).toString('hex');
fs.writeFileSync("host","test\n"+code);
fs.symlinkSync(path.join(root,'frontend/phone'),'frontend/phone','junction');
for(const file of ['cloud-cache.js','cloud-start.js'])
 fs.copyFileSync(path.join(root,'scripts',file),'scripts/'+file);
function web(route,{cookie,form,body,headers={}}={}){
 return new Promise((resolve,reject)=>{
 const origin='https://'+ip+':62719';
 const data=form?new URLSearchParams(form).toString():body?JSON.stringify(body):null;
 const req=require('node:https').request(origin+route,{ca:fs.readFileSync('server.crt'),method:data?'POST':'GET',headers:{
  ...headers,...(cookie?{cookie}:{}),...(data?{origin,'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{})}},r=>{
 const parts=[];r.on('data',d=>parts.push(d));r.on('end',()=>resolve({status:r.statusCode,
 location:r.headers.location,cookie:r.headers['set-cookie']?.[0].split(';')[0],value:Buffer.concat(parts).toString()}));
 });req.on('error',reject);req.end(data);
 })
}
fs.writeFileSync('room',code);fs.writeFileSync('room.artinx','ARTINX-ROOM-2\n'+fs.readFileSync('client.crt')+fs.readFileSync('client.key'));
let kids=[];
function start(args){const c=cp.spawn(exe,args,{stdio:['ignore','pipe','inherit'],windowsHide:true,env:{...process.env,ARTINX_ROOM_IP:ip,CREDENTIALS_DIRECTORY:dir,ARTINX_HOST_NETWORKS:ip+"/32"}});kids.push(c);return c}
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
const entry=await(await post(url+'api/local/cloud/connect',{code})).json();assert(entry.port);
for (const link of ['/soul','/soul/','/soul/index.html']) {
 const redirect=await web(link);
 assert.equal(redirect.status,307);
 assert.equal(redirect.location,'https://snowstain.github.io/Simulator/');
}
for(const path of ['site.js','files.json','notices.txt','license.txt','download/room.artinx','download/other','2734.webp'])
 assert.equal((await web('/soul/'+path)).status,404);
for(const file of ['ARTINX-Soul.zip','ARTINX-Soul-Online.exe','ARTINX-Soul-Online.app.zip'])
 assert.equal((await web('/soul/download/'+file)).location,'https://github.com/SnowStain/Simulator/releases/latest/download/'+file);
for(const platform of ['android','desktop'])
 assert.equal((await web('/api/room/'+platform+'/release.json')).location,'https://github.com/SnowStain/Simulator/releases/latest/download/'+platform+'-release.json');
assert.equal((await web('/api/lan/client')).status,401);
assert.equal((await web('/api/health')).status,401);
assert.equal((await web('/api/room/access',{form:{code:'bad'}})).status,403);
const {cookie,status:login}=await web('/api/room/access',{form:{code}});
assert.equal(login,303);
assert((await web('/',{cookie})).value.includes('game-resources'));
assert((await web('/',{cookie,headers:{'sec-ch-ua-mobile':'?1'}})).value.includes('/phone/assets/'));
assert.equal(JSON.parse((await web('/api/health',{cookie})).value).cloud,true);
const config=JSON.parse((await web('/api/lan/client',{cookie})).value);
assert.equal(config.health.cloud_client,true);
assert.equal(config.build,fs.readFileSync('frontend/dist/build.txt','utf8').trim());
assert.equal((await web('/api/local/hosting',{cookie})).status,403);
assert.equal((await web('/api/host/state',{cookie})).status,401);
const manager=await web('/api/host/login',{form:{username:'test',password:code}});
assert.equal(manager.status,303);
assert.equal((await web('/api/host/state',{cookie:manager.cookie})).status,200);
const desk=await web('/api/lan/desk',{cookie,body:{role:'referee',room_number:0,create:true}});
assert.equal(JSON.parse(desk.value).creation.owner,true);
const bridge='http://127.0.0.1:' +entry.port+'/api/';
assert.equal((await fetch(bridge+'host/state')).status,404);
const join=await(await post(bridge+'lan/join',{team:'blue',slot:7,model:2771,name:'test',room_number:1,create:false})).json();assert(join.player_id);assert(!join.players[0].host);
assert.equal((await post(bridge+'lan/ready',{player_id:join.player_id,ready:true})).status,200);
const panel='http://127.0.0.1:'+port+'/api/host/';
assert.equal((await post(bridge+'lan/start',{player_id:join.player_id})).status,409);
assert.equal((await web('/api/lan/desk',{cookie,body:{role:'start',room_number:1,create:false}})).status,200);
assert.equal((await fetch(panel+'state')).status,200);
const st=await(await post(bridge+'lan/state',{player_id:join.player_id})).json();assert(st.match);
const ws=new WebSocket(bridge.replace('http:','ws:')+'drive/ws');
ws.onopen=()=>ws.send(JSON.stringify({player_id:join.player_id,match_id:st.match.match_id,compact:true,flow:true}));
await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('no snapshot')),5000);ws.onmessage=e=>{if(JSON.parse(e.data).type==='snapshot'){clearTimeout(t);resolve()}}});ws.close();assert.equal((await web('/api/room/logout',{cookie,body:{}})).status,200);assert.equal((await web('/api/health',{cookie})).status,401);console.log('mTLS, invitation, panel, lobby and WebSocket OK');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>kids.forEach(c=>c.kill()));
