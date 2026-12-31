import {useEffect,useRef,useState} from 'react';
import {keys,motionKeys,sources,validate,type Rig} from './privateRig';

const controlFields=['joint','source','gain','bias','velocity','reverse','bank'];
function fields(value:unknown,allowed:string[]):asserts value is Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('需要 JSON 对象');
  for(const key of Object.keys(value))if(!allowed.includes(key))throw Error('不支持的字段 '+key);
}

export async function parseAi(file:File,current?:Rig):Promise<Rig>{
  if(file.size>32000000)throw Error('文件超过 32 MB');
  const {importRig}=await import('./urdf');
  if(!file.name.endsWith('.json'))return importRig(file);
  const plan:unknown=JSON.parse(await file.text());
  fields(plan,['version','urdf','name','baseModel','controls','motions','mounts','exitOffset']);
  if(plan.version!==1)throw Error('需要 version 为 1 的导入配置');
  if(plan.urdf!==undefined&&typeof plan.urdf!=='string')throw Error('urdf 需要 XML 文本');
  const base=plan.urdf!==undefined?await importRig(new File([plan.urdf],'robot.urdf')):current;
  if(!base)throw Error('请先打开机体，或在 JSON 中提供 urdf');
  const rig={...base,links:base.links.slice()};
  if(plan.name!==undefined){
    if(typeof plan.name!=='string')throw Error('name 需要文本');
    rig.name=plan.name;
  }
  if(plan.baseModel!==undefined){
    if(typeof plan.baseModel!=='number')throw Error('baseModel 需要机型编号');
    rig.baseModel=plan.baseModel;
  }
  if(plan.exitOffset!==undefined){
    if(typeof plan.exitOffset!=='number')throw Error('弹心前移需要米数');
    rig.exitOffset=plan.exitOffset;
  }
  if(plan.mounts!==undefined){
    fields(plan.mounts,['aim','vt03','speed']);
    rig.mounts={...rig.mounts};
    for(const key of ['aim','vt03','speed'] as const){
      const lens=plan.mounts[key];
      if(lens===undefined)continue;
      fields(lens,['joint','xyz','normal','up']);
      const link=rig.links.findIndex(l=>l.joint.name===lens.joint);
      if(link<0)throw Error('模块挂点不存在 · '+String(lens.joint));
      const {xyz,normal,up}=lens;
      rig.mounts[key]={link,xyz,normal,up} as NonNullable<Rig['mounts']>[typeof key];
    }
  }
  if(plan.controls!==undefined){
    if(!Array.isArray(plan.controls)||plan.controls.length>128)throw Error('controls 需要关节列表，最多 128 项');
    const assigned=new Set<number>();
    for(const entry of plan.controls){
      fields(entry,controlFields);
      const {joint,...patch}=entry;
      const i=rig.links.findIndex(l=>l.joint.name===joint&&l.joint.kind!=='fixed');
      if(i<0||assigned.has(i))throw Error('可动关节不存在或重复指定 · '+String(joint));
      assigned.add(i);
      const link=rig.links[i];
      rig.links[i]={...link,joint:{...link.joint,...(patch.source!==undefined?{reverse:undefined}:{}),...patch}};
    }
  }
  if(plan.motions!==undefined){
    if(!Array.isArray(plan.motions))throw Error('motions 需要动作列表');
    for(const m of plan.motions){
      fields(m,['name','key','body','seconds','targets']);
      if(!Array.isArray(m.targets))throw Error('targets 需要关节目标列表');
      for(const t of m.targets)fields(t,['joint','value','start','end']);
    }
    rig.motions=plan.motions;
  }
  return validate(rig);
}

