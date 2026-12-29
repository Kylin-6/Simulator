import mount from './balance_mount.json' with {type:'json'};
import chassis from './balance_chassis.json' with {type:'json'};

// 平衡小车总装, default configuration. Positions in the CAD cache are in
// hundredths of a mm. Keep the offsets in the same frame until cadParts.
function transform(part,fn){
  const points=[];
  for(let i=0;i<part.points.length;i+=3)points.push(...fn(...part.points.slice(i,i+3)).map(Math.round));
  return {...part,points};
}
const fixed=chassis.Chassis_CAD;
// 后侧保护板-2-1 and 后侧保护板-2-3 share orientation, 187 mm apart.
const opposite=transform(fixed[89],(x,y,z)=>[x,y,z+18700]);
const input=[142,147,148,149],output=[141,143,146,151,152,153,154,155,162];
const moving=new Set([...input,...output,140]); // replace the coarse flange
export const frame=fixed.filter((_,i)=>!moving.has(i)).concat(opposite);

// TB48电池 and its three supports from 电池架装配-1. Terminate the
// holder's cable stub at the inside face of 弹仓后面.
export const battery=[mount.lower,mount.TB48,mount.strap,
  transform(mount.holder,(x,y,z)=>[Math.min(-11231,x),y,z])];

// Undo the assembly's saved yaw using the 平衡小头-交-1 axes. The two
// side bores then lie at x=±23, y=364.5 on the z=±14.8 cheeks.
const c=-.711991073692441,s=.702188515273701;
export const driven=[mount.flange,mount.bolt,...output.map(i=>fixed[i])].map(part=>
  transform({...part,material:1},(x,y,z)=>[c*x+s*z,y,-s*x+c*z]));
export const driver=input.map(i=>transform(fixed[i],(x,y,z)=>[x+6500,y,z]));

// The lower plate origins coincide with yaw. Keep the pitch datum and
// all bearing centres above the lower mounting tabs unchanged.
export function seatNeck(parts,[dx,dy,dz]){
  return parts.map((part,i)=>i>=8?part:transform(part,(x,y,z)=>{
    const weight=Math.min(1,Math.max(0,(37600-dy*100-y)/650));
    return [x-dx*100*weight,y,z-dz*100*weight];
  }));
}
