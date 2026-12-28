const smooth=(t,a,b)=>{
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
};
// Inspection fixture only. Keep the rear contact on the floor while the front
// clears the corner, then retract the rear slide against the second riser.
export function stair(t,wheelbase,radius,height=.09){
  const half=wheelbase/2,up=smooth(t,.12,.33),forward=smooth(t,.33,.68),rear=smooth(t,.68,.86);
  const angle=Math.asin(.55*height/wheelbase)*up*(1-smooth(t,.33,.52));
  const front=height*up;
  const extension=(front-height*rear-wheelbase*Math.sin(angle))/Math.cos(angle);
  const y=front+radius*(1-Math.cos(angle))-half*Math.sin(angle);
  const edge=half*Math.cos(angle)-radius*Math.sin(angle)+radius+.075*(1-smooth(t,0,.12))-wheelbase*forward-.205*smooth(t,.86,1);
  return {extension,angle,y,edge,travel:half+radius+.075-edge};
}
