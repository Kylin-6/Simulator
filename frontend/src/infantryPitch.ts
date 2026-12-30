import {Vector3,type Object3D} from 'three';

// Ball centres follow the same pitch arc as the slider. Beyond the end of
// the slot they enter the vertical chassis tube. Units are mm in the model
// generator and metres in the game.
function bindRounds(yaw:Object3D,head:Object3D){
  const stack=yaw.getObjectByName('FeedRounds');
  const inlet=head.getObjectByName('LauncherInlet');
  if(!stack||!inlet)throw Error('Missing infantry feed');
  const {x,y}=inlet.position;
  const radius=Math.hypot(x,y),mm=radius/stack.userData.arcRadiusMm;
  const pitchMax=stack.userData.maxPitch;
  const spacing=17.6*mm,step=2*Math.asin(spacing/(2*radius));
  const arc=(p:Vector3,a:number)=>p.set(head.position.x+x*Math.cos(a)-y*Math.sin(a),
    head.position.y+x*Math.sin(a)+y*Math.cos(a),head.position.z);
  const throat=arc(new Vector3(),pitchMax);
  const column=(p:Vector3,h:number)=>{
    const t=Math.max(0,(h+5*mm)/(throat.y+5*mm));
    // Move laterally before entering the narrow, offset cheeks.
    const lateral=Math.min(1,Math.max(0,(h+5*mm)/(13*mm)));
    return p.set(throat.x*t*t,h,throat.z*lateral);
  };
  const balls=stack.children;
  let previousAngle=NaN;
  return (angle:number)=>{
    if(angle===previousAngle)return;
    previousAngle=angle;
    let i=0;
    for(;i<balls.length&&angle+i*step<=pitchMax+1e-8;i++)arc(balls[i].position,angle+i*step);
    if(i===0){arc(balls[0].position,pitchMax);i=1;}
    // Fit the one pair straddling the transition by chord length, so the
    // rounds never merge or jump between two equally spaced rows.
    if(i<balls.length){
      const prev=balls[i-1].position,p=balls[i].position;
      let lo=prev.y-spacing,hi=throat.y;
      for(let j=0;j<14;j++){
        const h=(lo+hi)/2;
        if(column(p,h).distanceToSquared(prev)>spacing*spacing)lo=h;
        else hi=h;
      }
      i++;
    }
    for(;i<balls.length;i++){
      const prev=balls[i-1].position;
      const drop=Math.sqrt(spacing**2-prev.x**2-prev.z**2);
      balls[i].position.set(0,prev.y-drop,0);
    }
  };
}

// Equal cranks form a parallelogram with the fixed motor-to-bearing span.
export function bindInfantryPitch(yaw:Object3D,head:Object3D){
  if(!yaw.getObjectByName('Gooseneck'))return;
  const crank=yaw.getObjectByName('PitchCrank');
  if(!crank)return;
  const coupler=crank.getObjectByName('PitchCoupler');
  if(!coupler)throw Error('Missing infantry pitch coupler');
  const upper=head.getObjectByName('UpperSlide'),lower=head.getObjectByName('LowerSlide');
  const updateRounds=yaw.getObjectByName('FeedRounds')?.userData.pivotFeed?undefined:bindRounds(yaw,head);
  return ()=>{
    crank.rotation.z=head.rotation.z;
    coupler.rotation.z=-head.rotation.z;
    // The two steel tongues have their own pivot pins. At the top the
    // shoe stays level in the fixed slot. At the lower stop follow the
    // measured travel limit of the slot, returning to the CAD rest pose.
    if(upper&&lower){
      upper.rotation.z=-Math.max(0,head.rotation.z);
      lower.rotation.z=Math.min(0,1.24*(head.rotation.z+6.003303*Math.PI/180));
    }
    updateRounds?.(head.rotation.z);
  };
}
