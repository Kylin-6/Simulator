//! Joint motion changes a compound shape without moving its rigid body.
//! Rapier's chassis CCD cannot see that motion. Test the links before
//! committing a servo step, using the same shapes as the rigid hull.
use super::*;
use rapier3d::parry::{query, shape::Capsule};

type Joints = [f64; 7];

#[derive(Clone, Copy, PartialEq)]
pub(super) struct ArmState {
    pub joints: Joints,
    pub tool: bool,
    pub loaded: bool,
}

impl ArmState {
    pub fn empty(joints: Joints, tool: bool) -> Self {
        Self { joints, tool, loaded: false }
    }

    pub fn from_robot(r: &Robot, hand: usize, tool: bool) -> Self {
        Self {
            joints: if hand == 0 { r.arm_joints } else { r.arm2_joints },
            tool,
            loaded: r.unit_pickup.as_ref().is_some_and(|p| p.held && p.arm as usize == hand)
                || r.dual_cargo.as_ref().is_some_and(|c| c.hands[hand].is_some()),
        }
    }

    fn links(&self, arm: &Value) -> ([Capsule; 5], usize) {
        let q = &self.joints;
        let [tail, shoulder, wrist, tip] = arm_points(arm, q);
        let foot = Point::from(p3(&arm["base_m"]));
        let orientation = UnitQuaternion::from_euler_angles(q[5], q[4], q[0] + q[3]);
        let across = orientation * Vector::y();
        let jaws = orientation * Vector::z() * (0.018 + q[6] * n(arm, "jaw_travel_m"));
        // grip_roll puts the unit's longitudinal axis on tool -Y.
        // The STEP part is 150 mm long with Ø80 and Ø95 end caps.
        let links = [
            Capsule::new(foot, shoulder, 0.022),
            Capsule::new(tail, wrist, 0.022),
            Capsule::new(wrist, tip, 0.018),
            Capsule::new(tip - jaws, tip + jaws, 0.014),
            Capsule::new(tip - across * 0.0275, tip + across * 0.0275, 0.0475),
        ];
        (links, if !self.tool { 2 } else if self.loaded { 5 } else { 4 })
    }

    pub fn append_to(&self, arm: &Value, shapes: &mut Vec<(Isometry<Real>, SharedShape)>) {
        let (links, count) = self.links(arm);
        for link in &links[..count] {
            shapes.push((Isometry::identity(), SharedShape::new(*link)));
        }
    }
}

// Park the idle tool behind its mast while the opposite hand crosses
// the storage bay. A loaded hand must retain its commanded pose.
pub(super) fn park(arm:&Value,from:ArmState,target:&mut Joints,r:&Robot,hand:u32){
    if !from.loaded && r.unit_pickup.as_ref().is_some_and(|s|s.arm!=hand) && *target==arm_stowed(arm){
        let (lo,hi)=arm_limit(arm,0);
        target[0]=if hand==0 {hi}else{lo};
    }
}
impl PhysicsWorld {
    /// Resolve the first blocked fraction. A chassis can already be pressed
    /// against a neighbour. Allow a link to slide out of that contact, but
    /// never trade deeper penetration on one link for relief on another.
    pub(super) fn arm_motion(
        &self, i: usize, arm: &Value, from: ArmState, to: Joints,
    ) -> Joints {
        if from.joints == to { return to; }
        let body = self.handles[i];
        let pose = self.bodies[body].position();
        let (initial, count) = from.links(arm);
        let sample = |t: f64| ArmState {
            joints: std::array::from_fn(|k| from.joints[k] + t * (to[k] - from.joints[k])),
            ..from
        };
        let end = ArmState { joints: to, ..from }.links(arm).0;
        // Subdivide even if both endpoints are clear. Joint rates cap the
        // angular increments at 120 Hz. Keep each displacement below half
        // the link radius, including the outer tips of the open fingers.
        let steps = (0..count).map(|k| {
            let (a, b) = (initial[k].segment, end[k].segment);
            let travel = (a.a - b.a).norm().max((a.b - b.b).norm());
            (2. * travel / initial[k].radius).ceil() as usize
        }).max().unwrap_or(1).max(1);
        let blocked = |state: ArmState| {
            let (links, _) = state.links(arm);
            for (k, link) in links[..count].iter().enumerate() {
                let mut hit = false;
                let bounds = link.compute_aabb(pose);
                self.queries.colliders_with_aabb_intersecting_aabb(&bounds, |handle| {
                    let other = &self.colliders[*handle];
                    if other.parent() == Some(body) || other.is_sensor() || !other.is_enabled()
                        || !other.collision_groups().test(InteractionGroups::default()) {
                        return true;
                    }
                    let depth = |shape: &Capsule| {
                        query::contact(pose, shape, other.position(), other.shape(), 0.)
                            .ok().flatten().map_or(0., |c| (-c.dist).max(0.))
                    };
                    let next = depth(link);
                    hit = next > 0. && next > depth(&initial[k]) + 1e-8;
                    !hit
                });
                if hit { return true; }
            }
            false
        };
        for step in 1..=steps {
            let mut high = step as f64 / steps as f64;
            if !blocked(sample(high)) { continue; }
            let mut low = (step - 1) as f64 / steps as f64;
            for _ in 0..7 {
                let mid = (low + high) * 0.5;
                if blocked(sample(mid)) { high = mid; } else { low = mid; }
            }
            let mut safe=sample(low);
            // A blocked sweep must still allow the lift or reach to clear
            // the wall. Check each remaining joint against the same links.
            if steps==1 && (self.designs[i]["arm2"].is_object() || self.designs[i]["slot"] == 2711) {
                for k in [0,2,1,3,4,5,6]{
                    let mut slide=safe;
                    slide.joints[k]=to[k];
                    if !blocked(slide){safe=slide;}
                }
            }
            return safe.joints;
        }
        to
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pad(opposed: bool) -> PhysicsWorld {
        let lineup = vec![Deployment { slot: 1, model: 2711 }];
        let teams = [("red".into(), lineup.clone()), ("blue".into(), lineup)].into();
        let mut m = Engine::new_with_terrain(42, 30., "rmuc2027", Some(teams), None, true).unwrap();
        m.court.terrain.clear();
        m.court.obstacles.clear();
        m.court.floor_slope_deg = 0.;
        for (r, x) in m.robots.iter_mut().zip([6., 9.]) {
            (r.x, r.y, r.z, r.heading) = (x, 6., 0., 0.);
        }
        if opposed {
            let r = &mut m.robots[1];
            (r.x, r.y, r.heading) = (6.90, 5.58, std::f64::consts::PI);
        }
        PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs)
    }

