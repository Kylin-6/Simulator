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
