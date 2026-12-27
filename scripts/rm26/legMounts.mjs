import {group,disc,box,carbon,steel,edge,black,sides,turn} from '../tunnel_trio/parts.mjs'
import {profile} from './fabrication.mjs'

// Fixed side plates and the return to the finned case, fitted to the
// 14 s close-up of 步兵“压缩包”. The two moving cheeks belong to legSuspension.
export function legMounts(deck){
  for(let i=0;i<4;i++){
    const {x,z}=deck.getObjectByName('Swing'+i).position
    const sx=Math.sign(x),sz=Math.sign(z)
    const seat=group(deck,'',x,0,sz*140)
    const face=(points)=>points.map(([u,v])=>[sx*u,v])
    const bore=Array.from({length:32},(_,j)=>[33*Math.cos(j*turn/32),33*Math.sin(j*turn/32)])
    profile(seat,carbon,0,0,sz*6,face([[-41,-33],[-34,-44],[44,-44],[58,-29],
      [58,27],[42,45],[-23,45],[-41,28]]),6,[bore],3)
    // Horizontal flanges close the gap between the case wall and the cheek.
    for(const s of sides){
      box(seat,edge,5*sx,s*40,0,72,6,10)
      for(const u of [-28,35])disc(seat,steel,sx*u,s*37,sz*10,2.6,2,'z',6)
    }
    const web=group(seat,'',sx*52,0,0)
    web.rotation.y=sz*Math.PI/2
    profile(web,edge,0,0,0,[[-9,-30],[9,-30],[21,-17],[21,19],[10,34],[-9,34]],5,
      [[[-3,-19],[5,-19],[15,-12],[15,13],[5,23],[-3,23]]],3)
    // Thin strap above the pivot leading onto the side enclosure.
    const top=group(seat,'',0,46.5,0)
    top.rotation.x=Math.PI/2
    profile(top,black,0,0,0,face([[-9,-10*sz],[32,-32*sz],[54,-32*sz],
      [54,-7*sz],[32,4*sz],[-9,4*sz]]),3,
      [face([[11,-12*sz],[34,-25*sz],[43,-25*sz],[43,-14*sz],[29,-7*sz],[11,-5*sz]])],2)
    for(const [u,v] of [[0,-4],[48,-20]])disc(top,steel,sx*u,sz*v,-2.3,2.5,1.6,'z',6)
  }
}
