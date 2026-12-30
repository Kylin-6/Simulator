import * as T from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {readFileSync} from 'node:fs'
globalThis.window={aircraft:readFileSync('frontend/public/assets/drone-2764-spec2027.glb').toString('base64')}
const {buildBase,buildCommand}=await import('./as4_spread.mjs')
const {createBay}=await import('./as4_bay.mjs')
const sc=new T.Scene(),deck=buildBase(sc)
const tol=.0001,failed=new Map()
const tree=geo=>geo.boundsTree??=new MeshBVH(geo)
function parts(g,id){
 let a=[]
 g.traverse(o=>{if(o.isMesh){
  if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
  a.push({o,id:id+'.'+a.length,b:new T.Box3()})
 }})
 return a
}
function refresh(groups){
 sc.updateMatrixWorld(true)
 for(const list of groups)for(const {o,b} of list)b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)
}
const mat=new T.Matrix4(),bounds=new T.Box3(),sz=new T.Vector3()
function test(A,B,key){
 for(const a of A)for(const b of B){
  if(!a.b.intersectsBox(b.b))continue
  bounds.copy(a.b).intersect(b.b).getSize(sz)
  if(Math.min(...sz.toArray())<tol)continue
  if(b.o.name==='Sear'&&a.o.name==='Crossbeam'){
   mat.copy(a.o.matrixWorld).invert().multiply(b.o.matrixWorld)
   if(bounds.copy(b.o.geometry.boundingBox).applyMatrix4(mat).min.y<2.5-1e-7)throw Error('Sear overrun')
   continue
  }
  if(a.o.name==='StopShoe'&&b.o.name==='BufferPad'){
   if(b.o.position.y-.75-a.o.parent.position.y-2.5 < -1e-8)throw Error('Brake overrun')
   continue
  }
  const pair=a.id+' / '+b.id
  if(failed.has(pair))continue
  mat.copy(a.o.matrixWorld).invert().multiply(b.o.matrixWorld)
  tree(b.o.geometry)
  if(tree(a.o.geometry).intersectsGeometry(b.o.geometry,mat)){
    const entry=x=>[x.id,x.o.position.toArray().map(n=>+n.toFixed(2)),x.o.geometry.type]
    failed.set(pair,[key,entry(a),entry(b)])
  }
 }
}
const command=buildCommand(sc)
for(const {fixed,spin,parts:ls,row} of deck.rows){
 const groups=[parts(fixed,'fixed'),parts(spin,'pinion'),parts(deck.cover,'case'),parts(command.root,'mast')]
 for(let {side,moving,slide,pin} of ls)for(let [g,n] of [[moving,'rack'],[slide,'slide'],[pin,'pin']])groups.push(parts(g,n+side))
 for(let i=0;i<=640;i++){
  const f=Math.min(i/600,1),lock=Math.max(0,(i-600)/40)
  deck.pose(f,lock);refresh(groups)
  for(let j=0;j<groups.length;j++)for(let k=0;k<j;k++)test(groups[j],groups[k],[row,i])
 }
}
const support=parts(deck.base,'base'),head=parts(command.hinge,'head')
for(let i=0;i<=400;i++){
 command.pose(i<200?2+i*.005:16.2+(i-200)*.007);refresh([support,head]);test(head,support,'mast'+i)
}
let total=failed.size; console.log('spread',failed.size,JSON.stringify([...failed.values()].slice(0,18)))
failed.clear()
const mount=new T.Group();sc.add(mount)
const b=createBay(mount)
const fixed=[...parts(b.plates,'plate'),...parts(b.motor,'motor'),...parts(b.body,'frame'),...parts(b.pins,'pins'),...parts(b.plug,'plug'),...parts(b.trans,'trans').filter(x=>!b.rigs.some(r=>x.o.parent===r.fixed||r.fixed.getObjectById(x.o.id)))]
const fork=parts(b.fork,'fork'),air=parts(b.flying,'drone')
for(let i=0;i<=128;i++){
 let h=106+126.5*i/128
 b.setLift(h);b.flying.position.set(b.fork.position.x,h,0)
 refresh([fork,air,fixed]);test(fork,fixed,i);test(air,fixed,i)
}
for(let i=0;i<=50;i++){
 b.setLift(200);b.setGuides(i/50);b.flying.position.set(b.fork.position.x,200,0)
 refresh([air,fork,fixed])
 test(air,fork,'landing-'+i);test(fork,fixed,'guide-'+i)
}
b.setGuides(0)
const rig=b.rigs[1]
const carriage=parts(rig.trolley,'slide')
const stat=parts(rig.fixed,'st').filter(x=>!rig.trolley.getObjectById(x.o.id)&&!rig.legs.some(l=>l.bar===x.o)&&!rig.markers.includes(x.o))
for(let i=0;i<=127;i++){
 let h=106+126.5*i/127
 b.setClaws(0);b.setLift(h);b.flying.position.set(b.fork.position.x,h,0)
 refresh([fork,air,fixed,carriage,stat]);test(fork,stat,i);test(air,stat,i);test(carriage,fixed,i);test(carriage,stat,i)
}
for(let i=0;i<=100;i++){
 let h=i<50?106:200
 b.setLift(h);b.setClaws((i%51)/50);b.setGuides(i>=50?1:0);b.flying.position.set(b.fork.position.x,h,0)
 refresh([fork,air,fixed,stat])
 test(air,fork,'claw'+i);test(fork,fixed,'claw'+i);test(fork,stat,'claw'+i)
}
b.setGuides(0)
for(let i=0;i<=40;i++){
 const h=i<21?106:200
 b.setLift(h,0,0,h===106?i/20:0,h===200?(i-20)/20:0)
 refresh([carriage,fixed,fork])
 test(carriage,fixed,'catch'+i);test(fork,fixed,'catch'+i)
}
console.log('bay',failed.size,JSON.stringify([...failed.values()].slice(0,25)))

if(total+failed.size)process.exitCode=1
