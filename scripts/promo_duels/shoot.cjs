const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn,execFileSync}=require('node:child_process'),{once}=require('node:events')
require('./work.cjs');const original=path.resolve('../soul-crossplay/sprint/source/build/soul-crossplay')
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const ff=execFileSync('python',['-c','import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())'],{encoding:'utf8',windowsHide:true}).trim()
const [mode='proof',input='all',where='proof',count='3',px]=process.argv.slice(2).filter(v=>v!=="--rune")
const width=+(px||(mode==='proof'?1152:1920)),height=width*9/16
const all=process.argv.includes('--rune')?require('./rune_shots.cjs'):require('./duels.cjs')
const shots=input==='all'?all:input.split(',').map(q=>all.find(s=>s.name===q))
if(shots.some(s=>!s))throw Error('unknown clip in '+input)
const mime={'.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.bin':'application/octet-stream','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.html':'text/html; charset=utf-8','.json':'application/json','.ttf':'font/ttf','.woff2':'font/woff2'}
const server=http.createServer((req,res)=>{
 let p=decodeURIComponent(req.url.split('?')[0]).slice(1)
 if(!p.match(/^[a-zA-Z0-9_\-.\/]*$/)||p.includes('..')){res.writeHead(404);return res.end()}
 // The stage requests this before opening any cockpit. Named runs use their own history.
 if(p==='rush/main/result-stats.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end('[]')}
 const base=p.startsWith('assets/')?'../../frontend/public':p.startsWith('rush/')?'.':
   p==='robotLod.bin'?'../../frontend/src':process.env.SOUL_BATTLE_STAGE||path.join(original,'flux/stage')
 const file=path.resolve(base,p||'index.html')
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){console.log('missing',p);res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Cache-Control':'private,max-age=3600','Content-Length':fs.statSync(file).size})
 fs.createReadStream(file).pipe(res)
})
const log=(...a)=>{console.log(...a);fs.appendFileSync(where+'/shoot.log',a.join(' ')+'\n')}
const pause=async()=>{while(fs.existsSync('pause'))await new Promise(resolve=>setTimeout(resolve,500))}
async function shoot(){
 fs.mkdirSync(where,{recursive:true})
 log('queued',input,new Date().toISOString())
 await pause()
 log('started',input,new Date().toISOString())
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const browser=await chromium.launch({headless:true,executablePath:edge,args:['--mute-audio','--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--force-high-performance-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-features=CalculateNativeWinOcclusion','--force-color-profile=srgb']})
 try{
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,locale:'zh-CN'})
 let err=null
 page.on('pageerror',e=>{err=e;log(String(e.stack).slice(0,520))})
 page.on('console',m=>{if(m.type()==='error'||m.text().includes('CONTEXT_LOST'))log(m.text().slice(0,600))})
 page.on('response',r=>{if(r.status()>=400)log(r.status(),r.url())})
 const url='http://127.0.0.1:'+server.address().port+'/'
 await page.goto(url,{waitUntil:'load'})
 await page.waitForFunction(()=>window.ok,null,{timeout:15000})
 const cdp=await page.context().newCDPSession(page)
 log('device',await page.evaluate(()=>{const ctx=document.createElement('canvas').getContext('webgl2');return ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}))
 for(const s of shots){
  await pause()
  const name=s.name,root=where+'/'+name
  if(mode==='take'&&!s.proof&&fs.existsSync(root+'.mkv')){log('keep',name);continue}
  const start=Date.now()
  const res=await page.evaluate(s=>window.loadShot(s),s)
  if(err)throw err
  log('ready',name,JSON.stringify(res.canvas),((Date.now()-start)/1000).toFixed(1),res.body.slice(0,74).replace(/\s+/g,' '))
  let ffproc,finished,failed;
  if(mode==='take'&&!s.proof){
    const codec=['-c:v','libx264','-preset','veryfast','-crf','10','-pix_fmt','yuv444p','-threads','8']
    const args=['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','60','-c:v','mjpeg','-i','-','-vf','scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv444p',...codec,'-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',root+'.partial.mkv']
    ffproc=spawn(ff,args,{windowsHide:true,stdio:['pipe','ignore','inherit']});finished=once(ffproc,'close')
    ffproc.stdin.on('error',e=>{failed=e})
  }
  const n=s.proof||(mode==='take'?s.n:+count)
  const start2=Date.now()
  const useCanvas=s.kind==='film'&&!s.count&&!s.go&&!s.title&&!s.decorate&&!s.hud
  for(let j=0;j<n;j++){
    await pause()
    const i=mode==='take'&&!s.proof?j:Math.round((s.n-1)*(n===1?.5:j/(n-1)))
    const base64=await page.evaluate(([i,tocanvas])=>{window.drawFilm(i);return tocanvas?window.courtCanvas.toDataURL('image/jpeg',.98).split(',')[1]:null},[i,useCanvas])
    if(err||failed)throw err||failed
    const data=base64||(await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:98,fromSurface:true,optimizeForSpeed:true})).data
    const bytes=Buffer.from(data,'base64')
    if(mode==='take'&&!s.proof){
      if(!ffproc.stdin.write(bytes))await once(ffproc.stdin,'drain')
      if(j%180===179)log('frame',name,j+1,Math.round((Date.now()-start2)/100)/10)
    }else fs.writeFileSync(root+'_'+j+'.jpg',bytes)
  }
  if(mode==='take'&&!s.proof){
    ffproc.stdin.end()
    if((await finished)[0]!==0)throw Error('encoding '+name)
    fs.renameSync(root+'.partial.mkv',root+'.mkv')
  }
  log('done',name,n,((Date.now()-start2)/1000).toFixed(2)+'s',Math.round(n*1000/(Date.now()-start2))+'fps')
 }
 }finally{await browser.close()}
}
shoot().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
