import {course,contact,measure} from '../tunnel_trio/trial.mjs'
import {bindFoldingOmni} from '../../frontend/src/foldingOmni.ts'
const {cos,sin,hypot,min,max,PI}=Math
export const clamp=(x,lo,hi)=>max(lo,min(hi,x))
const approach=(a,b,d)=>a+clamp(b-a,-d,d)
export {course}

// Local inspection lane. Use the shipped rig and triangle / lintel test from
// the original trial. The flat track uses velocity controls, independent of Rapier.
export class Drive {
  constructor(root,model,drive=true){
    const get=n=>root.getObjectByName(n)
    this.rig={root}
    this.model=model
    this.foldArm=bindFoldingOmni(root)
    this.head=get('GunPitch')
    this.turret=get('Turret')
    this.wheels=[0,1,2,3].map(i=>get('Wheel_'+i))
    this.drive=drive
    this.reset()
  }
  reset(){
    Object.assign(this,{x:0,z:0,heading:0,speed:0,slide:0,omega:0,yaw:0,pitch:0,
      fold:0,target:0,elapsed:0,started:false,done:false,auto:false,paused:false,block:'',flash:0})
    for(const w of this.wheels)w.rotation.z=0
    this.apply()
  }
  apply(){
    this.turret.rotation.y=this.yaw
    this.head.rotation.z=this.pitch
    this.foldArm(this.fold)
    this.rig.root.updateMatrixWorld(true)
    this.box=measure(this.rig.root,this.heading)
    const local=this.heading?measure(this.rig.root):this.box
    this.length=local.front-local.back
  }
  get inside(){return this.x+this.box.front>course.start&&this.x+this.box.back<course.end}
  warn(reason){this.block=reason;this.flash=.72}
  setFold(value){
    this.auto=false
    if(this.drive&&this.inside&&value<this.fold){this.warn('roof');return}
    const old=this.fold
    this.fold=clamp(value,0,1)
    this.apply()
    if(this.drive&&contact(this.x,this.z,this.box)){
      this.fold=old;this.apply();this.warn('retreat')
    }
    this.target=this.fold
  }
  toggle(){
    this.auto=false
    if(this.drive&&this.inside&&this.target>0){this.warn('roof');return}
    this.target=this.target>.5?0:1
    this.paused=false
  }
  // For each wheel project travel onto its rolling plane, plus the yaw term.
  roll(forward,right,delta){
    for(let i=0;i<4;i++){
      const x=i<2?-1:1,z=i%2?-1:1
      const a=this.model.chassis_type==='omni'?Math.SQRT1_2:1
      const leg=this.wheels[i].position.x
      const path=this.model.chassis_type==='omni'
        ? (forward*z-right*x+delta*(this.model.wheelbase_m+this.model.track_m)/2)*a
        : forward-x*z*right+delta*z*(Math.abs(leg)+this.model.track_m/2)
      this.wheels[i].rotation.z-=path/this.model.wheel_radius_m
    }
  }
  step(dt,keys={}){
    if(this.paused)return
    if((this.flash-=dt)<=0)this.block=''
    const axis=(a,b)=>Number(!!keys[a])-Number(!!keys[b])
    const low=this.target>.5
    if(this.auto)this.target=this.x>.18&&this.x<course.end+.39?1:0
    const f=this.auto?1:axis('KeyW','KeyS'),r=this.auto?0:axis('KeyD','KeyA'),turn=this.auto?0:axis('KeyQ','KeyR')
    if(!this.done&&this.drive&&(this.started||f||r||turn)){this.elapsed+=dt;this.started=true}
    const old=[this.fold,this.yaw,this.pitch,this.heading]
    this.fold=approach(this.fold,this.target,dt/this.model.transform_time_s)
    if(low||this.target>0){
      this.yaw=approach(this.yaw,0,dt*5);this.pitch=approach(this.pitch,0,dt*2.2)
    }else{
      this.yaw=clamp(this.yaw+axis('ArrowLeft','ArrowRight')*dt*1.85,-PI,PI)
      this.pitch=clamp(this.pitch+axis('ArrowUp','ArrowDown')*dt*.83,...this.model.pitch_limits_rad)
    }
    this.omega=this.drive?approach(this.omega,turn*1.65,dt*6):0
    const delta=this.omega*dt
    this.heading+=delta
    if(old[0]!==this.fold||old[1]!==this.yaw||old[2]!==this.pitch||delta){
      this.apply()
      const reason=this.drive&&contact(this.x,this.z,this.box)
      if(reason){
        ;[this.fold,this.yaw,this.pitch,this.heading]=old
        this.omega=0
        this.apply()
        this.warn(reason==='height'?'retreat':reason)
      }
    }
    if(!this.drive)return
    const top=this.auto?(this.x<1?.69:this.x>2.95?.72:1.15)
      : (keys.ShiftLeft||keys.ShiftRight?this.model.speed_reference_mps:1.28)/max(1,hypot(f,r))
    this.speed=approach(this.speed,f*top,dt*(f?3.6:7))
    this.slide=approach(this.slide,r*top,dt*(r?3.6:7))
    const c=cos(this.heading),s=sin(this.heading)
    let dx=dt*(this.speed*c+this.slide*s),dz=dt*(this.slide*c-this.speed*s)
    // Brake before any part enters, so lowering at the line always works.
    if(this.box.top>course.ceiling&&
      (this.x<course.start&&this.x+dx+this.box.front>course.start&&dx>0||
       this.x>course.end&&this.x+dx+this.box.back<course.end&&dx<0)){
      this.warn(this.target===1?'lower':'height');dx=0;this.speed=0
    }
    dx=clamp(dx,-.65-this.x,course.finish+.65-this.x)
    const wall=contact(this.x+dx,this.z+dz,this.box)
    if(wall){
      this.warn(wall)
      if(contact(this.x+dx,this.z,this.box))dx=0
      if(contact(this.x+dx,this.z+dz,this.box))dz=0
      this.speed=this.slide=0
    }
    this.x+=dx;this.z+=dz
    this.roll(dx*c-dz*s,dx*s+dz*c,this.omega*dt)
    if(!this.done&&this.x>=course.finish){
      this.done=true;this.speed=this.slide=0;this.auto=false
    }
  }
}
