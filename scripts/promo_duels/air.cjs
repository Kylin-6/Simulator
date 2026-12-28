/* Re-render two aircraft sequences from the same local stage as shoot.cjs.
   node scripts/promo_duels/air.cjs [proof|take] [dart|drone]
   python scripts/promo_duels/air_check.py */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http')
const {once}=require('node:events'), {execFileSync,spawn}=require('node:child_process')
const {chromium}=require('playwright')
require('./work.cjs')
const original=path.resolve('../soul-crossplay/sprint/source/build/soul-crossplay')
const ff=execFileSync('python',['-c','import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())'],{encoding:'utf8',windowsHide:true}).trim()
const [mode='proof',only]=process.argv.slice(2)
const take=mode==='take',width=take?1920:768,height=width*9/16
const aircraft='red-6-d2'
const sequences={
 drone:[
  {at:137.2,n:90,id:aircraft,angle:[135,169],r:[.54,.72],h:[.19,.12],fov:40},
  {at:138.7,n:141,id:aircraft,onboard:true,fov:78,near:.01,sat:0},
  {at:144.75,n:249,eye:[[26.73,26.53],[6.8,7.65],[2.32,2.16]],look:[25.68,7.36,1.52],fov:36},
 ],
 dart:[
  {at:34.3,n:108,eye:[[3.34,2.79],[1.43,.82],[2.89,1.63]],look:[.89,.84,1.17],fov:54},
  {at:36.1,n:96,eye:[[2.46,2.08],[1.04,1.24],[.94,1.12]],look:[.9,.8,1.045],fov:35},
  {at:37.7,n:108,dart:'red',offset:[[-.78,-.93,-1.04],[.73,.64,.3],[.06,.3,.82]],aim:[.06,0,0],fov:[35,31,41]},
  {at:39.71,n:54,eye:[[2.82,2.45],[.82,1.08],[1.7,1.97]],look:[.9,.8,1.045],fov:42},
  {at:40.61,n:114,dart:'red',onboard:true,fov:64,near:.01},
 ]
}
const mime={'.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.bin':'application/octet-stream','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.html':'text/html; charset=utf-8','.json':'application/json','.ttf':'font/ttf','.woff2':'font/woff2'}
const server=http.createServer((req,res)=>{
 const p=decodeURIComponent(req.url.split('?')[0]).slice(1)||'index.html'
 if(!/^[a-zA-Z0-9_\-./]+$/.test(p)||p.includes('..')){res.writeHead(404);return res.end()}
 const base=p.startsWith('assets/')?'../../frontend/public':p.startsWith('rush/')?original:p==='robotLod.bin'?'../../frontend/src':process.env.SOUL_BATTLE_STAGE||path.join(original,'flux/stage')
 const file=path.resolve(base,p)
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){console.log('missing',p);res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Content-Length':fs.statSync(file).size})
 fs.createReadStream(file).pipe(res)
})
function poses(s){
 // Source snapshots are interpolated on the director's timeline. Use the
 // drone optics from commandView.ts and the dart tip axis from dartCamera.ts.
 const dir=path.join(original,'rush',s.run),{dt}=require(path.join(dir,'init.json'))
 const frame=i=>require(path.join(dir,Math.floor((i-1)/100)+'.json'))[(i-1)%100]
 let yaw
 return Array.from({length:s.n},(_,i)=>{
  const n=(s.at+i/60)/dt,b=Math.ceil(n-1e-7),a=b-1,f=n-a
  const blend=(x,y)=>x.map((v,j)=>v+(y[j]-v)*f)
  if(s.dart){
   const flight=k=>frame(k).darts.red.flights[0],prev=flight(a),next=flight(b)
   if(!next||prev.fired!==next.fired)throw Error('outside flight')
   const eye=blend(prev.position,next.position),v=blend(prev.direction,next.direction)
   return {eye,look:eye.map((x,j)=>x+v[j])}
  }
  const drone=k=>frame(k).robots.find(r=>r.id==='red-6').drones.find(d=>d.id===aircraft)
  const prev=drone(a),next=drone(b)
  if(next.state!=='flying')throw Error('drone not in flight')
  // Field x,y,z to world x,z,y is a reflection; reverse quaternion signs.
  const [x,y,z,w]=blend(prev.quaternion,next.quaternion)
  const bearing=Math.atan2(2*(x*y+w*z),1-2*(z*z+y*y))
  yaw??=bearing
  yaw+=Math.max(-1.4/60,Math.min(1.4/60,Math.atan2(Math.sin(bearing-yaw),Math.cos(bearing-yaw))*(1-Math.exp(-3/60))))
  const xyz=d=>[d.x,d.y,d.z],eye=blend(xyz(prev),xyz(next))
  return {eye,look:[eye[0]+Math.cos(yaw),eye[1]+Math.sin(yaw),eye[2]-Math.tan(.24)]}
 })
}
async function render(){
 fs.mkdirSync('air',{recursive:true})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',args:['--mute-audio','--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--force-high-performance-gpu','--force-color-profile=srgb']})
 try{
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,locale:'zh-CN'})
 let error
 page.on('pageerror',e=>{error=e;console.error(e)})
 await page.goto('http://127.0.0.1:'+server.address().port+'/')
 await page.waitForFunction(()=>window.ok)
 for(const [key,shots] of Object.entries(sequences)){
  if(only&&key!==only)continue
  let enc,finished
  if(take){
   enc=spawn(ff,['-loglevel','error','-y','-f','image2pipe','-framerate','60','-c:v','mjpeg','-i','-','-vf','scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv444p','-c:v','libx264','-preset','veryfast','-crf','10','-threads','6','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','air/'+key+'.mkv'],{windowsHide:true,stdio:['pipe','ignore','inherit']})
   finished=once(enc,'close')
  }
  try{
  for(const [index,shot] of shots.entries()){
   const s={kind:'film',run:key==='dart'?'special':'main',name:key+index,aim:[0,0,0],speed:1,blur:0,halo:1,...shot}
   const frames=s.onboard?poses(s):null
   if(frames){delete s.dart;Object.assign(s,frames[0])}
   await page.evaluate(s=>window.loadShot(s),s)
   if(error)throw error
   const total=take?s.n:12
   for(let j=0;j<total;j++){
    const i=take?j:Math.round((s.n-1)*j/(total-1))
    const img=await page.evaluate(([i,pose])=>{
     if(pose){
      Object.assign(window.shot,pose)
      if(window.shot.id)window.stage.scene.getObjectByName(window.shot.id).traverse(o=>o.layers.disableAll())
     }
     window.drawFilm(i)
     return window.courtCanvas.toDataURL('image/jpeg',.98).split(',')[1]
    },[i,frames?.[i]])
    if(error)throw error
    const bytes=Buffer.from(img,'base64')
    if(take){if(!enc.stdin.write(bytes))await once(enc.stdin,'drain')}
    else fs.writeFileSync('air/'+s.name+'_'+j+'.jpg',bytes)
   }
   if(s.id&&s.onboard)await page.evaluate(id=>window.stage.scene.getObjectByName(id).traverse(o=>o.layers.enable(0)),s.id)
   console.log('done',s.name,total)
  }
  }finally{if(take)enc.stdin.end()}
  if(take){
   if((await finished)[0]!==0)throw Error('encode failed')
   fs.renameSync('air/'+key+'.mkv','out/'+key+'.mkv')
  }
 }
 }finally{await browser.close()}
}
render().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
