import {MeshBVH} from 'three-mesh-bvh';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Matrix4} from 'three';
import {readFileSync} from 'node:fs';
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(new URL('../../build/dual-heavy/frames.glb',import.meta.url))).buffer,'');
scene.updateMatrixWorld(true);
const get=n=>scene.getObjectByName(n);
function geom(node,style){
 const geos=[];
 node.traverse(o=>{
   if(!o.isMesh)return;
   for(let p=o;p;p=p.parent)if(['A','B','C'].some(k=>[0,1,2,3].some(i=>p.name==='Truck'+k+'_'+i&&k!==style)))return;
   const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
   for(const key in g.attributes)if(key!=='position')g.deleteAttribute(key);
   geos.push(g.index?g.toNonIndexed():g);
 });
 const g=mergeGeometries(geos);g.boundsTree=new MeshBVH(g);return g;
}
// Check just the rear guide stack independently of the outer armour.
// The nested runner covers half the relative stroke on either side.
for(const i of [0,1]){
 const bed=geom(get('CornerGuide_'+i),'C'),runner=geom(get('Runner_'+i),'C'),pod=geom(get('CornerSlide_'+i),'C');
 for(const [label,a,b,k] of [['bed-pod',bed,pod,1],['bed-runner',bed,runner,.5],['runner-pod',runner,pod,.5]]){
   let min=Infinity;
   for(let j=-50;j<=200;j++){
     const p={},q={};
     const hit=a.boundsTree.closestPointToGeometry(b,new Matrix4().makeTranslation(0,-k*j/1000,0),p,q,0,min);
     if(hit)min=Math.min(p.distance,min);
     if(min<=.0005*k)throw Error(label+' on rear pod '+i+' at '+j+' mm');
   }
   console.log(i,label,(min*1000).toFixed(3),'mm');
 }
}
if(process.argv.includes('--guides'))process.exit(0);
const plates=[0,1,2,3].map(i=>geom(get('DualArmorYaw_'+i)));
for(const style of 'ABC'){
 const truck=geom(get('RearSlide'),style);
 for(const i of [0,2,3]){
   let min=.02,at;
   for(let j=-50;j<=200;j++){
     const p={},q={};
     const hit=plates[i].boundsTree.closestPointToGeometry(truck,new Matrix4().makeTranslation(0,-j/1000,0),p,q,0,min);
     if(hit&&p.distance<min){min=p.distance;at=[j,...p.point.toArray().map(x=>Math.round(x*1000))]}
     if(min<1e-6)break;
   }
   console.log(style,i,(min*1000).toFixed(3),at);
   // Between successive 1 mm samples a translating part approaches the
   // nearest sample by at most 0.5 mm. Require a positive continuous gap.
   if(min<=.0005)process.exitCode=1;
 }
}

