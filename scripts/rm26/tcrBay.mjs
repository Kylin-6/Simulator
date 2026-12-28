import {group,box,disc,carbon,steel,edge,rubber,black,PI,oct,sides} from '../tunnel_trio/parts.mjs'
import {profile} from './fabrication.mjs'

// Game redesign of 1194. Work in the same assembly coordinates as the
// retained computer (1193), pitch cheeks (1270/71) and four clamp bars.
export function computerBay(head,px,py){
  const bay=group(head,'TcrComputerBay',-px,-py,0)
  const cut=(x,y,w,h,c=1)=>oct(w/2,h/2,c).map(([a,b])=>[a+x,b+y])
  function screw(x,y,z,axis,sign){
    const cap=(m,r,t)=>disc(bay,m,x+(axis==='x'?sign*t:0),y+(axis==='y'?sign*t:0),
      z+(axis==='z'?sign*t:0),r,1,axis,m===steel?10:6)
    cap(steel,2.6,.5)
    cap(rubber,1.35,.62)
  }
  // Two feet sit flush on the 243.71 mm clamp faces. A slotted saddle
  // spreads the load outboard under the offset computer.
  for(const [z,outer] of [[-23.5,-32],[23,32]]){
    box(bay,edge,-90.37,247.24,z,40,7.06,17)
    for(const x of [-95.37,-75.37])screw(x,240.71,outer,'z',Math.sign(z))
    for(const x of [-100.48,-80.48])screw(x,237.71,z<0?-17:17,'y',-1)
  }
  profile(bay,edge,-90.37,252.27,31,oct(20,63,4),3,
    [cut(0,-31,23,19,3),cut(0,28,26,40,4)],0).rotation.x=PI/2
  for(const x of [-107,-73.74]){
    profile(bay,edge,x,0,0,[[32,243.71],[39,243.71],[88,249],[88,250.77],[32,250.77]],3,
      [[[39,246],[63,249],[39,249]]],0).rotation.y=-PI/2
  }
  const cx=-108.48,cz=43.5
  profile(bay,carbon,cx,255.27,cz,oct(64,82,5),3,[],0).rotation.x=PI/2
  const vents=[]
  for(const s of sides)for(let i=-4;i<=4;i++){
    const a=22-Math.abs(i)*2
    vents.push(cut(i*10,s*35,5,2*a,2))
  }
  profile(bay,carbon,cx,289.77,cz,oct(64,82,6),2,vents,0).rotation.x=PI/2
  // End rails tie the two skins together outside the computer footprint.
  for(const s of sides){
    const z=cz+s*79
    for(const x of [cx-54,cx+54]){
      box(bay,edge,x,272.77,cz+s*76,9,32,6)
      screw(x,290.77,cz+s*76,'y',1)
      screw(x,253.77,cz+s*76,'y',-1)
      for(const y of [262,283])screw(x,y,z+2*s,'z',s)
    }
    const slots=[]
    for(let i=-5;i<=5;i++)slots.push(cut(i*8,0,4,19,1.5))
    profile(bay,carbon,cx,272.77,z+s,oct(60,16,3),2,slots,0)
  }
  // Rear service openings expose the recessed connector bank and fin edges.
  const back=group(bay,'',-171.48,272.77,cz)
  back.rotation.y=-PI/2
  profile(back,carbon,0,0,0,oct(78,16,3),2,
    [cut(-47,0,39,18,2),cut(3,0,47,18,2),cut(48,0,30,18,2)],0)
  box(back,black,0,0,-3.5,146,26,5)
  for(const s of sides)box(back,edge,76*s,0,-2.75,6,32,3.5)
  for(let i=0;i<8;i++)box(back,edge,-64+i*5,0,-.4,1.6,18,1.2)
  for(const [u,w] of [[-10,14],[9,14],[48,21]]){
    box(back,steel,u,0,0,w,12,2)
    box(back,rubber,u,0,1,w-2,9,.5)
    box(back,edge,u,1,1.3,w-5,2,.5)
  }
  for(const z of [-28,115])for(const y of [263,282])screw(-172.48,y,z,'x',-1)
  box(bay,carbon,-43.48,272.77,74.5,2,32,98)
}