export function AiImport({local,rig,models,busy,receive}:{
  local:boolean;rig?:Rig;models:string;busy:boolean;receive:(file:File)=>Promise<Rig>;
}){
  const [raw,setRaw]=useState(''),[key,setKey]=useState(''),[status,setStatus]=useState('');
  const socket=useRef<WebSocket | null>(null);
  const latest=useRef(receive);latest.current=receive;
  useEffect(()=>()=>{socket.current?.close();socket.current=null;},[]);
  const prompt=[
    '为 ARTINX Soul 生成纯 URDF XML，或只输出 version 为 1 的 JSON 对象。不要 Markdown、脚本或外部链接。',
    'JSON 可选字段为 urdf (完整 XML 字符串，省略时修改已打开机体)、name、baseModel (整数)、controls、motions、mounts、exitOffset。',
    '基础机型 '+models+'。只按用户选择填写，未指定请省略。URDF 长度单位米，X 前 Z 上。外部网格需以 ZIP 连同 URDF 导入。',
    '若已知装甲实测基准，在对应 link 下用 artinx_armor 标记。face 依次为 front、right、rear、left，xyz 是受击面中心，normal 和 up 是相互垂直的朝外和板面向上单位向量，均用 link 局部坐标。缺少定位数据请留给用户手动点选。',
    '仅使用实测镜头数据。在 link 下加 artinx_camera，role 为 aim（自瞄）或 vt03（图传），xyz 为局部光心（米），normal 为镜头向前、up 为向上正交单位向量。测速出口在对应 link 下加 artinx_speed，xyz 为出口中心，normal 指向出射方向，up 为上方向，exit_offset 是弹心前移量（米）。也可用 JSON mounts，键 aim、vt03、speed，各项值为 {joint,xyz,normal,up}，弹心前移量填顶层 exitOffset（米），joint 用精确挂点关节名，根用空字符串，三个向量各为三元数组。未提供位置时留给用户点选。',
    rig?'挂点关节名 '+JSON.stringify(rig.links.map(l=>l.joint.name)):'',
    'controls 是数组，每项 joint 为精确可动关节名，可选字段 source、gain、bias、velocity (布尔)、reverse (反向键)、bank (按键组 0 至 3)。',
    '允许的 source '+JSON.stringify(sources)+'。可以绑定反向键的输入 '+keys.join('、')+'。',
    'motions 整体替换动作数组，最多 5 个动作，每项为 {name,key,body,seconds,targets}，body 仅收低底盘用 true，seconds 0.05 到 30。targets 数组每项为 {joint,value,start,end}，value 按米或弧度，0≤start<end≤1。动作键不可与关节或动作重复，可用 '+motionKeys.join('、')+'。',
    rig?'当前可动关节及限位 '+JSON.stringify(rig.links.filter(l=>l.joint.kind!=='fixed').map(({joint:{name,kind,min,max}})=>({name,kind,min,max}))):'请包含机器人几何。',
  ].join('\n');
  const guide='仅在本机执行。选择 urdf、zip、soulrig 或 json 作为路径最后一段，POST 原文件字节，最大 32 MB。限一次，10 分钟内有效。示例\n'+
    'curl.exe -H "Authorization: Bearer '+key+'" --data-binary "@robot.urdf" "'+location.origin+'/api/rig/import/urdf"';
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);setStatus('已复制');}
    catch{setStatus('请在文本框中手动复制');}
  }
  function connect(){
    const ws=new WebSocket(location.origin.replace('http:','ws:')+'/api/rig/receive');
    socket.current=ws;setStatus('正在连接…');
    let format='';
    ws.onmessage=async e=>{
      if(socket.current!==ws)return;
      if(typeof e.data==='string'){
        if(!format){setKey(e.data);format='waiting';setStatus('等待本机 AI 发送文件');}
        else format=e.data;
        return;
      }
      setKey('');setStatus('正在读取…');
      try{
        const next=await latest.current(new File([e.data],'ai.'+format));
        if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({ok:true,preview:true,links:next.links.length,plates:next.armor?.filter(Boolean).length??0}));
        setStatus('已载入预览，请核对后保存');
      }catch(err){
        if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({ok:false,error:(err as Error).message}));
        setStatus('导入失败');
      }
    };
    ws.onclose=()=>{if(socket.current===ws){socket.current=null;setKey('');setStatus(s=>s==='等待本机 AI 发送文件'||s==='正在连接…'?'接口已关闭':s);}};
  }
  return <details className="rig-ai" onToggle={e=>{if(!e.currentTarget.open)socket.current?.close();}}>
    <summary>AI 导入</summary>
    <p>复制说明发给 AI，再粘贴返回的 URDF 或关节配置。说明只包含格式、可选机型和当前关节名与限位。</p>
    <button onClick={()=>void copy(prompt)}>复制 AI 说明</button>
    <details><summary>查看说明</summary><textarea readOnly value={prompt}/></details>
    <textarea aria-label="AI 导入内容" value={raw} placeholder="粘贴 URDF 或 JSON" onChange={e=>setRaw(e.target.value)}/>
    <button disabled={busy||!raw.trim()} onClick={()=>{
      const input=raw.trim();
      void receive(new File([input],input.startsWith('<')?'ai.urdf':'ai.json')).then(()=>{setRaw('');setStatus('已载入预览，请核对后保存');},()=>setStatus('导入失败'));
    }}>载入预览</button>
    {local&&<>{key?<><p>只发给可信的本机 AI。收到文件后接口自动关闭，机体不会自动保存或上传。</p>
      <textarea aria-label="本机接口说明" readOnly value={guide}/>
      <button onClick={()=>void copy(guide)}>复制接口说明</button><button onClick={()=>socket.current?.close()}>关闭接口</button></>:
      <button disabled={busy||!!socket.current} onClick={connect}>开启本机接口</button>}</>}
    <p role="status">{status}</p>
  </details>;
}
