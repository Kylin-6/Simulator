// Run via bun scripts/motor_map.mjs --views. Bake the player scene into an
// offline sheet. Only the rendered views and joint projections are exported.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const pages=JSON.parse(fs.readFileSync(0,'utf8'));
const build=path.resolve('build');
fs.mkdirSync(build,{recursive:true});
const temp=fs.mkdtempSync(path.join(build,'motor-views-'));
async function main(){
  const source=fs.readFileSync('frontend/src/HangarDeck.tsx','utf8');
  const deck=source.split('\n').filter(line=>line.startsWith('import')&&
    ["'three","'./rigidMeshes'","'./commandView'","'./lightStrips'"].some(key=>line.includes(key))).join('\n')
    .replaceAll("from './","from '../../frontend/src/")+'\n'+
    source.slice(source.indexOf('const mm='),source.indexOf('export function HangarDeck'));
  const input=path.join(temp,'views.ts'),output=path.join(temp,'views.js');
  fs.writeFileSync(input,deck+`
    import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
    import {prepareRobotScene} from '../../frontend/src/customModels.ts';
    Object.assign(window,{THREE,GLTFLoader,buildDeck,prepareRobotScene});
  `);
  execFileSync(process.argv[2],['build',input,'--target','browser','--outfile',output],{stdio:['ignore','ignore','inherit']});
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage();
    page.on('pageerror',e=>console.error(e.message));
    await page.addScriptTag({path:output,type:'module'});
    await page.waitForFunction(()=>!!window.prepareRobotScene,null,{timeout:10000});
    await page.evaluate(()=>{
      const T=window.THREE,N=560;
      const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
      renderer.setSize(N,N);
      window.views=async({url,id,rows,role,bytes})=>{
        const {scene:raw}=await new GLTFLoader().parseAsync(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer,'');
        const root=prepareRobotScene(raw,url,false);
        const deck=role==='aerial'?buildDeck('blue',rows.filter(r=>r.model==='M2006').length):null;
        const result=[];
        for(const [obj,bay] of [[root,false],...(deck?[[deck.root,true]]:[])]){
          const scene=new T.Scene();
          scene.add(obj,new T.HemisphereLight(0xf3f5ff,0xded4ff,2.15));
          for(const [x,y,z,a] of [[2,3,3,2.9],[-2,2,-2,3.4],[-1,-1,1,1.1]]){
            const sun=new T.DirectionalLight(0xffffff,a);
            sun.position.set(x,y,z);scene.add(sun);
          }
          const v=new T.Vector3();
          obj.updateMatrixWorld(true);
          const camera=new T.OrthographicCamera(-1,1,1,-1,.001,10);
          for(const side of [1,-1]){
            const eye=new T.Vector3(.72*side,deck?1.28:.65,side);
            camera.position.copy(eye);camera.lookAt(0,0,0);camera.updateMatrixWorld();
            const box=new T.Box3(),matrix=new T.Matrix4();
            obj.traverseVisible(o=>{
              if(!o.isMesh)return;
              const p=o.geometry.attributes.position;
              matrix.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld);
              for(let i=0;i<p.count;i++)box.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(matrix));
            });
            const {x,y}=box.getCenter(v),r=Math.max(box.max.x-x,box.max.y-y)*1.12;
            Object.assign(camera,{left:x-r,right:x+r,bottom:y-r,top:y+r});
            camera.updateProjectionMatrix();
            renderer.render(scene,camera);
            const xy=rows.map(row=>{
              if(!row.point||bay!==(row.group==='机库'))return null;
              v.fromArray(row.point).multiplyScalar(.001).project(camera);
              if(Math.max(Math.abs(v.x),Math.abs(v.y))>1)throw Error(id+' '+row.site+' outside view');
              return [50*(1+v.x),50*(1-v.y)].map(n=>+n.toFixed(3));
            });
            result.push({xy,src:renderer.domElement.toDataURL('image/webp',.92)});
          }
          obj.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
        }
        if(deck)deck.dispose();
        return result;
      };
    });
    const views=[];
    for(const {id,url,role,rows} of pages){
      const bytes=fs.readFileSync('frontend/public'+url).toString('base64');
      views.push(await page.evaluate(options=>window.views(options),{id,url,role,rows,bytes}));
      console.error(id,url);
    }
    process.stdout.write(JSON.stringify(views));
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  for(const name of ['views.ts','views.js'])fs.rmSync(path.join(temp,name),{force:true});
  fs.rmdirSync(temp);
});
