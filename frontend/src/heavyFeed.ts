import {DataTexture,LinearFilter,LinearMipmapLinearFilter,MeshStandardMaterial,RepeatWrapping,SphereGeometry,Vector3} from 'three';

// Axle midpoint datum of 底盘2.3.SLDASM. Yaw bearing + 106 mm to Pitch1.
export const H01_BASE=.1718-.178725217205,H01_YAW=.12647455+.164+.001,H01_UPPER=.300;
export const H01_SHOULDER=H01_YAW+.105;
// Camera sleeve meets the upper arm at 122.6 degrees relative bend.
// The rear deck limits the absolute shoulder at high elevation.
export const h01FiringShoulder=(pitch:number)=>Math.min(155*Math.PI/180,120*Math.PI/180+pitch);
// Contact face of each front energy-unit seat, in chassis coordinates.
export const H01_BAY={x:.225,y:.342,z:.22};
// The rear magazine sits over the pickup end of HCFeedDisk.
export const H01_HOPPER={x:-.174,y:.149,length:.089,halfWidth:.131};
export const H01_ROUND_RADIUS=.021;
export const H01_PICKUP_X=H01_BASE-2*.049;
export const hopperRounds:Vector3[]=[];
const pitch=2*H01_ROUND_RADIUS;
for(let layer=0;layer<2;layer++){
  const y=H01_HOPPER.y+H01_ROUND_RADIUS+layer*pitch*Math.sqrt(3)/2;
  const order=layer?[-.5,.5,-1.5,1.5]:[0,-1,1,-2,2];
  for(const x of [-.107-pitch,-.107])for(const column of order){
    // Leave the rear pocket in the disk visible through the tray cutout.
    if(x===-.107&&Math.abs(column)<1)continue;
    hopperRounds.push(new Vector3(x,y,column*pitch));
  }
}

// A single tangent-space map for the whole feed. Stagger the rings and
// reduce their population near the poles to keep the dimples circular.
function roundSurface(){
  const width=256,height=128,rings=16,texels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++){
    const v=(y+.5)*rings/height,row=Math.floor(v),dy=(v-row-.5)*2.2;
    const span=2*rings*Math.sin(Math.PI*(row+.5)/rings);
    const count=Math.round(span*.88);
    for(let x=0;x<width;x++){
      const u=(x+.5)*count/width+.5*(row%2);
      const dx=(u-Math.floor(u)-.5)*span/count*2.2;
      const slope=.87*Math.max(0,1-dx*dx-dy*dy);
      const nx=-dx*slope,ny=-dy*slope,nz=Math.sqrt(1-nx*nx-ny*ny);
      const i=4*(y*width+x);
      texels[i]=Math.round(127.5*(nx+1));
      texels[i+1]=Math.round(127.5*(ny+1));
      texels[i+2]=Math.round(127.5*(nz+1));
      texels[i+3]=255;
    }
  }
  const normalMap=new DataTexture(texels,width,height);
  normalMap.wrapS=RepeatWrapping;
  normalMap.magFilter=LinearFilter;
  normalMap.minFilter=LinearMipmapLinearFilter;
  normalMap.generateMipmaps=true;
  normalMap.needsUpdate=true;
  return {
    geometry:new SphereGeometry(H01_ROUND_RADIUS,16,10),
    material:new MeshStandardMaterial({color:0xffffff,roughness:.46,normalMap,transparent:true,opacity:.79}),
  };
}
let surface:ReturnType<typeof roundSurface>|undefined;
export function heavyRound(){return surface??=roundSurface();}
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
