import {Unzip,UnzipInflate} from 'fflate';
import {STLLoader} from 'three/examples/jsm/loaders/STLLoader.js';
import {OBJLoader} from 'three/examples/jsm/loaders/OBJLoader.js';
import {Mesh} from 'three';
import {calibrated} from './privateOptics';
import {armorSides,base64,validate,type Rig,type Joint} from './privateRig';

type Vec=[number,number,number];
function requireValue<T>(x:T|null|undefined,msg:string):T{if(x==null||x==='')throw Error(msg);return x;}
function path(name:string){
  const parts:string[]=[];
  for(const p of name.split('/')){
    if(!p||p==='.')continue;
    if(p==='..'){if(!parts.pop())throw Error('路径越过压缩包根目录');}
    else parts.push(p);
  }
  return parts.join('/');
}
function unpack(data:Uint8Array){
  const files=new Map<string,Uint8Array>();
  let size=0;
  const zip=new Unzip(file=>{
    if(file.name.endsWith('/'))return;
    const name=path(file.name);
    if(files.has(name)||files.size>=512)throw Error('压缩包内有重名文件或超过 512 个文件');
    const chunks:Uint8Array[]=[];
    let n=0;
    file.ondata=(error,chunk,done)=>{
      if(error)throw error;
      if((size+=chunk.length)>64000000)throw Error('解压后超过 64 MB');
      n+=chunk.length;chunks.push(chunk);
      if(done){
        const b=new Uint8Array(n);
        let offset=0;
        for(const c of chunks){b.set(c,offset);offset+=c.length;}
        files.set(name,b);
      }
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for(let i=0;i<data.length;i+=8192)zip.push(data.subarray(i,i+8192),i+8192>=data.length);
  return files;
}
const text=(b:Uint8Array)=>new TextDecoder().decode(b);
function triangles(uri:string,b:Uint8Array){
  if(/\.stl$/i.test(uri)){
    const g=new STLLoader().parse(new Uint8Array(b).buffer);
    const a=g.getAttribute('position').array;
    return base64(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
  }
  if(/\.obj$/i.test(uri)){
    const obj=new OBJLoader().parse(text(b)),arr:number[]=[];
    obj.traverse(o=>{if(o instanceof Mesh)for(const x of o.geometry.getAttribute('position').array)arr.push(x);});
    return base64(new Uint8Array(new Float32Array(arr).buffer));
  }
  throw Error('网格请使用 STL 或 OBJ · '+uri);
}
const children=(e:Element,tag:string)=>Array.from(e.children).filter(x=>x.tagName===tag);
const child=(e:Element,tag:string)=>children(e,tag)[0];
const attr=(e:Element,key:string)=>requireValue(e?.getAttribute(key),'缺少 '+key);
const num=(e:Element,key:string)=>Number(attr(e,key));
function vec(s?:string|null,fallback:Vec=[0,0,0]):Vec{
  if(s==null)return fallback;
  const a=s.trim().split(/\s+/).map(Number);
  if(a.length!==3||!a.every(Number.isFinite))throw Error('三维向量无效 · '+s);
  return a as Vec;
}
function origin(e:Element){
  const o=child(e,'origin');
  return {xyz:vec(o?.getAttribute('xyz')),rpy:vec(o?.getAttribute('rpy'))};
}
export async function importRig(file:File):Promise<Rig>{
  if(file.size>32000000)throw Error('文件超过 32 MB');
  const data=new Uint8Array(await file.arrayBuffer());
  if(file.name.endsWith('.soulrig'))return calibrated(validate(JSON.parse(text(data))));
  const files=/\.zip$/i.test(file.name)?unpack(data):new Map([[file.name,data]]);
  const docs=[...files.keys()].filter(p=>/\.urdf$/i.test(p));
  if(docs.length!==1)throw Error('请选择一个 URDF 或含一个 URDF 的 ZIP');
  const xml=text(files.get(docs[0])!);
  if(xml.length>2000000||/<!DOCTYPE|<!ENTITY/.test(xml))throw Error('URDF 过大或含外部声明');
  const robot=new DOMParser().parseFromString(xml,'application/xml').documentElement;
  if(robot.tagName!=='robot')throw Error('URDF 解析失败，请检查 robot 根节点');
  const materials=new Map(children(robot,'material').map(m=>[attr(m,'name'),m]));
  let total=0;
  function visual(v:Element){
    const mat=child(v,'material');
    const rgba=mat&&(child(mat,'color')??child(materials.get(mat.getAttribute('name')??'')??mat,'color'))?.getAttribute('rgba');
    const color=vec(rgba?.trim().split(/\s+/).slice(0,3).join(' '),[.48,.52,.61]);
    const g=requireValue(child(v,'geometry')?.firstElementChild,'缺少 geometry');
    const kind=g.tagName;
    let size:Vec,mesh:string|undefined;
    if(kind==='box')size=vec(attr(g,'size'));
    else if(kind==='cylinder')size=[num(g,'radius'),num(g,'radius'),num(g,'length')];
    else if(kind==='sphere'){const a=num(g,'radius');size=[a,a,a];}
    else if(kind==='mesh'){
      const uri=attr(g,'filename');
      const name=uri.startsWith('package://')?path(uri.slice(10)):path(docs[0].slice(0,docs[0].lastIndexOf('/')+1)+uri);
      const b=requireValue(files.get(name),'压缩包缺少 '+name);
      if((total+=b.length)>64000000)throw Error('引用网格超过 64 MB');
      mesh=triangles(uri,b);
      size=vec(g.getAttribute('scale'),[1,1,1]);
    }else throw Error('暂不支持 '+kind);
    const lamp=child(v,'artinx_light');
    return {...origin(v),kind,size,color,mesh,...(lamp?{light:attr(lamp,'role')}:{})};
  }
  const links=children(robot,'link'),byName=new Map(links.map(l=>[attr(l,'name'),l]));
  if(byName.size!==links.length||links.length>128)throw Error('连杆重名或超过 128 个');
  const joints=children(robot,'joint'),parents=new Map<string,Element>();
  for(const j of joints){
    const c=attr(child(j,'child'),'link'),p=attr(child(j,'parent'),'link');
    if(parents.has(c)||!byName.has(p)||!byName.has(c))throw Error('父子关系无效 · '+c);
    if(child(j,'mimic'))throw Error('请先展开 mimic 关节 · '+attr(j,'name'));
    parents.set(c,j);
  }
  const roots=links.filter(l=>!parents.has(attr(l,'name')));
  if(roots.length!==1)throw Error('需要唯一根连杆');
  const result:Rig={name:attr(robot,'name'),links:[],lift:0,scale:1};
  function visit(l:Element,parent:number){
    const name=attr(l,'name'),j=parents.get(name),kind=j?attr(j,'type'):'fixed';
    const limited=kind==='revolute'||kind==='prismatic';
    const joint:Joint={...origin(j??l),name:j?attr(j,'name'):'',kind,parent,axis:vec(j&&child(j,'axis')?.getAttribute('xyz'),[1,0,0]),
      min:limited?num(child(j!,'limit'),'lower'):-Math.PI,max:limited?num(child(j!,'limit'),'upper'):Math.PI,source:'zero',bias:0,gain:1,velocity:false};
    const i=result.links.push({joint,visuals:children(l,'visual').map(visual)})-1;
    for(const c of children(l,'artinx_speed')){
      result.mounts??={};
      if(result.mounts.speed)throw Error('测速机构重复');
      result.mounts.speed={link:i,xyz:vec(attr(c,'xyz')),normal:vec(attr(c,'normal')),up:vec(attr(c,'up'))};
      result.exitOffset=c.hasAttribute('exit_offset')?num(c,'exit_offset'):0;
    }
    for(const c of children(l,'artinx_camera')){
      const role=attr(c,'role');
      result.mounts??={};
      if((role!=='aim'&&role!=='vt03')||result.mounts[role])throw Error('镜头类型重复或无效 · '+role);
      result.mounts[role]={link:i,xyz:vec(attr(c,'xyz')),normal:vec(attr(c,'normal')),up:vec(attr(c,'up'))};
    }
    for(const a of children(l,'artinx_armor')){
      const face=armorSides.indexOf(attr(a,'face'));
      result.armor??=[null,null,null,null];
      if(face<0||result.armor[face])throw Error('装甲方向重复或无效 · '+attr(a,'face'));
      result.armor[face]={link:i,xyz:vec(attr(a,'xyz')),normal:vec(attr(a,'normal')),up:vec(attr(a,'up'))};
    }
    for(const k of joints)if(attr(child(k,'parent'),'link')===name)visit(byName.get(attr(child(k,'child'),'link'))!,i);
  }
  visit(roots[0],-1);
  if(result.links.length!==links.length)throw Error('存在未连接的关节环');
  return validate(result);
}
