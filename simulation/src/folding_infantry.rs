// Mesh samples from scripts/build_infantry.mjs. Metres in the simulation
// frame. Top, deck y (Three), deck pitch, trunnion height, rear and front
// axle x, half track, then the four moving armour centres in face order.
use super::*;
static POSES: [[[f64;19];151];2] = include!("infantry_envelope.in");
pub(crate) fn pose(slot:u32,p:f64)->[f64;19] {
    let rows=&POSES[match slot {2734=>0,2735=>1,_=>unreachable!()}];
    let u=p.clamp(0.,1.)*150.;
    let i=(u as usize).min(149);
    std::array::from_fn(|j|rows[i][j]+(rows[i+1][j]-rows[i][j])*(u-i as f64))
}
pub(crate) fn plates(slot:u32,p:f64)->[[f64;3];4] {
    let sample=pose(slot,p);
    std::array::from_fn(|i|std::array::from_fn(|j|sample[7+i*3+j]))
}
const ORIGIN_HULL: (f64,f64,f64,f64) = (0.202,0.106,0.052,0.053);

// Vertical distance from the standing axle pivot to the pitched front deck corner.
pub(super) fn origin_clearance(hip: f64, pitch: f64) -> f64 {
    let a = pose(2735, 0.);
    let (hx, _, hz, _) = ORIGIN_HULL;
    (hip - a[1] + hz) * pitch.cos() + (hx - a[4]) * pitch.sin()
}

pub(super) fn hull(slot:u32,p:f64,legs:Option<[f64;2]>,hip:f64)->ColliderBuilder {
    let a=pose(slot,p);
    let origin=slot==2735;
    let (hx,hy,hz,rad)=if origin {ORIGIN_HULL} else {(0.1565,0.1465,0.045,0.065)};
    let mut parts=vec![
        (Isometry::new(vector![0.,0.,a[1]],Vector::y()*-a[2]),SharedShape::cuboid(hx,hy,hz)),
        (Isometry::translation(0.,0.,a[0]-0.06),SharedShape::cuboid(0.09,0.10,0.06)),
    ];
    for (i,s) in [-1.,1.].into_iter().enumerate() {
        let (x,z)=if origin && p==0. {
            let l=legs.map_or(0.125,|v|v[i]);
            (a[4]-l*hip.sin(),0.178-l*hip.cos())
        } else {(a[4],rad)};
        parts.push((Isometry::translation(x,s*a[6],z), SharedShape::ball(rad*0.6)));
        if !origin {
            parts.push((Isometry::translation(a[5],s*a[6],rad), SharedShape::ball(rad*0.6)));
        } else {
            // The small tyre rolls via wheel_contact. The fixed side plates
            // are above it. A rigid tyre here would snag on the lip of the ramp.
            let z=a[1]+0.181*a[2].sin()-0.014*a[2].cos();
            parts.push((Isometry::translation(0.181,s*0.103,z),SharedShape::ball(0.017)));
        }
    }
    for [x,y,z] in plates(slot,p) {
        parts.push((Isometry::translation(x,y,z),SharedShape::ball(0.018)));
    }
    ColliderBuilder::compound(parts)
}
pub(super) fn muzzle(r:&Robot)->([f64;3],[f64;3]){
    let a=pose(r.design_slot(),r.transform_progress);
    let (x,y,z,h)=if r.design_slot()==2735 {(0.031,0.,0.100,0.)} else {(0.043,-0.006,0.127,0.011)};
    let yaw=r.aim-r.heading;
    let travel=1.-r.transform_progress;
    let mount=q(r)*UnitQuaternion::from_axis_angle(&Vector::y_axis(),-a[2])
        *UnitQuaternion::from_axis_angle(&Vector::z_axis(),yaw.sin().atan2(yaw.cos())*travel);
    let head=mount*UnitQuaternion::from_axis_angle(&Vector::y_axis(),-r.pitch*travel);
    let pivot=vector![r.x,r.y,r.z]+q(r)*vector![0.,0.,a[1]]+mount*vector![x,y,z];
    ((pivot+head*vector![r.muzzle_reach_m,0.,h]).into(),(head*Vector::x()).into())
}
