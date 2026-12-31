//! Private URDF optical frames and speed-module exit. The host poses every
//! joint from its own robot state. No per-frame client transforms are accepted.
use super::*;
use nalgebra::{Unit,Vector3};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Step {
    xyz:[f64;3], rotation:[f64;4], axis:[f64;3], source:String, slide:bool,
    gain:f64, bias:f64, min:f64, max:f64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Mount {
    xyz:[f64;3], normal:[f64;3], up:[f64;3], path:Vec<Step>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct PrivateMounts {
    scale:f64, lift:f64, exit_offset:f64,
    aim:Option<Mount>, vt03:Option<Mount>, speed:Option<Mount>,
}
type Frame=(Vector3<f64>,UnitQuaternion<f64>);
impl PrivateMounts {
    fn parse(data:&Value)->Result<Self,String>{
        let config:Self=serde_json::from_value(data.clone()).map_err(|_|"相机或测速机构数据无效")?;
        let valid=|v:f64|v.is_finite()&&v.abs()<=1e5;
        let unit=|a:&[f64]|(a.iter().map(|v|v*v).sum::<f64>()-1.).abs()<3e-6;
        if !valid(config.scale)||config.scale<=0.||!valid(config.lift)||!(0.0..=0.1).contains(&config.exit_offset){
            return Err("模块比例、高度或弹心前移量无效".into());
        }
        for m in [&config.aim,&config.vt03,&config.speed].into_iter().flatten(){
            if !unit(&m.normal)||!unit(&m.up)||Vector3::from(m.normal).dot(&Vector3::from(m.up)).abs()>1e-6
                ||!m.xyz.into_iter().all(valid)||!(1..=128).contains(&m.path.len()){
                return Err("模块挂点或方向无效".into());
            }
            for j in &m.path {
                if !j.xyz.into_iter().all(valid)||!unit(&j.axis)||!unit(&j.rotation)||j.min>j.max
                    ||![j.gain,j.bias,j.min,j.max].into_iter().all(valid)
                    ||!matches!(j.source.as_str(),"fixed"|"zero"|"constant"|"yaw"|"pitch"|"fold"|
                        "Chassis"|"Turret"|"Roll"|"TrimYaw"|"GunPitch"|"TdtSightYaw"|"TdtSightPitch"|"FoldArm"|"GunPitch_CAD"|"SmallYaw"){
                    return Err("无效的模块关节".into());
                }
            }
        }
        Ok(config)
    }
    fn pose(&self,r:&Robot,m:&Mount)->Frame{
        let mut p=Vector3::zeros();
        let mut rot=UnitQuaternion::identity();
        let yaw=r.heading-r.aim;
        let progress=r.transform_progress;
        let track=1.-tdt_smooth(progress/0.33);
        let slot=r.design_slot();
        let minor=||{
            let lead=(progress*5.).min(1.);
            -r.a234_trim_yaw.unwrap_or_default()*(1.-lead)-10_f64.to_radians()*lead
        };
        let mut tdt=None;
        for j in &m.path {
            p+=rot*Vector3::from(j.xyz);
            let [x,y,z,w]=j.rotation;
            rot*=UnitQuaternion::new_normalize(Quaternion::new(w,x,y,z));
            let angle=match j.source.as_str(){
                "fixed"|"TdtSightYaw"|"TdtSightPitch"=>continue,
                "Chassis" if slot==2734=>{
                    let a=folding_infantry::pose(slot,progress);
                    p+=rot*Vector3::new(0.,a[1]-j.xyz[1],0.);
                    rot*=UnitQuaternion::from_axis_angle(&Vector3::z_axis(),a[2]);
                    continue;
                }
                "Turret" if slot==2734=>yaw.sin().atan2(yaw.cos())*(1.-progress),
                "GunPitch" if slot==2734=>r.pitch*(1.-progress),
                "Turret" if slot==2773=>yaw-minor(),
                "Turret" if slot==2733&&progress>0.=>-OMNI_TUNNEL_YAW,
                "Turret" if slot!=2774=>yaw,
                "SmallYaw"=>minor(),
                "FoldArm" if slot==2773=>-a234_fold(progress),
                "FoldArm"=>-progress*OMNI_TUNNEL_TRAVEL,
                "GunPitch" if slot==2773=>r.pitch+a234_fold(progress),
                "GunPitch" if slot!=2774=>r.pitch,
                "GunPitch_CAD" if progress>0.=>progress*(OMNI_TUNNEL_TRAVEL+OMNI_TUNNEL_PITCH)-r.pitch,
                "GunPitch_CAD"=>0.,
                "Turret"=>-tdt.get_or_insert_with(||tdt_yaw(r,track)).0.euler_angles().2,
                "Roll"=>-tdt_roll(progress),
                "TrimYaw"=>-tdt.get_or_insert_with(||tdt_yaw(r,track)).1*track
                    -13_f64.to_radians()*tdt_smooth((progress-0.22)/0.68),
                "GunPitch"=>{
                    let low=(-10_f64).to_radians();
                    low+(r.pitch.clamp(low,35_f64.to_radians())-low)*track
                },
                source=>{
                    let signal=match source {
                        "yaw"=>yaw.sin().atan2(yaw.cos()),"pitch"=>r.pitch,"fold"=>progress,"constant"=>1.,_=>0.,
                    };
                    (signal*j.gain+j.bias).clamp(j.min,j.max)
                }
            };
            let axis=Unit::new_normalize(Vector3::from(j.axis));
            if j.slide {p+=rot*(*axis*angle);}
            else {rot*=UnitQuaternion::from_axis_angle(&axis,angle);}
        }
        // The imported root uses X forward, Y left, Z up. Engine Y is right.
        let map=|v:Vector3<f64>|Vector3::new(v.x,-v.y,v.z);
        let forward=map(rot*Vector3::from(m.normal)).normalize();
        let right=map(rot*Vector3::from(m.up)).cross(&forward).normalize();
        let basis=UnitQuaternion::from_basis_unchecked(&[forward,right,forward.cross(&right)]);
        let center=map(p+rot*Vector3::from(m.xyz))*self.scale+Vector3::z()*self.lift;
        (Vector3::new(r.x,r.y,r.z)+q(r)*center,q(r)*basis)
    }
    pub(super) fn aim(&self,r:&Robot)->Option<Frame>{
        Some(self.pose(r,self.aim.as_ref()?))
    }
    pub(crate) fn video(&self,r:&Robot)->Option<Frame>{
        Some(self.pose(r,self.vt03.as_ref()?))
    }
    pub(super) fn muzzle(&self,r:&Robot)->Option<([f64;3],[f64;3])>{
        let (p,rotation)=self.pose(r,self.speed.as_ref()?);
        let axis=rotation*Vector3::x();
        Some(((p+axis*self.exit_offset).into(),axis.into()))
    }
}

impl Engine {
    pub fn inspect_private_mounts(data:&Value)->Result<(),String>{
        if !data.is_null(){PrivateMounts::parse(data)?;}
        Ok(())
    }
    pub fn configure_private_mounts(&mut self,layouts:&Value)->Result<(),String>{
        if layouts.is_null(){return Ok(());}
        for (id,data) in layouts.as_object().ok_or("模块配置无效")?{
            let r=self.robots.iter_mut().find(|r|r.id==*id&&r.private_armor.is_some()).ok_or("需要私人机体")?;
            let config=PrivateMounts::parse(data)?;
            let slot=r.design_slot();
            for m in [&config.aim,&config.vt03,&config.speed].into_iter().flatten(){
                for j in &m.path {
                    let valid=match j.source.as_str(){
                        "Roll"|"TrimYaw"|"TdtSightYaw"|"TdtSightPitch"=>slot==2774,
                        "FoldArm"=>matches!(slot,2733|2773),
                        "Chassis"=>slot==2734,
                        "GunPitch_CAD"=>slot==2733,
                        "SmallYaw"=>slot==2773,
                        "Turret"|"GunPitch"=>matches!(slot,305|2771|2773|2774|2733|2734),
                        _=>true,
                    };
                    if !valid{return Err("模块挂点与基础机型不符".into());}
                }
            }
            r.private_mounts=Some(std::sync::Arc::new(config));
        }
        Ok(())
    }
}
