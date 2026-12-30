import {omniOutput} from './tcrChassis.mjs'
import {gm6020} from '../gm6020.mjs'
import * as T from 'three'
import {assembly} from './assembly.mjs'
import source from './tcrMecanum.json' with {type:'json'}
import axle from './tcrBase.json' with {type:'json'}
import {group,geo,speed17,box,disc,ring,rod,carbon,black,steel,silver,edge,rubber} from '../tunnel_trio/parts.mjs'
import {transmitter,aimCamera} from './fabrication.mjs'

const drive=assembly(axle,'drive')
const base=assembly(source,'base'),arm=assembly(source,'arm'),upper=assembly(source,'upper')
const fill=new T.MeshStandardMaterial({name:'InfantryBall17',color:0xbaff52,roughness:.48})
const sphere=new T.SphereGeometry(8.4,14,10)
function stack(frame,points){
 const balls=group(frame,frame.name+'Rounds')
 for(const xyz of points)geo(balls,fill,sphere,...xyz)
}

export function yawDrive(deck,m){
 const x=m.forward??0,h=m.hinge-m.deck
 const base=group(deck,'TcrYawDrive',x,h)
 const motor=group(base,'YawGM6020',71,-110.5)
 const wheel=group(base,'YawMotorPulley',71,-62)
 wheel.rotation.x=-Math.PI/2
 const rotor=group(wheel,'',0,0,-48.5)
 rotor.rotation.x=Math.PI/2
 gm6020(motor,rotor,{black,edge,steel})
 const align=group(wheel,'',-71,0,62)
 align.rotation.x=Math.PI/2
 drive(align,steel,[725,728,740])
 for(const s of [-1,1])box(base,rubber,35.5,-62,33.5*s,71,7,2)
 for(const start of [0,71]){
  const strip=new T.LatheGeometry([[32.5,-3.5],[34.5,-3.5],[34.5,3.5],[32.5,3.5],[32.5,-3.5]].map(v=>new T.Vector2(...v)),32,start?0:Math.PI,Math.PI)
  geo(base,rubber,strip,start,-62)
 }
}
export function tcrTransfer(yaw,hinge,head,m,leg){
 const collar=group(yaw,'YawOutput',0,hinge.position.y)
 if(leg){
  drive(collar,edge,[717,719,727])
  ring(collar,steel,0,-40,0,32,17,15,'y')
 }else omniOutput(collar)
 ring(collar,black,0,-73,0,13,2.8,82,'y')
 const lower=yaw.getObjectByName('FeedBase'),spine=hinge.getObjectByName('FeedSpine'),top=head.getObjectByName('FeedUpper')
 const end=leg?-96.91:-74.66,mid=leg?-96.91:-73.16
 stack(collar,Array.from({length:5},(_,i)=>[0,-102.25+i*17.25,0]))
 stack(lower,[[0,hinge.position.y-16,0],[0,hinge.position.y,-8],[0,hinge.position.y,-25.25]])
 const p=[]
 for(let z=-42.5;z>mid+9;z-=17.25)p.push([0,0,z])
 for(let t=0;t<1;t+=.174)p.push([m.offset*t,m.arm*t,mid+(end-mid)*t])
 stack(spine,p)
 const q=[]
 for(let z=end+14;z<-8;z+=17.25)q.push([0,0,z])
 q.push([8,0,0],[25.25,0,0],[42.5,0,0])
 stack(top,q)
}

export function mecanumArm(yaw,hinge,level,head,m,poses){
 const y=hinge.position.y
 const collar=group(yaw,'RecessedBase',0,y)
 base(collar,edge,[12,13,17,18,21,26,31,80])
 base(collar,carbon,[120])
 base(group(yaw,'FeedBase'),carbon,[56,88,92],0,y)
 base(collar,steel,[27,96,108])
 const lower=group(yaw,'Fold4340P',0,y,93)
 base(lower,black,[69,70,71],0,0,-93)
 base(lower,steel,[62,63,64,65,66,67,68,72,73,74,75,76,77,78,79],0,0,-93)
 arm(hinge,edge,[29,55,81,102,113])
 arm(hinge,steel,[83,91,93])
 const pitch=group(hinge,'Pitch4310',m.offset,m.arm,82)
 arm(pitch,black,[28],-m.offset,-m.arm,-82)
 const line=group(hinge,'FeedSpine')
 arm(line,carbon,[90,94,124])
 const feed=group(head,'FeedUpper')
 upper(feed,edge,[59,60,86,89])
 upper(head,edge,[19,20,25,57,58,105,106,117])
 upper(head,carbon,[45])
 const computer=group(head,'TcrComputer')
 upper(computer,carbon,[0,2,8,22,118,125])
 upper(computer,steel,[1,4,5,6,7,9,24,119,121,122])
 upper(computer,black,[11,126])
 const shaft=group(yaw,'UwbCoupler',-45.376205,y-21)
 assembly(source,'coupler')(shaft,edge,[87])
 const tray=group(hinge,'UwbTray',-35.916785,124.939924)
 assembly(source,'tray')(tray,steel,[3,85,97,103,104,110])
 assembly(source,'tray')(tray,carbon,[15,16,23,95])
 tray.userData.uw01Seat=[-27.536,6.70448,-193.45,Math.PI/2]
 poses.push(()=>{shaft.rotation.z=hinge.rotation.z;tray.rotation.z=level.rotation.z})
 for(const [z,id] of [[-36.75,39],[36.75,41]]){
  const wheel=group(head,z<0?'LeftRoller':'RightRoller',64.5,0,z)
  upper(wheel,rubber,[id],-64.5,0,-z)
 }
 group(head,'Bore',m.reach,0,0)
 speed17(head,m.reach,0,0)
 transmitter(head,[183.314,7.72856,94.872274])
 aimCamera(head,[190.958,9,-77.642])
}
