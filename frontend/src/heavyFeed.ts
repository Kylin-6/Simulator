import {Vector3} from 'three';

// Axle midpoint datum of 底盘2.3.SLDASM. Yaw bearing + 106 mm to Pitch1.
export const H01_BASE=.1718-.178725217205,H01_YAW=.12647455+.164+.001,H01_UPPER=.300;
export const H01_SHOULDER=H01_YAW+.105;
// Distances along the original four quarter bends, in metres.
// Split at the two pitch bearings, where the tangent is the rotation axis.
const arc=.060*Math.PI/2;
export const feedLengths=[.055+.05*Math.PI/2+.044,2*arc+.180,.034+arc+.058];
export function feedPoint(section:number,s:number,p=new Vector3()){
  if(section===0){
    if(s<.055)return p.set(0,s,0);
    if(s>=.055+.05*Math.PI/2)return p.set(0,.105,.050+s-.055-.05*Math.PI/2);
    const a=(s-.055)/.050;
    return p.set(0,.055+.050*Math.sin(a),.050*(1-Math.cos(a)));
  }
  if(section===1){
    if(s<arc)return p.set(.060*(1-Math.cos(s/.060)),0,.094+.060*Math.sin(s/.060));
    if(s<arc+.180)return p.set(.060+s-arc,0,.154);
    const a=(s-arc-.180)/.060;
    return p.set(.240+.060*Math.sin(a),0,.094+.060*Math.cos(a));
  }
  if(s<.034)return p.set(0,0,.094-s);
  if(s>=.034+arc)return p.set(.060+s-.034-arc,0,0);
  const a=(s-.034)/.060;
  return p.set(.060*(1-Math.cos(a)),0,.060*(1-Math.sin(a)));
}
