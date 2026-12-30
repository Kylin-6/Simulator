import * as T from 'three'
import {assembly} from './assembly.mjs'
import leg from './tcrLegFrame.json' with {type:'json'}
import omni from './tcrOmniFrame.json' with {type:'json'}
import {group,box,geo,carbon,steel,edge,silver,black,rubber} from '../tunnel_trio/parts.mjs'

// Part numbers are the occurrence indices of the two assemblies, not filenames.
function parts(data){
 const index=new Map()
 for(const key of Object.keys(data)){
  const [set,id]=key.split('_')
  if(!index.has(set))index.set(set,[])
  index.get(set).push(Number(id))
 }
 return (parent,key,material)=>assembly(data,key)(parent,material,index.get(key))
}
const addLeg=parts(leg),addOmni=parts(omni)
export function omniDeck(deck){
 const frame=group(deck,'TcrFrame'),inside=group(deck,'TcrInterior')
 for(const [key,m] of [['rails',steel],['spacers',silver],['floor',carbon],['rfid',edge]])addOmni(frame,key,m)
 for(const [key,m] of [['battery',black],['hopper',edge],['management',steel],['hinge',silver]])addOmni(inside,key,m)
 addOmni(group(deck,'TcrLids'),'lid',carbon)
 const base=group(deck,'TcrYawDrive')
 addOmni(base,'support',edge)
 addOmni(group(base,'Yaw4310',0,0,140),'motor',black)
 const wheel=group(base,'YawMotorPulley',0,0,140)
 wheel.rotation.x=-Math.PI/2
 const hub=group(wheel,'')
 hub.rotation.x=Math.PI/2
 addOmni(hub,'input',steel)
 // Equal S5M 60T pulleys. The original flanges are 8 mm apart.
 const r=60*5/(2*Math.PI)
 for(const s of [-1,1])box(base,rubber,s*(r+1),2,70,2,7,140)
 for(const z of [0,140]){
  const loop=new T.LatheGeometry([[r,-3.5],[r+2,-3.5],[r+2,3.5],[r,3.5],[r,-3.5]].map(([x,y])=>new T.Vector2(x,y)),48,z?-Math.PI/2:Math.PI/2,Math.PI)
  geo(base,rubber,loop,0,2,z)
 }
}
export function omniOutput(frame){addOmni(frame,'output',steel)}
// Deck zero is 48 mm beneath the lower shaft. The two sides of the CAD
// have different axial spacer offsets. Retain all four assembled centres.
const legs=[
 [-135.974458,238.645],[-135.924458,-239.695],
 [135.924458,239.695],[135.924458,-238.645]
]
export const legHeight=77+104.565423
export const foldedLegHeight=77+29.46+.5
export function mecanumDeck(deck){
 const frame=group(deck,'TcrFrame'),inside=group(deck,'TcrInterior')
 assembly(leg,'flange')(frame,edge,[572])
 for(const [key,m] of [['tube',edge],['frame',edge],['motors',black],['metal',steel],
  ['truss',carbon],['journal',steel],['mount',black],['links',silver]])addLeg(frame,key,m)
 for(const [key,m] of [['bay',edge],['hinges',steel],['feed',black],['gear',silver]])addLeg(inside,key,m)
 assembly(leg,'tray')(inside,black,[729,764,919,924,925,926,934,937,961,968,975])
 const lids=group(deck,'TcrLids')
 addLeg(lids,'lids',carbon)
 // Opposite covers use the original perforations and fastener pattern.
 // Reverse triangle order along with Z so the exported outer face stays lit.
 function opposite(parent,key,mat,ids){
  const first=parent.children.length
  assembly(leg,key)(parent,mat,ids)
  for(const mesh of parent.children.slice(first)){
   const g=mesh.geometry=mesh.geometry.clone()
   g.scale(1,1,-1)
   const count=g.attributes.position.count
   const indices=g.index?Array.from(g.index.array):Array.from({length:count},(_,i)=>i)
   for(let i=0;i<indices.length;i+=3)[indices[i],indices[i+1]]=[indices[i+1],indices[i]]
   g.setIndex(indices)
  }
 }
 opposite(lids,'lids',carbon,[951,967])
 opposite(inside,'bay',edge,[755])
 opposite(inside,'hinges',steel,[758])
 opposite(frame,'frame',edge,[731])
}
export function originalLegs(root,deck,m,poses){
 legs.forEach(([x,z],i)=>{
  const side=Math.sign(x),arm=group(deck,'Swing'+i,x,-23.3,z)
  const wheel=group(root,'Wheel_'+i,0,m.r,z)
  group(arm,'Ankle'+i,side*171.615053,0,0)
  addLeg(arm,'arm'+i,carbon)
  addLeg(arm,'fork'+i,edge)
  addLeg(arm,'motor'+i,black)
  addLeg(arm,'eye'+i,silver)
  // The assembly contains a single rigid damper solid in the reference
  // position. Transport both eye centres with the suspension cradle.
  const body=group(arm,'DamperBody'+i,side*39.845268,33.230702,0)
  body.rotation.z=side*.549767
  addLeg(body,'shock'+i,steel)
  group(body,'DamperRod'+i,0,-100,0)
  addLeg(wheel,'tyre'+i,rubber)
  addLeg(wheel,'rim'+i,steel)
  addLeg(wheel,'guard'+i,carbon)
  poses.push(()=>{
   const dy=m.r-deck.position.y-arm.position.y
   const dx=side*Math.sqrt(171.615053**2-dy**2)
   arm.rotation.z=Math.atan2(side*dy,side*dx)
   wheel.position.x=x+dx
  })
 })
}
