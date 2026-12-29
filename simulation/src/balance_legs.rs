//! Serial-leg actuators. Only the tyre contact loop can apply vertical force.
//! No part of the controller writes a body pose, velocity or landing time.
use super::*;

#[derive(Clone, Copy, Default, PartialEq)]
pub(super) enum Stroke {
    #[default]
    Idle,
    Push {
        remaining: f64,
        strength: f64,
    },
    Retract,
    Reach,
}

impl Stroke {
    pub(super) fn begin(d: &Value, strength: f64) -> Self {
        Self::Push {
            remaining: n(d, "jump_duration_s"),
            strength,
        }
    }

    /// The pressure pulse has a finite duration. End it earlier at loss of
    /// support or the extension stop. A second contact cannot restart it.
    pub(super) fn advance(&mut self, cmd: &mut f64, d: &Value, r: &Robot, vz: f64, wanted: f64) {
        let travel = n(d, "leg_speed_mps") * PHYSICS_DT;
        let max = n(d, "leg_max_m");
        let min = n(d, "leg_min_m");
        match self {
            Self::Push { remaining, .. }
                if *remaining <= 0.
                    || r.wheel_loads_n[..2].iter().all(|load| *load <= 0.)
                    || r.legs.iter().all(|l| *l >= max - 1e-8) =>
            {
                // Start retracting at the measured axle length, not the
                // unloaded spring setting.
                *cmd = r.legs[0].max(r.legs[1]).clamp(min, max);
                *self = Self::Retract;
            }
            Self::Retract if vz <= 0. => *self = Self::Reach,
            Self::Reach if r.wheel_loads_n[..2].iter().any(|l| *l > 0.) => *self = Self::Idle,
            _ => {}
        }
        let target = match self {
            Self::Push { .. } | Self::Reach => max,
            Self::Retract => min,
            Self::Idle => wanted,
        };
        let previous = *cmd;
        *cmd = approach(previous, target, travel);
        // A loaded damper follows compression. Do not retract a supporting
        // wheel faster than the hip descends during impact.
        if *self == Self::Idle && vz < 0. && r.wheel_loads_n[..2].iter().any(|load| *load > 0.) {
            // Keep the contact just inside the shape cast at the end of travel.
            let reach = r.legs[0].max(r.legs[1]) + 1e-5;
            *cmd = (*cmd).max(reach.min(previous));
        }
    }

    pub(super) fn demand(&mut self, d: &Value, mass: f64) -> Option<(f64, f64)> {
        let Self::Push {
            remaining,
            strength,
        } = self
        else {
            return None;
        };
        // Unload the last 15% of the motor pulse progressively. This is a
        // controller setting, not a correction based on the height reached.
        let release = 0.15 * n(d, "jump_duration_s");
        let scale = ((*remaining - 0.5 * PHYSICS_DT) / release).clamp(0., 1.);
        *remaining -= PHYSICS_DT;
        let force = 0.5 * mass * 9.81 * (1. + n(d, "jump_thrust_gain") * *strength);
        Some((force, scale))
    }
}

pub(super) struct Ledge {
    pub gap: f64,
    pub rise: f64,
    pub stairs: bool,
}

impl Ledge {
    /// Reduce the requested drive speed through the normal wheel controller.
    /// A narrow tread has less room for the next contact and compression.
    pub fn speed_limit(&self, d: &Value) -> f64 {
        let approach = n(d, "leg_speed_mps") * if self.stairs { 0.4 } else { 1. };
        let left = (self.gap - self.launch_gap(d, approach) - 0.3).max(0.);
        approach + left * 1.5
    }

    pub fn launch_gap(&self, d: &Value, speed: f64) -> f64 {
        // Allow the wheel to start folding before it reaches the vertical face.
        let radius = n(d, "wheel_radius_m");
        let stroke = speed * n(d, "jump_duration_s");
        (1.25 * radius + stroke).max(stroke * 2.15)
    }
}
// RM27 RobotModel.hpp constSet: -(T_L + T_R), columns 8 and 9.
// The game has one pitch DOF. Retain its calibrated nominal torque and
// schedule the two gains independently with the measured linkage lengths.
pub(super) fn pitch_scale(model: u32, legs: [f64; 2]) -> (f64, f64) {
    let link = |l: f64| {
        // poseLegs adds 40 mm for 305. ORIGIN re-scales the entire linkage
        // and removes the radius offset before calling poseLegs.
        (if model == 305 {
            l + 0.04
        } else {
            l * 60. / 53.
        })
        .clamp(0.116, 0.35)
    };
    let gains = |l: f64, r: f64| {
        let sum = l + r;
        let sq = l * l + r * r;
        (
            30.6064 + 1234.554 * sum - 1159.0819 * sq - 1035.8392 * (l * r),
            -33.5114 + 206.8757 * sum - 143.7715 * sq - 186.9296 * (l * r),
        )
    };
    let (p, d) = gains(link(legs[1]), link(legs[0]));
    let (p0, d0) = gains(0.18, 0.18);
    // Preserve a damping floor at full compression.
    (p / p0, (d / d0).max(0.75))
}

// The game commands unloaded length. Subtract static sag before the
// common height loop, and remove the spring term already in both patches.
// Keep contact damping and hard stops in the tyre solver.
pub(super) fn height_trim(command: f64, lengths: [f64; 2], weight: f64, stiffness: f64) -> f64 {
    let compression = command - 0.5 * (lengths[0] + lengths[1]);
    let error = compression - 0.5 * weight / stiffness;
    let velocity = (25. * error).clamp(-2., 2.);
    0.5 * weight + 100. * velocity - stiffness * compression
}

// Transfer load between real tyre patches. A positive roll raises the
// left wheel (index 1). Neither tyre can pull on the floor.
pub(super) fn roll_transfer(roll: f64, rate: f64, track: f64, loads: [f64; 2]) -> f64 {
    let velocity = (20. * roll).clamp(-3., 3.);
    let force = 100. * velocity + 6. * rate / track;
    let limit = 25. / track;
    force.clamp(-limit.min(loads[0]), limit.min(loads[1]))
}

#[cfg(test)]
mod feedback_tests {
    use super::*;
    #[test]
    fn balance_gain_schedule_and_load_limits() {
        assert!(height_trim(0.21, [0.16; 2], 200., 2000.).abs() < 1e-9);
        assert!(height_trim(0.21, [0.15; 2], 200., 2000.) > 0.);
        assert!(height_trim(0.21, [0.17; 2], 200., 2000.) < 0.);
        for model in [305, 2735] {
            let short = pitch_scale(model, [0.12; 2]);
            let long = pitch_scale(model, [0.35; 2]);
            assert!(short.0 > 0. && short.1 > 0. && long.0 > short.0 && long.1 > short.1);
            assert_eq!(
                pitch_scale(model, [0.16, 0.24]),
                pitch_scale(model, [0.24, 0.16])
            );
        }
        assert_eq!(roll_transfer(0.1, 0., 0.44, [100., 8.]), 8.);
        assert_eq!(roll_transfer(-0.1, 0., 0.44, [4., 100.]), -4.);
        assert_eq!(roll_transfer(0., 0., 0.44, [100.; 2]), 0.);
    }
}
