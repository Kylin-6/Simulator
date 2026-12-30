//! Side grips for the three keyed orientations of a virtual energy unit.
use super::{arm_ik, arm_points, limit_arm_workspace, q, Robot, Value};
use rapier3d::na::{Point3, Vector3};

/// Keep the original grip if it reaches the waist. Otherwise compare the
/// actual tool centres after the same joint and workspace stops as the servo.
pub(crate) fn feed(
    r: &Robot,
    arm: &Value,
    point: [f64; 3],
    nominal: [f64; 3],
    axis: [f64; 3],
    tolerance: f64,
) -> [f64; 3] {
    let local = q(r).inverse();
    let at = Point3::from(local * (Vector3::from(point) - Vector3::new(r.x, r.y, r.z)));
    let miss = |dir: Vector3<f64>| {
        // Roll and jaw opening do not move the tip.
        let joints = limit_arm_workspace(arm, arm_ik(arm, at, local * dir, 0.0, 0.0));
        (arm_points(arm, &joints)[3] - at).norm_squared()
    };
    let f = Vector3::from(nominal);
    let mut best = f;
    let mut error = miss(f);
    // Do not re-index a usable grip for a sub-tolerance improvement.
    if error <= tolerance * tolerance {
        return nominal;
    }
    // The side rails repeat every 120 degrees around the bore. Resolve
    // numerical ties in a fixed order so a parked wrist cannot chatter.
    let side = Vector3::from(axis).cross(&f) * (3.0_f64.sqrt() / 2.0);
    for dir in [side - f * 0.5, -side - f * 0.5] {
        if error <= 1e-12 {
            break;
        }
        let residual = miss(dir);
        if residual + 1e-12 < error {
            best = dir;
            error = residual;
        }
    }
    best.into()
}

/// Minimum residual for the measured 2712 rig at the active pin. The
/// shoulder yoke stays level. With the waist locked each shoulder moves
/// along a sagittal arc at a fixed lateral offset from the chassis.
pub(crate) fn dual_reach_error(r: &Robot, point: [f64; 3], secondary: bool) -> f64 {
    let local = q(r).inverse() * (Vector3::from(point) - Vector3::new(r.x, r.y, r.z));
    let forward = local.x - 0.117 - 0.018;
    let height = local.z - 0.373 - 0.036;
    let side = local.y - if secondary { 0.128 } else { -0.128 };
    let pitch = forward.atan2(height).clamp(0., std::f64::consts::FRAC_PI_6);
    let (s, c) = pitch.sin_cos();
    let distance = (forward - super::dual_launcher::SPINE * s).hypot(height - super::dual_launcher::SPINE * c).hypot(side);
    (distance - (0.212 + 0.201 + 0.121 - 0.0001)).max(0.)
}

/// Aim the heavy wrist at the moving grip, allowing for the slope under the chassis.
/// Only the feed direction is steered. The pin, grip centre, roll and all servo
/// limits remain those used by the referee and the physical arm.
pub(crate) fn wrist_feed(
    r: &Robot,
    arm: &Value,
    point: [f64; 3],
    nominal: [f64; 3],
    rotating: bool,
) -> [f64; 3] {
    use super::{arm_limit, n, p3};
    use std::f64::consts::{PI, TAU};
    let chassis = q(r);
    let local = chassis.inverse();
    let at = Point3::from(local * (Vector3::from(point) - Vector3::new(r.x, r.y, r.z)));
    let dir = local * Vector3::from(nominal);
    let miss = |feed| {
        let joints = limit_arm_workspace(arm, arm_ik(arm, at, feed, 0.0, 0.0));
        (arm_points(arm, &joints)[3] - at).norm_squared()
    };
    let error = miss(dir);
    if error < 1e-12 {
        return nominal;
    }
    let offset = at - p3(&arm["base_m"]);
    let reach = offset.x.hypot(offset.y);
    let length = n(arm, "tool_length_m");
    if reach <= length || length <= 0.0 {
        return nominal;
    }
    let height = at.z - n(arm, "shoulder_rest_z_m");
    let (low, high) = arm_limit(arm, 1);
    let pitch = dir.z.clamp((height - high) / length, (height - low) / length).clamp(-1.0, 1.0);
    let horizontal = (1.0 - pitch * pitch).sqrt();
    let tool = length * horizontal;
    let bearing = offset.y.atan2(offset.x);
    // Triangle at the wrist. Respect both the swivel and boom stops.
    let stop = arm_limit(arm, 3).1;
    let mut turn = stop - (stop.sin() * tool / reach).asin();
    if tool > 1e-9 {
        let boom = arm_limit(arm, 2).1;
        let cosine = (reach * reach + tool * tool - boom * boom) / (2.0 * reach * tool);
        turn = turn.min(cosine.clamp(-1.0, 1.0).acos());
    }
    let delta = (dir.y.atan2(dir.x) - bearing + PI).rem_euclid(TAU) - PI;
    let (s, c) = (bearing + delta.clamp(-turn, turn)).sin_cos();
    let adjusted = Vector3::new(horizontal * c, horizontal * s, pitch);
    let adjusted_error = miss(adjusted);
    if rotating && r.design_slot() == 2711 && adjusted_error > 1e-12 {
        // The triangle above assumes free mast rotation. At a slew stop
        // the tool must span the entire transverse offset. Solve the
        // remaining boom length along that ray instead of clamping the
        // mast after IK, which moves the tip off the pin as Q turns.
        let wrist = offset - adjusted * length;
        let slew = wrist.y.atan2(wrist.x);
        let (min, max) = arm_limit(arm, 0);
        if slew < min || slew > max {
            let (sin, cos) = slew.clamp(min, max).sin_cos();
            let along = offset.x * cos + offset.y * sin;
            let across = offset.y * cos - offset.x * sin;
            if across.abs() <= tool {
                let forward = (tool * tool - across * across).sqrt();
                let feed = Vector3::new(
                    (forward * cos - across * sin) / length,
                    (forward * sin + across * cos) / length,
                    pitch,
                );
                if along > forward && miss(feed) < adjusted_error.min(error) {
                    return (chassis * feed).into();
                }
            }
        }
    }
    if matches!(r.design_slot(), 2711 | 2712) && adjusted_error > 1e-12 {
        // At the near stop the wrist must bend farther to leave the
        // minimum boom length. Solve the inner radius of the same annulus.
        let (short, _) = arm_limit(arm, 2);
        if tool > 1e-9 && reach < short + tool {
            let cos_min = (reach * reach + tool * tool - short * short) / (2.0 * reach * tool);
            let min_turn = cos_min.clamp(-1., 1.).acos();
            if min_turn <= turn {
                let (sn, cs) = (bearing + delta.signum() * min_turn).sin_cos();
                let near = Vector3::new(horizontal * cs, horizontal * sn, pitch);
                if miss(near) < adjusted_error.min(error) { return (chassis * near).into(); }
            }
            // At the inner stop the closest grip is tangent to the boom.
            // Use the allowed wrist swivel and pitch the tool upwards so
            // its horizontal projection just reaches that tangent.
            let projected = (-short * stop.cos()).clamp(0., length);
            let pitch = (1. - (projected / length).powi(2)).sqrt();
            let turn = stop - (projected * stop.sin()).atan2(short + projected * stop.cos());
            let (sn, cs) = (bearing + delta.signum() * turn).sin_cos();
            let near = Vector3::new(cs * projected / length, sn * projected / length, if height >= length { pitch } else { -pitch });
            if miss(near) < adjusted_error.min(error) { return (chassis * near).into(); }
        }
    }
    if adjusted_error < error { (chassis * adjusted).into() } else { nominal }
}
