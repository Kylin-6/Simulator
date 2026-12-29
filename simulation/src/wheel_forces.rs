use super::*;

pub(super) type Patch = (Point<f64>, Vector<f64>, f64);

pub(super) struct WheelForces {
    pub forces: [Vector<f64>; 4],
    pub drive_scale: f64,
    pub yaw: f64,
}

/// Distribute a turn as a couple about the centre of pressure. On level
/// ground the spin forces sum to zero and their moment is exactly yaw.
/// A single loaded patch can push, but cannot generate an independent couple.
pub(super) fn resolve(
    patches: &[Patch],
    drive: Vector<f64>,
    yaw: f64,
    friction: f64,
    steering_axis: Option<Vector<f64>>,
) -> WheelForces {
    let mut result = WheelForces {
        forces: [Vector::zeros(); 4],
        drive_scale: 0.,
        yaw: 0.,
    };
    let load: f64 = patches.iter().map(|p| p.2).sum();
    if load <= 1e-9 {
        return result;
    }
    // On a two-wheel turn the motors control *differential* thrust. Splitting
    // forward effort by load instead adds a yaw command whenever the chassis
    // rolls. Side scrub is passive and uses the grip left by each motor.
    if let (Some(axis), [a, b]) = (steering_axis, patches) {
        let side = Vector::z().cross(&axis);
        let span = (b.0 - a.0).dot(&side);
        if span.abs() > 1e-6 && a.2 > 0. && b.2 > 0. {
            let along = drive.dot(&axis) * 0.5;
            let lateral = drive.dot(&side);
            let diff = yaw / span;
            let thrust = [along + diff, along - diff];
            let mut scale = 1_f64;
            for (request, (_, _, weight)) in thrust.iter().zip(patches) {
                if request.abs() > friction * weight {
                    scale = scale.min(friction * weight / request.abs());
                }
            }
            for (k, (_, normal, weight)) in patches.iter().enumerate() {
                let forward = thrust[k] * scale;
                let spare = ((weight * friction).powi(2) - forward.powi(2))
                    .max(0.)
                    .sqrt();
                let f = axis * forward + side * (lateral * weight / load).clamp(-spare, spare);
                result.forces[k] = f - normal * f.dot(normal);
            }
            result.drive_scale = scale;
            result.yaw = yaw * scale;
            return result;
        }
    }
    let centre = patches
        .iter()
        .map(|(p, _, weight)| p.coords * *weight)
        .sum::<Vector<f64>>()
        / load;
    let mut inertia = 0.;
    let mut reach = 0_f64;
    for (arm, (p, _, weight)) in result.forces.iter_mut().zip(patches) {
        if *weight <= 0. {
            continue;
        }
        *arm = Vector::z().cross(&(p.coords - centre));
        inertia += weight * arm.norm_squared();
        reach = reach.max(arm.norm());
    }
    // Bound the couple alone first, so a wheel just lifting off cannot
    // eliminate translation at the other wheels. Then fit both requests into
    // each tyre's friction circle with one common multiplier.
    let turn = if inertia > 1e-12 {
        (yaw / inertia).clamp(-friction / reach, friction / reach)
    } else {
        0.
    };
    let mut scale = 1_f64;
    for (force, (_, normal, weight)) in result.forces.iter_mut().zip(patches) {
        if *weight <= 0. {
            continue;
        }
        let effort = drive / load + *force * turn;
        let tangent = effort - normal * effort.dot(normal);
        let magnitude = tangent.norm();
        if magnitude > friction {
            scale = scale.min(friction / magnitude);
        }
        *force = tangent * *weight;
    }
    for force in &mut result.forces[..patches.len()] {
        *force *= scale;
    }
    result.drive_scale = scale;
    result.yaw = turn * inertia * scale;
    result
}
