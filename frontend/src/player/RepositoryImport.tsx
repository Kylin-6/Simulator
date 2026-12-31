import {useEffect,useRef,useState} from 'react';
import robots from '../../../config/robot_repository.json';
import type {Catalog} from './formation';

const repo='SnowStain/ARTINX-Soul-Robots';
const site='https://github.com/'+repo;
type Asset={file:string;size:number;sha256:string};

async function read(ref:string,path:string,limit:number,signal:AbortSignal){
  const full=encodeURIComponent(path);
  const sources=[
    'https://raw.githubusercontent.com/'+repo+'/'+ref+'/'+full,
    'https://api.github.com/repos/'+repo+'/contents/'+full+'?ref='+encodeURIComponent(ref),
  ];
  for(const [i,url] of sources.entries()){
    try{
      const timeout=AbortSignal.timeout(30000);
      const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,timeout]),
        headers:i?{Accept:'application/vnd.github.raw+json'}:{}});
      if(!response.ok||!response.body)throw Error('GitHub 返回 '+response.status);
      const reader=response.body.getReader();
      const chunks:Uint8Array<ArrayBuffer>[]=[];
      let bytes=0;
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        bytes+=value.byteLength;
        if(bytes>limit){await reader.cancel();throw Error('文件大小超过限制');}
        chunks.push(new Uint8Array(value));
      }
      return new Blob(chunks);
    }catch(e){if(signal.aborted||i)throw e;}
  }
  throw Error('无法连接机体仓库');
}
async function download(ref:string,asset:Asset,signal:AbortSignal){
  if(!Number.isSafeInteger(asset.size)||asset.size<=0||asset.size>32000000)throw Error('文件大小无效或超过 32 MB');
  const blob=await read(ref,asset.file,asset.size,signal);
  if(blob.size!==asset.size)throw Error('下载不完整');
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  const digest=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  if(digest!==asset.sha256)throw Error('文件校验失败');
  return new File([blob],asset.file);
}
export type Preset={id:number;skin:string};
export function RepositoryImport({catalog,busy,load,native}:{
  catalog:Catalog;busy:boolean;load:(file:File,id?:number)=>Promise<unknown>;native:(preset:Preset)=>void;
}){
  const [branch,setBranch]=useState(robots[0].branch),[issue,setIssue]=useState('');
  const [request,setRequest]=useState(''),[error,setError]=useState('');
  const running=useRef<AbortController | null>(null);
  useEffect(()=>()=>running.current?.abort(),[]);
  const robot=robots.find(r=>r.branch===branch)!;
  const packages=robot.files.filter(a=>a.file.endsWith('.soulrig')||a.file.endsWith('.zip'));
  const disabled=busy||!!request;
  async function start(file?:Asset,community=false){
    if(disabled)return;
    const controller=new AbortController();
    running.current=controller;
    const {signal}=controller;
    setError('');setRequest('正在连接机体仓库…');
    try{
      if(community){
        if(!/^[1-9][0-9]{0,9}$/.test(issue))throw Error('请输入投稿编号');
        const ref='community/'+issue;
        const manifest=JSON.parse(await (await read(ref,'robot.json',8192,signal)).text());
        const asset=manifest?.files?.[0];
        if(manifest?.version!==1||manifest.files?.length!==1||!['robot.zip','robot.soulrig'].includes(asset?.file))throw Error('投稿清单无效');
        setRequest('正在校验社区机体…');
        const data=await download(ref,asset,signal);
        if(!signal.aborted)await load(data);
      }else if(file){
        setRequest('正在下载 '+file.file+'…');
        const data=await download(robot.commit,file,signal);
        if(!signal.aborted)await load(data,robot.baseModel);
      }else{
        const asset=robot.files.find(a=>a.file==='hardware.json')!;
        const data=JSON.parse(await (await download(robot.commit,asset,signal)).text());
        const id=robot.baseModel,skin=robot.skin??'';
        const installed=skin?catalog.builtin_skins?.find(s=>s.base_model===id&&s.id===skin):catalog.models[id];
        if(!installed||data.model?.slot!==id||data.model.asset!==installed.asset)throw Error('请更新游戏以使用此机型');
        if(!signal.aborted)native({id,skin});
      }

    }catch(e){
      if(!signal.aborted)setError('导入失败 · '+(e as Error).message+'。可从分支下载后用本地文件导入。');
    }finally{
      if(running.current===controller){running.current=null;setRequest('');}
    }
  }
  return <details className="rig-ai rig-repository" onToggle={e=>{if(!e.currentTarget.open)running.current?.abort();}}>
    <summary>机体仓库</summary>
    <label>原装分支<select aria-label="原装分支" value={branch} disabled={disabled} onChange={e=>{setBranch(e.target.value);setError('');}}>
      {robots.map(r=><option key={r.branch} value={r.branch}>{r.branch} · {r.name}</option>)}
    </select></label>
    <p>原装配置在车库打开，使用本版配套模型和控制器。</p>
    <button disabled={disabled} onClick={()=>void start()}>导入原装配置</button>
    <a href={site+'/tree/'+robot.branch} target="_blank" rel="noreferrer">查看分支 ↗</a>
    {packages.length>0&&<><p>可编辑的私人副本 · 选择配置或 URDF 包</p>
      {packages.map(a=><button key={a.file} disabled={disabled} onClick={()=>void start(a)}>{a.file}</button>)}
    </>}
    <p><a href={site+'/branches/all'} target="_blank" rel="noreferrer">查看全部分支 ↗</a>　社区分支名为 community/投稿编号。</p>
    <label>社区分支<input placeholder="填写投稿编号" inputMode="numeric" maxLength={10} value={issue} onChange={e=>setIssue(e.target.value)}/></label>
    <button disabled={disabled||!issue} onClick={()=>void start(undefined,true)}>导入社区机体</button>
    <a href={site+'/issues/new?template=robot.yml'} target="_blank" rel="noreferrer">公开投稿 ↗</a>
    {request&&<p role="status">{request} <button onClick={()=>running.current?.abort()}>取消下载</button></p>}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
