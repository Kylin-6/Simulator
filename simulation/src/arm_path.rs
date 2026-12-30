use super::{approach, PHYSICS_DT};

type Joints = [f64; 7];

#[derive(Clone, Default)]
pub(super) struct Path {
    active: bool,
    release: Option<(Joints, f64)>,
    // Actual displacement per physics tick, after collision resolution.
    delta: Joints,
}

// Full speed ramp in 0.1 s. Express distances in ticks at rated speed.
const RAMP: f64 = PHYSICS_DT / 0.1;

impl Path {
    // Freeze the final grip in chassis coordinates. Open first, then
    // withdraw along the tool axis before allowing the mast to park.
    pub fn waypoint(
        &mut self,
        arm: &super::Value,
        from: super::ArmState,
        previous: &str,
        mode: &str,
        target: Joints,
    ) -> Joints {
        if mode != "stow" || from.loaded {
            self.release = None;
            return target;
        }
        if previous == "assembly" {
            self.release = Some((from.joints, 0.));
        }
        let Some((mut q, elapsed)) = self.release else {
            return target;
        };
        if elapsed >= 0.8 {
            self.release = None;
            return target;
        }
        self.release = Some((q, elapsed + PHYSICS_DT));
        q[6] = 1.;
        if from.joints[6] < 1. - 1e-6 {
            return q;
        }
        let [_, _, wrist, tip] = super::arm_points(arm, &q);
        let Some(axis) = (tip - wrist).try_normalize(1e-9) else {
            return target;
        };
        let mut clear = super::arm_ik(arm, tip - axis * 0.12, axis, q[5], 1.);
        // A folded wrist can point back across the mast. Extending the
        // boom to follow that ray can hook the housing as the chassis
        // reverses. Keep the release inside the final grip radius.
        clear[2] = clear[2].min(q[2]);
        if clear
            .iter()
            .zip(from.joints)
            .all(|(x, y)| (x - y).abs() < 1e-6)
        {
            self.release = None;
            return target;
        }
        clear
    }

    pub fn bounded(&self, arm: &super::Value, q: Joints) -> Joints {
        if !self.active {
            return q;
        }
        super::limit_arm_workspace(
            arm,
            std::array::from_fn(|k| {
                let (lo, hi) = super::arm_limit(arm, k);
                q[k].clamp(lo, hi)
            }),
        )
    }

    pub fn step(
        &mut self,
        from: Joints,
        target: Joints,
        rates: &[f64],
        scale: f64,
        mode: &str,
    ) -> Joints {
        self.active = mode == "assembly"
            || (self.active
                && mode == "stow"
                && (from != target || self.delta.iter().any(|x| x.abs() > 1e-12)));
        let cap = |k: usize| rates[k] * scale * PHYSICS_DT;
        if !self.active {
            return std::array::from_fn(|k| approach(from[k], target[k], cap(k)));
        }
        // Replan the remaining segment on every moving-pin sample. The
        // longest axis sets a common arrival time for the other six.
        let span = (0..7)
            .filter(|&k| cap(k) > 0.)
            .map(|k| (target[k] - from[k]).abs() / cap(k))
            .fold(0., f64::max);
        // Include the current step in the stopping distance v^2/2a + v/2.
        let speed = ((2. * RAMP * span + RAMP * RAMP / 4.).sqrt() - RAMP / 2.).min(1.);
        let mut fraction = if span <= RAMP { 1. } else { speed / span };
        for k in 0..7 {
            let error = target[k] - from[k];
            if error.abs() > 1e-12 && cap(k) > 0. {
                let available = self.delta[k] * error.signum() + cap(k) * RAMP;
                if available > 0. {
                    fraction = fraction.min(available / error.abs());
                }
            }
        }
        std::array::from_fn(|k| {
            let error = target[k] - from[k];
            let wanted = error * fraction;
            let delta = approach(self.delta[k], wanted, cap(k) * RAMP);
            from[k] + delta.clamp(-cap(k), cap(k))
        })
    }

    pub fn observe(&mut self, from: Joints, actual: Joints) {
        self.delta = std::array::from_fn(|k| actual[k] - from[k]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_opens_before_axial_retreat_and_never_unloads_a_held_unit() {
        let arm = &crate::config().robot_designs["2711"]["arm"];
        let mut path = Path::default();
        let q = [0., 0.3, 0.45, 0., 0., 0., 0.];
        let mut from = super::super::ArmState::empty(q, true);
        let park = super::super::arm_stowed(arm);
        let open = path.waypoint(arm, from, "assembly", "stow", park);
        assert_eq!(&open[..6], &q[..6]);
        assert_eq!(open[6], 1.);
        from.joints = open;
        let clear = path.waypoint(arm, from, "stow", "stow", park);
        assert!((clear[2] - 0.33).abs() < 1e-9);
        assert_eq!(clear[6], 1.);
        from.loaded = true;
        assert_eq!(path.waypoint(arm, from, "assembly", "stow", park), park);
    }

    #[test]
    fn synchronized_reach_reversal_contact_and_return() {
        let mut path = Path::default();
        let rates = [1., 2., 3., 4., 5., 6., 7.];
        let mut q = [0.; 7];
        for tick in 0..360 {
            let mode = if tick < 180 { "assembly" } else { "stow" };
            let target = if tick < 32 {
                [1.; 7]
            } else if tick < 180 {
                [-0.4; 7]
            } else {
                [0.; 7]
            };
            let next = path.step(q, target, &rates, 1., mode);
            for k in 0..7 {
                let d = next[k] - q[k];
                assert!(d.abs() <= rates[k] * PHYSICS_DT + 1e-12);
                assert!((d - path.delta[k]).abs() <= rates[k] * PHYSICS_DT * RAMP + 1e-12);
                if tick < 32 {
                    assert!((next[k] - next[0]).abs() < 1e-10);
                }
            }
            let actual = if tick == 65 { q } else { next };
            path.observe(q, actual);
            q = actual;
            if tick == 179 {
                assert_eq!(q, target);
            }
        }
        assert_eq!(q, [0.; 7]);
        assert!(!path.active);
    }
}