    #[test]
    fn rotating_boom_stops_between_two_clear_endpoints() {
        let mut world = pad(false);
        let arm = &world.designs[0]["arm"];
        world.colliders.insert(ColliderBuilder::cuboid(0.001, 0.001, 0.04)
            .translation(vector![6.43, 5.79, 0.7]).build());
        world.queries.update(&world.colliders);
        let from = ArmState::empty([-0.25, 0.4, 0.4, 0., 0., 0., 0.], true);
        let mut to = from.joints;
        to[0] = 0.25;
        let stopped = world.arm_motion(0, arm, from, to);
        assert!((-0.10..-0.09).contains(&stopped[0]), "{stopped:?}");
        assert_eq!(world.arm_motion(0,arm,ArmState::empty(stopped,true),from.joints),from.joints);
    }

    #[test]
    fn open_fingers_and_carried_unit_stop_before_the_wrist() {
        let mut world = pad(false);
        let arm = &world.designs[0]["arm"];
        let from = ArmState::empty([0., 0.38, 0.22, 0., 0., 0., 0.], true);
        let mut to = from.joints;
        to[2] = 0.44;
        // An offset rail catches the cap of the held unit only.
        world.colliders.insert(ColliderBuilder::cuboid(0.002,0.005,0.005)
            .translation(vector![6.65,5.85,0.68]).build());
        world.queries.update(&world.colliders);
        assert_eq!(world.arm_motion(0,arm,from,to),to);
        let loaded = ArmState {loaded:true,..from};
        assert!(world.arm_motion(0,arm,loaded,to)[2]<0.32);
        // An overhang passes the closed fingers but catches an open finger.
        world.colliders.insert(ColliderBuilder::cuboid(0.002,0.005,0.005)
            .translation(vector![6.65,5.79,0.73]).build());
        world.queries.update(&world.colliders);
        assert_eq!(world.arm_motion(0,arm,from,to),to);
        let mut open = from;
        open.joints[6] = 1.;
        to[6] = 1.;
        assert!(world.arm_motion(0,arm,open,to)[2]<0.32);
    }

    #[test]
    fn arm_meets_the_other_robot_and_can_escape_initial_overlap() {
        let world = pad(true);
        let arm = &world.designs[0]["arm"];
        let from = ArmState::empty([0., 0.09, 0.22, 0., 0., 0., 0.], true);
        // The other heavy's mast faces this arm on its line of travel.
        let mut to = from.joints;
        to[2] = 0.45;
        let stop = world.arm_motion(0,arm,from,to);
        assert!(stop[2] < to[2] && stop[2] > from.joints[2], "{stop:?}");
        let mut touching = ArmState::empty(stop,true);
        touching.joints[2] += 0.002;
        assert_eq!(world.arm_motion(0,arm,touching,from.joints),from.joints);
        assert_eq!(world.arm_motion(0,arm,touching,to),touching.joints);
    }
}
