//! 24 V output-shaft limits from Damiao's 2026-10-28 guide and LK MG series.
//! Motor values are output-referred. Rig adds its estimated load separately.
use super::*;

#[derive(Clone, Copy)]
pub(super) struct Motor {
    rpm: f64,
    peak_nm: f64,
    peak_a: f64,
    kt: f64,
    inertia: f64,
}
// DJI GM6020 User Guide v1 p.12. Limit to the continuous 1.2 Nm.
// Derived no-load inertia J = mechanical time constant / speed-torque slope.
pub(super) const GM6020: Motor = Motor {
    rpm:320., peak_nm:1.2, peak_a:1.2/0.741, kt:0.741, inertia:0.003*60./(156.*std::f64::consts::TAU),
};
pub(super) const J4310: Motor = Motor { rpm:200., peak_nm:7., peak_a:7.5, kt:0.945, inertia:1.8e-5*100. };
// LK MG series C3. 202 g cm² reflected through 10:1. Current is the
// ideal torque equivalent, not a measured controller current limit.
pub(super) const MG4010E_I10: Motor = Motor {
    rpm:320., peak_nm:4.5, peak_a:4.5/(0.07*10.), kt:0.07*10., inertia:202e-7*100.,
};
pub(super) const J4310P: Motor = Motor { rpm:200., peak_nm:12.5, peak_a:20., kt:0.882, inertia:1.9e-5*100. };
pub(super) const J4340P: Motor = Motor { rpm:52.5, peak_nm:27., peak_a:8., kt:4.074, inertia:2e-5*1600. };
pub(super) const J8009: Motor = Motor { rpm:168., peak_nm:40., peak_a:40., kt:1.261575, inertia:1.95e-4*81. };

pub(super) fn rpm_rate(rpm:f64)->f64 { rpm*std::f64::consts::TAU/60. }

// Use the same boom and payload centres as the articulated mass update.
pub(super) fn lift_work(arm:&Value, from:[f64;7], to:[f64;7], boom:f64, load:f64,
    rotation:UnitQuaternion<f64>) -> f64 {
    if from==to {return 0.;}
    let a=arm_points(arm,&from);
    let b=arm_points(arm,&to);
    let lever=(b[1]-a[1]+(b[2]-a[2]))*0.5;
    let rise=(rotation*lever).z*boom+(rotation*(b[3]-a[3])).z*load;
    rise.max(0.)*9.81/PHYSICS_DT
}

impl Motor {
    pub fn axial_limit(self,lever:f64)->f64{self.peak_nm.min(self.peak_a*self.kt)/lever.max(1e-6)}
    pub fn current(self,torque:f64)->f64{(torque/self.kt).clamp(-self.peak_a,self.peak_a)}
    pub fn loaded(mut self, inertia:f64)->Self{
        self.inertia+=inertia;
        self
    }
    pub fn limit(self, rate:f64)->f64 { rate.min(rpm_rate(self.rpm)) }
    pub fn step(self, delta:f64, command:f64, previous:f64)->(f64,f64,f64) {
        let max_rate=self.limit(command);
        let target=(delta/PHYSICS_DT).clamp(-max_rate,max_rate);
        let torque=((target-previous)*self.inertia/PHYSICS_DT)
            .clamp(-self.peak_nm,self.peak_nm);
        let amps=(torque/self.kt).clamp(-self.peak_a,self.peak_a);
        let rate=previous+amps*self.kt*PHYSICS_DT/self.inertia;
        let watts=(0.5*self.inertia*(rate*rate-previous*previous)/PHYSICS_DT).max(0.);
        (rate,amps,watts)
    }
}

#[test]
fn shaft_joint_limits_reversal_and_speed() {
    let (rate,amps,watts)=J4340P.step(1.,8.,0.);
    assert!((rate-rpm_rate(52.5)).abs()<1e-10 && amps<=8. && watts>0.);
    let (reverse,current,_)=J4340P.step(-1.,8.,rate);
    assert!(reverse > -rate && current<0. && current.abs()*4.074<=27.);
}
