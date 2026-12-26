import {build as bundle} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {data,build} from './models.mjs'
import {specials,clipPose} from './trial.mjs'
import * as T from 'three'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
export const out=new URL('../../build/tunnel-trio/',import.meta.url)
const read=file=>readFileSync(file,'utf8')
mkdirSync(new URL('views/',out),{recursive:true})
const atlas=new URL('frames.json',out)
if(!existsSync(atlas)||process.argv.includes('--frames')){
 const ff=execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim()
 const frames={}
 for(const {key} of data){
  const shots=JSON.parse(read(new URL('source/'+key+'.json',out)))
  frames[key]=shots.frames.map(({file,time,label})=>{
   const src=fileURLToPath(new URL('source/'+file,out))
   const jpg=execFileSync(ff,['-loglevel','error','-i',src,'-vf','scale=860:-2','-q:v','4','-vcodec','mjpeg','-frames:v','1','-f','image2pipe','-'])
   return {time,label,img:'data:image/jpeg;base64,'+jpg.toString('base64')}
  })
 }
 writeFileSync(atlas,JSON.stringify(frames))
}
const matched=new URL('matched.json',out)
if(!existsSync(matched)||process.argv.includes('--frames')){
 const ff=execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim()
 const details=JSON.parse(read(new URL('details/index.json',out)))
 const groups=[
  [[125,.76,.065,0,1,'侧灯条'],[531,2.38,.26,0,1,'银色立柱'],[711,1.3,.165,0,1,'枪管两侧']],
  [979,981,983,985,987,989,991].map((j,k)=>[j,.50,.125,k/6,1,'横滚 '+(k+1)+' / 7']),
  [[195,1.57,.105,0,1,'正面轮廓'],[945,2.45,.25,0,1,'瞄具抬起'],[961,2.45,.25,0,0,'向侧面收起'],[1244,.23,1.32,.5,1,'俯视上装']]
 ]
 writeFileSync(matched,JSON.stringify(groups.map((list,i)=>list.map(([num,az,el,fold,sight,label])=>{
  const id=data[i].key+'-'+num
  const src=fileURLToPath(new URL('details/'+id+'.jpg',out))
  const jpg=execFileSync(ff,['-loglevel','error','-i',src,'-vf','scale=942:-2','-q:v','3','-vcodec','mjpeg','-frames:v','1','-f','image2pipe','-'])
  return {time:details[id].seconds,label,az,el,fold,sight,img:'data:image/jpeg;base64,'+jpg.toString('base64')}
 }))))
}
const result=await bundle({entryPoints:[fileURLToPath(new URL('./app.mjs',import.meta.url))],write:false,bundle:true,minify:true,format:'iife',target:'es2022',charset:'utf8'})
const script='const FRAMES='+read(atlas)+',MATCHES='+read(matched)+';'+result.outputFiles[0].text
const html=read(new URL('index.html',import.meta.url)).replace('/*BUNDLE*/',()=>script.replaceAll('</script','<\\/script'))
writeFileSync(new URL('index.html',out),html)
console.log('HTML',html.length)
globalThis.FileReader=class{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}}
if(!process.argv.includes('--html'))for(const info of data){
 const {index:i,key,duration}=info,{root,pose}=build(i)
 const joints=[]
 root.traverse(o=>{if(o.isGroup&&o!==root)joints.push(o)})
 const clips={Cycle:6.25,Lower:duration,Traverse:2,Rise:duration,[['Jump','FourAxis','Suspension'][i]]:specials[i]}
 if(i===2)clips.Sight=2
 const animations=Object.entries(clips).map(([name,secs])=>{
  pose()
  const times=[],tracks=joints.flatMap(node=>['position','quaternion'].map(prop=>({node,prop,v:[],rest:node[prop].toArray()})))
  const n=Math.ceil(secs*(name==='Jump'?240:60))
  for(let j=0;j<=n;j++){
   const at=j*secs/n;times.push(at);pose(clipPose(i,name,at))
   for(const {node,prop,v} of tracks){
    const q=node[prop].toArray()
    if(prop==='quaternion'&&j>0&&q.reduce((a,x,k)=>a+x*v[v.length-4+k],0)<0)q.forEach((x,k)=>q[k]=-x)
    v.push(...q)
   }
  }
  const keys=tracks.filter(({v,rest})=>v.some((x,k)=>Math.abs(x-rest[k%rest.length])>1e-7)).map(({node,prop,v})=>{
   const K=prop==='position'?T.VectorKeyframeTrack:T.QuaternionKeyframeTrack
   return new K(node.name+'.'+prop,times,v).optimize()
  })
  return new T.AnimationClip(name,secs,keys)
 })
 pose()
 const buf=await new GLTFExporter().parseAsync(root,{binary:true,trs:true,animations})
 writeFileSync(new URL(key+'.glb',out),new Uint8Array(buf))
 console.log(key,buf.byteLength,joints.length,animations.map(a=>a.name))
}
