//! 2712 chest mount. The camera is free to look around while the waist is parked.
use super::*;
use rapier3d::na::Vector3;
use std::f64::consts::{PI, TAU};

// SpinePitch travels from 0.66 to 1.96 in the video-fitted deploy clip.
// Geometry in dualKinematics.ts and the exit lip in scripts/heavy_body.mjs.
pub(super) const DEPLOY_SECONDS: f64 = 1.96 - 0.66;
const PIVOT: [f64; 3] = [0.117, 0.0, 0.373];
pub(super) const SPINE: f64 = 0.250;
const DOCK: f64 = 0.087;
const EXIT: f64 = 0.304;
// Use the heavy controller's existing acquisition window for fine yaw.
// The swerve chassis handles changes of bearing outside this window.
pub(super) const YAW_TRIM: f64 = 0.08;

#[derive(Default, Clone, Copy, Serialize, Deserialize)]
pub struct DualLauncher {
    pub rise: f64,
    pub yaw: f64,
    pub pitch: f64,
    pub trigger: bool,
    pub ready: bool,
}

fn signed(a: f64) -> f64 {
    (a + PI).rem_euclid(TAU) - PI
}

impl DualLauncher {
    pub(super) fn available(r: &Robot, a: &Action) -> bool {
        r.powered && !r.launcher_fault
            && a.rpc["pick_unit"] != true
            && !a.rpc["assembly"].is_number()
            && r.unit_pickup.is_none()
            && r.arm_mode == "stow" && r.arm2_mode == "stow"
            && !r.dual_cargo.as_ref().is_some_and(|c| c.extension > 0.)
    }

    pub(super) fn launcher_pose(&self, r: &Robot) -> (Vector3<f64>, rapier3d::na::UnitQuaternion<f64>) {
        use rapier3d::na::UnitQuaternion;
        let (sy, cy) = self.yaw.sin_cos();
        let u = self.rise;
        let fold = 80_f64.to_radians() * (1.0 - u * u * (3.0 - 2.0 * u));
        let (sf, cf) = fold.sin_cos();
        // The sliding pitch carriage counter-rotates 90 degrees over the
        // 80-degree fold. Only the upright mount accepts firing commands.
        let pitch = self.pitch - fold * 9. / 8.;
        let dock = DOCK + 0.090 * (-pitch.sin()).max(0.);

        let forward = Vector3::new(cy, sy, 0.);
        let up = Vector3::z();
        let body = Engine::camera_rotation(r);
        let seat = Vector3::from(PIVOT)
            + forward * (dock * cf - SPINE * sf)
            + up * (SPINE * cf + dock * sf);
        let rotation = body * UnitQuaternion::from_axis_angle(&Vector3::z_axis(), self.yaw)
            * UnitQuaternion::from_axis_angle(&Vector3::y_axis(), -(fold + pitch));
        (Vector3::new(r.x, r.y, r.z) + body * seat, rotation)
    }

    pub(super) fn muzzle(&self, r: &Robot) -> ([f64; 3], [f64; 3]) {
        let (seat, rotation) = self.launcher_pose(r);
        let axis = rotation * Vector3::x();
        let exit = seat + axis * EXIT;
        (exit.into(), axis.into())
    }

    // Called once per physics substep, including release, empty and locked ticks.
    // No delayed shot is stored. A release always cancels before ammo or heat accounting.
    pub(super) fn step(&mut self, r: &Robot, a: &Action, design: &Value, enabled: bool) {
        let dt = physics::PHYSICS_DT;
        let step = dt / DEPLOY_SECONDS;
        let yaw_step = design["turret_yaw_rate_rad_s"].as_f64().unwrap() * dt;
        let pitch_step = design["turret_pitch_rate_rad_s"].as_f64().unwrap() * dt;
        self.trigger = enabled && Self::available(r, a);
        self.ready = false;
        if !self.trigger {
            // Re-centre independently of the live sight. Fold only after the
            // yaw bearing and barrel are home, then hold zero exactly.
            self.yaw = approach(self.yaw, 0., yaw_step);
            self.pitch = approach(self.pitch, 0., pitch_step);
            if self.yaw == 0. && self.pitch == 0. {
                self.rise = (self.rise - step).max(0.);
                if self.rise < 1e-9 {
                    self.rise = 0.;
                }
            }
            return;
        }
        self.rise = (self.rise + step).min(1.);
        if self.rise < 1. - 1e-9 {
            return;
        }
        self.rise = 1.;
        let target = a.aim.unwrap_or(r.aim);
        let error = signed(target - r.heading);
        // Limit the horizontal correction before converting to body space so
        // a banked chassis can still compensate for the slope.
        let (sy, cy) = (r.heading + error.clamp(-YAW_TRIM, YAW_TRIM)).sin_cos();
        let (sp, cp) = a.pitch.sin_cos();
        let desired = Vector3::new(cy * cp, sy * cp, sp);
        let local = Engine::camera_rotation(r).inverse() * desired;
        let pitch = local.z.atan2(local.x.hypot(local.y));
        let stops = &design["pitch_limits_rad"];
        self.yaw = signed(turn(self.yaw, local.y.atan2(local.x), yaw_step));
        self.pitch = approach(
            self.pitch,
            pitch.clamp(stops[0].as_f64().unwrap(), stops[1].as_f64().unwrap()),
            pitch_step,
        );
        // Same muzzle-axis error as the existing 2027 physical slew check.
        let actual = Vector3::from(self.muzzle(r).1);
        self.ready = error.abs() <= YAW_TRIM
            && (actual - desired).norm_squared() <= 0.002_f64.powi(2);
    }
}
