//! Joint dynamics in the chassis frame. Only the carrier's world-space
//! colliders participate in contacts. Links have inertia, not colliders.
use super::*;
type Iso = Isometry<f64>;
type Vec3 = Vector<f64>;
#[derive(serde::Deserialize, Clone, Copy, PartialEq, Debug)]
enum Input {
    Fold,
    Yaw,
    Pitch,
    Trim,
    Spine,
    Rear,
    Arm,
    Install,
    Spin,
    Feed,
    Hip,
    Wheel,
    Steer,
    Leg,
    Travel,
    Guide,
    Lift,
    Grip,
    Mast,
    Prop,
}
#[derive(serde::Deserialize)]
struct Clip {
    key: Input,
    index: usize,
    samples: Vec<f64>,
    values: Vec<f64>,
}
#[derive(serde::Deserialize)]
struct Closure {
    other: usize,
    linear: bool,
    a: [f64; 7],
    b: [f64; 7],
}
#[derive(serde::Deserialize)]
pub(super) struct Segment {
    label: String,
    parent: i32,
    rest: [f64; 7],
    drives: Vec<Clip>,
    area: f64,
    weight: f64,
    basis: [f64; 7],
    linear: bool,
    loops: Vec<Closure>,
    upper: bool,
    #[serde(rename = "box")]
    bounds: Vec<f64>,
    cells: Vec<[f64; 6]>,
}
fn angle(a: f64) -> f64 {
    a.sin().atan2(a.cos())
}
struct Command<'a> {
    r: &'a Robot,
    rest: f64,
    hip: f64,
    arm: [f64; 16],
    age: f64,
    ammo: f64,
    drone: usize,
    now: f64,
}
impl Clip {
    fn value(&self, c: &Command) -> f64 {
        use Input::*;
        let k = self.index;
        let r = c.r;
        match self.key {
            Fold => r.transform_progress,
            Yaw if !r.drones.is_empty() => {
                if k == 1 || r.design_slot() == 2764 {
                    0.
                } else {
                    -0.55
                }
            }
            Pitch if !r.drones.is_empty() => -0.17,
            Yaw => r
                .dual_launcher
                .map_or_else(|| angle(r.aim - r.heading), |m| m.yaw),
            Pitch => r.dual_launcher.map_or(r.pitch, |m| m.pitch),
            Trim => r
                .tdt_major_yaw
                .map(|a| angle(r.aim - a))
                .or(r.a234_trim_yaw)
                .or(r.taurus_trim_yaw)
                .unwrap_or(0.),
            Spine => r
                .dual_launcher
                .map_or(0., |m| 1. - m.rise * m.rise * (3. - 2. * m.rise)),
            Rear => r.rear_slide_m.unwrap_or(0.),
            Arm => c.arm[k],
            Install => {
                if installed(r) {
                    1.
                } else {
                    r.launcher_progress
                }
            }
            Spin => {
                if r.alive && c.age >= 0. && c.age < 0.5 {
                    std::f64::consts::TAU * 8.
                } else {
                    0.
                }
            }
            Feed => c.ammo * std::f64::consts::PI / 3.,
            Hip => c.hip,
            Wheel => r.wheel_angular_velocity[k],
            Steer => r.steering_angles[k],
            Leg => r.legs[k],
            Travel => c.rest - r.suspension[k],
            Guide => {
                let a = &r.drones[k];
                if a.flight_phase == "descend" {
                    let x = ((6. - (a.phase_until - c.now)) / 0.6).clamp(0., 1.);
                    x * x * (3. - 2. * x)
                } else if a.state == "docked" && a.grip >= 0.5 && a.lift_drop_m < 0.0001 {
                    2. * (1. - a.grip)
                } else {
                    0.
                }
            }
            Lift => r.drones[k].lift_drop_m,
            Grip => r.drones[k].grip,
            Mast => r.drones[0].deck_time,
            Prop => r.drones[c.drone].shaft_rad_s[k % 4],
        }
    }
    fn sample(&self, x: f64) -> f64 {
        let end = self.samples.len() - 1;
        let t = (x - self.samples[0]) * end as f64 / (self.samples[end] - self.samples[0]);
        let j = (t as usize).min(end - 1);
        let f = if end == 1 {
            t
        } else {
            t.clamp(0., end as f64) - j as f64
        };
        self.values[j] + (self.values[j + 1] - self.values[j]) * f
    }
}
impl Segment {
    fn has(&self, k: Input) -> bool {
        self.drives.iter().any(|x| x.key == k)
    }
    fn weight(&self) -> f64 {
        self.weight
    }
    fn shape(&self) -> (SharedShape, Iso, Vec3) {
        let dims = |b: &[f64]| {
            let lo = vector![b[0], b[1], b[2]];
            let hi = vector![b[3], b[4], b[5]];
            (
                Iso::from(Translation::from((lo + hi) * 0.5)),
                ((hi - lo) * 0.5).map(|v| v.max(0.001)),
            )
        };
        if self.bounds.is_empty() {
            return (
                SharedShape::ball(0.003),
                Iso::identity(),
                Vec3::repeat(0.003),
            );
        }
        let (pose, e) = dims(&self.bounds);
        if self.has(Input::Prop) {
            return (
                SharedShape::cylinder(e.z, e.x),
                Iso::rotation(Vec3::x() * std::f64::consts::FRAC_PI_2),
                e,
            );
        }
        if self.cells.is_empty() {
            return (SharedShape::cuboid(e.x, e.y, e.z), pose, e);
        }
        let shapes = self
            .cells
            .iter()
            .map(|b| {
                let (p, e) = dims(b);
                (p, SharedShape::cuboid(e.x, e.y, e.z))
            })
            .collect();
        (SharedShape::compound(shapes), Iso::identity(), e)
    }
}
fn arm_inputs(r: &Robot, d: &Value) -> [f64; 16] {
    let mut out = [0.; 16];
    for hand in 0..r.arm_count as usize {
        let (a, j) = if hand == 0 {
            (&d["arm"], r.arm_joints)
        } else {
            (&d["arm2"], r.arm2_joints)
        };
        let tip = arm_points(a, &j)[3].coords;
        let tool = UnitQuaternion::from_euler_angles(j[5], j[4], j[0] + j[3]);
        let single = r.design_slot() == 2711;
        let wrist = tip - tool * Vec3::x() * if single { 0.135 } else { 0.121 };
        let base = if single {
            Vec3::from(H01_PIVOT)
        } else {
            let f = r.dual_launcher.map_or(0., |m| {
                80_f64.to_radians() * (1. - m.rise * m.rise * (3. - 2. * m.rise))
            });
            vector![
                0.117 - 0.25 * f.sin() + 0.018,
                if hand == 0 { -0.128 } else { 0.128 },
                0.373 + 0.25 * f.cos() + 0.036
            ]
        };
        let delta = wrist - base;
        let (a, b) = if single {
            (0.300, 0.468)
        } else {
            (0.212, 0.201)
        };
        let yaw = delta.y.atan2(delta.x);
        let bend = ((delta.norm_squared() - a * a - b * b) / (2. * a * b))
            .clamp(-1., 1.)
            .acos()
            .min(150_f64.to_radians());
        let shoulder =
            delta.z.atan2(delta.xy().norm()) + (b * bend.sin()).atan2(a + b * bend.cos());
        let local = UnitQuaternion::from_euler_angles(0., bend - shoulder, yaw).inverse() * tool;
        let dir = local * Vec3::x();
        let roll = dir.y.atan2(-dir.z);
        let pitch = dir.y.hypot(dir.z).atan2(dir.x);
        let end = UnitQuaternion::from_axis_angle(&Vec3::y_axis(), pitch).inverse()
            * UnitQuaternion::from_axis_angle(&Vec3::x_axis(), -roll)
            * local;
        let twist = angle(2. * end.i.atan2(end.w));
        let q = if single && installed(r) {
            let root = (120_f64.to_radians() + r.pitch).min(155_f64.to_radians());
            [
                -angle(r.aim - r.heading),
                root,
                r.pitch - root,
                0.,
                0.,
                0.,
                0.,
                0.,
            ]
        } else if single {
            [-yaw, shoulder, -bend, -roll, -pitch, -twist, j[6], 0.]
        } else {
            [-yaw, shoulder, 0., -bend, -roll, -pitch, -twist, j[6]]
        };
        out[hand * 8..hand * 8 + 8].copy_from_slice(&q);
    }
    out
}

// Gear flank clearance measured along the pitch circle, equivalent hollow
// aluminium section for each moving span. SI units. Replace with bench data.
const CLEARANCE: f64 = 0.00008;
const E: f64 = 69e9;
#[derive(Default)]
struct Play {
    last: f64,
    output: f64,
    ready: bool,
}
impl Play {
    fn advance(&mut self, input: f64, half: f64, linear: bool) -> f64 {
        if !self.ready {
            self.ready = true;
            self.output = input;
        }
        let x = if linear {
            input
        } else {
            self.last + angle(input - self.last)
        };
        self.last = x;
        self.output = self.output.clamp(x - half, x + half);
        self.output
    }
}
struct Link {
    body: RigidBodyHandle,
    joint: Option<ImpulseJointHandle>,
    shape: SharedShape,
    offset: Iso,
    mount: Iso,
    pivot: Vec3,
    axis: Vec3,
    jacobian: Vec3,
    driven: bool,
    circuit: bool,
    previous: f64,
    coordinate: f64,
    rate: f64,
    anchor: Iso,
    inverse_basis: Iso,
    linear: bool,
    free: bool,
    play: Play,
    radius: f64,
    length: f64,
    span: Vec3,
    impact: Vec3,
    compliance: f64,
    flex: Vec3,
    nominal: Iso,
    mass: f64,
}
// Two paths from the lowest common ancestor, in forward kinematic order.
struct Circuit {
    paths: [Vec<usize>; 2],
    ends: [Iso; 2],
    slide: bool,
}
impl Link {
    fn displacement(&self) -> Iso {
        if self.linear {
            Iso::translation(self.coordinate, 0., 0.)
        } else {
            Iso::rotation(Vec3::x() * self.coordinate)
        }
    }
}
impl Circuit {
    // Damped least squares in joint coordinates. The two ends of a pin
    // coincide. A telescoping pair instead keeps transverse displacement
    // and relative rotation zero while remaining free to extend.
    fn close(&self, links: &mut [Link]) -> bool {
        let mut ends = self.ends;
        for (k, branch) in self.paths.iter().enumerate() {
            let mut pose = Iso::identity();
            for &i in branch {
                let l = &mut links[i];
                pose *= l.mount;
                l.pivot = pose.translation.vector;
                l.axis = pose.rotation * Vec3::x();
                pose = pose * l.displacement() * l.inverse_basis;
            }
            ends[k] = pose * ends[k];
        }
        let [a, b] = ends;
        let gap = b.translation.vector - a.translation.vector;
        let normal = a.rotation * Vec3::x();
        let transverse = |v: Vec3| v - normal * normal.dot(&v);
        let mut error = gap;
        let mut plane = Vec3::zeros();
        const SCALE: f64 = 0.04;
        if self.slide {
            // Coplanar struts. Use the free (axial) row for angular alignment.
            plane = self
                .paths
                .iter()
                .flatten()
                .map(|&i| &links[i])
                .find(|l| !l.linear)
                .map_or(Vec3::zeros(), |l| l.axis);
            error = transverse(gap)
                + normal * (SCALE * plane.dot(&(b.rotation * a.rotation.inverse()).scaled_axis()));
        }
        if error.norm_squared() < 1e-10 {
            return false;
        }
        let mut normal_matrix = nalgebra::Matrix3::identity() * 1e-7;
        for (k, branch) in self.paths.iter().enumerate() {
            let point = if self.slide {
                b.translation.vector
            } else {
                ends[k].translation.vector
            };
            for &i in branch {
                let l = &mut links[i];
                if !l.driven {
                    continue;
                }
                let mut col = if l.linear {
                    l.axis
                } else {
                    l.axis.cross(&(point - l.pivot))
                };
                if self.slide {
                    col = transverse(col);
                    if !l.linear {
                        col += normal * (SCALE * plane.dot(&l.axis));
                    }
                }
                l.jacobian = if k == 0 { -col } else { col };
                let weight = if l.linear { SCALE * SCALE } else { 1. };
                normal_matrix += col * col.transpose() * weight;
            }
        }
        if let Some(chol) = normal_matrix.cholesky() {
            let step = chol.solve(&error);
            for &i in self.paths.iter().flatten() {
                let l = &mut links[i];
                if !l.driven {
                    continue;
                }
                let dx = l.jacobian.dot(&step);
                l.coordinate -= if l.linear {
                    (dx * SCALE * SCALE).clamp(-0.003, 0.003)
                } else {
                    dx.clamp(-0.08, 0.08)
                };
            }
        }
        true
    }
}

pub(super) struct Assembly {
    circuits: Vec<Circuit>,
    pub(super) tree: &'static [Segment],
    links: Vec<Link>,
    joints: ImpulseJointSet,
    bodies: RigidBodySet,
    colliders: ColliderSet,
    pipeline: PhysicsPipeline,
    islands: IslandManager,
    broad: BroadPhaseMultiSap,
    narrow: NarrowPhase,
    ccd: CCDSolver,
    multi: MultibodyJointSet,
    ammo: u32,
    index: f64,
    last_velocity: Vec3,
    channels: Vec<&'static Clip>,
    readings: Vec<f64>,
    addresses: Vec<usize>,
    slots: [Option<usize>; 11],
    state: Vec<f64>,
    reference_gravity: Vec3,
    idle: usize,
    first: bool,
    pub(super) deflection: f64,
}
impl Assembly {
    pub(super) fn new(tree: &'static [Segment], d: &Value, r: &Robot) -> Self {
        let mut s = Self {
            tree,
            links: vec![],
            circuits: vec![],
            joints: ImpulseJointSet::new(),
            bodies: RigidBodySet::new(),
            colliders: ColliderSet::new(),
            pipeline: PhysicsPipeline::new(),
            islands: IslandManager::new(),
            broad: BroadPhaseMultiSap::new(),
            narrow: NarrowPhase::new(),
            ccd: CCDSolver::new(),
            multi: MultibodyJointSet::new(),
            ammo: r.ammo,
            index: 0.,
            last_velocity: vector![r.vx, r.vy, r.vz],
            channels: vec![],
            readings: vec![],
            addresses: vec![],
            slots: [None; 11],
            state: vec![],
            reference_gravity: Vec3::zeros(),
            idle: 0,
            first: true,
            deflection: 0.,
        };
        let (bottom, top) = mass(r, d);
        let mut weights = [0.; 2];
        for part in tree {
            weights[part.upper as usize] += part.weight();
        }
        for (i, p) in tree.iter().enumerate() {
            let parent = if i > 0 {
                Some(&s.links[p.parent as usize])
            } else {
                None
            };
            let nominal = parent.map_or(Iso::identity(), |a| a.nominal) * frame(p.rest);
            let (mut shape, mut offset, e) = p.shape();
            let mass = if p.has(Input::Prop) {
                0.003
            } else if i == 0 && tree[1].has(Input::Prop) {
                n(&d["drone"], "mass_kg") - 0.012
            } else {
                p.weight() / weights[p.upper as usize]
                    * if p.upper {
                        top.max(n(d, "launcher_module_kg"))
                    } else {
                        bottom
                    }
            };
            let body = s.bodies.insert(
                if i == 0 {
                    RigidBodyBuilder::fixed()
                } else {
                    RigidBodyBuilder::dynamic()
                }
                .position(nominal)
                .linear_damping(2.)
                .angular_damping(2.)
                .can_sleep(false)
                .build(),
            );
            let free = p.has(Input::Wheel) || p.has(Input::Spin) || p.has(Input::Prop);
            let linear = p.linear;
            let basis = frame(p.basis);
            let anchor = frame(p.rest) * basis;
            let align = basis.rotation;
            let axis = align * Vec3::x();
            if free && !p.bounds.is_empty() {
                // Circular swept envelope. A rotating box would inject corner impacts on every revolution.
                offset = Iso::from_parts(
                    vector![
                        (p.bounds[0] + p.bounds[3]) * 0.5,
                        (p.bounds[1] + p.bounds[4]) * 0.5,
                        (p.bounds[2] + p.bounds[5]) * 0.5
                    ]
                    .into(),
                    align
                        * UnitQuaternion::from_axis_angle(
                            &Vec3::z_axis(),
                            -std::f64::consts::FRAC_PI_2,
                        ),
                );
                let width = e.dot(&axis.abs());
                shape = SharedShape::cylinder(
                    width,
                    (e.norm_squared() - width.powi(2)).max(0.000002).sqrt() / 2f64.sqrt(),
                );
            }
            // Use the same mass distribution as a collider at this offset,
            // without inserting any link into the broad or narrow phase.
            let mut props = shape.mass_properties(1.);
            props.set_mass(mass, true);
            s.bodies[body].set_additional_mass_properties(props.transform_by(&offset), true);
            let joint = parent.map(|a| {
                let lock = if p.drives.is_empty() {
                    JointAxesMask::LOCKED_FIXED_AXES
                } else if linear {
                    JointAxesMask::LOCKED_PRISMATIC_AXES
                } else {
                    JointAxesMask::LOCKED_REVOLUTE_AXES
                };
                let mut data = GenericJoint::new(lock);
                data.set_local_frame1(anchor)
                    .set_local_frame2(basis)
                    .set_contacts_enabled(false);
                if !free && p.drives.len() == 1 {
                    let clip = &p.drives[0];
                    if matches!(
                        clip.key,
                        Input::Leg
                            | Input::Travel
                            | Input::Fold
                            | Input::Mast
                            | Input::Grip
                            | Input::Guide
                            | Input::Spine
                            | Input::Install
                    ) {
                        let mut lo = f64::INFINITY;
                        let mut hi = f64::NEG_INFINITY;
                        for &x in &clip.values {
                            lo = lo.min(x);
                            hi = hi.max(x);
                        }
                        if hi - lo > 1e-6 && hi - lo < std::f64::consts::PI {
                            data.set_limits(
                                if linear {
                                    JointAxis::LinX
                                } else {
                                    JointAxis::AngX
                                },
                                [lo, hi],
                            );
                        }
                    }
                }
                s.joints.insert(a.body, body, data, true)
            });
            let length = (2. * e.max()).max(0.01);
            let radius = (e.norm().powi(2) - e.max().powi(2))
                .max(0.)
                .sqrt()
                .clamp(0.004, 0.04);
            let inner = (radius - 0.0015).max(0.);
            let second = std::f64::consts::PI * (radius.powi(4) - inner.powi(4)) / 4.;
            s.links.push(Link {
                mount: anchor,
                pivot: Vec3::zeros(),
                axis,
                jacobian: Vec3::zeros(),
                previous: 0.,
                driven: !p.drives.is_empty(),
                circuit: false,
                coordinate: 0.,
                rate: 0.,
                body,
                joint,
                shape,
                offset,
                anchor,
                inverse_basis: basis.inverse(),
                linear,
                free,
                play: Play::default(),
                radius,
                length,
                span: if e.x == e.max() {
                    Vec3::x()
                } else if e.y == e.max() {
                    Vec3::y()
                } else {
                    Vec3::z()
                },
                impact: Vec3::zeros(),
                compliance: length.powi(3) / (3. * E * second),
                flex: Vec3::zeros(),
                nominal,
                mass,
            });
        }
        for (i, p) in tree.iter().enumerate() {
            for c in &p.loops {
                let path = |mut j: usize| {
                    let mut v = Vec::new();
                    while j > 0 {
                        v.push(j);
                        j = tree[j].parent as usize;
                    }
                    v.reverse();
                    v
                };
                let mut paths = [path(c.other), path(i)];
                let common = paths[0]
                    .iter()
                    .zip(&paths[1])
                    .take_while(|(a, b)| a == b)
                    .count();
                for branch in &mut paths {
                    branch.drain(..common);
                    for &j in branch.iter() {
                        s.links[j].circuit = true;
                    }
                }
                s.circuits.push(Circuit {
                    paths,
                    ends: [frame(c.a), frame(c.b)],
                    slide: c.linear,
                });
                let mut data = GenericJoint::new(if c.linear {
                    JointAxesMask::LOCKED_PRISMATIC_AXES
                } else {
                    JointAxesMask::LOCKED_REVOLUTE_AXES
                });
                data.set_local_frame1(frame(c.a))
                    .set_local_frame2(frame(c.b))
                    .set_contacts_enabled(false);
                s.joints
                    .insert(s.links[c.other].body, s.links[i].body, data, true);
            }
        }
        for d in tree.iter().flat_map(|p| &p.drives) {
            let k = s
                .channels
                .iter()
                .position(|x| x.key == d.key && x.index == d.index)
                .unwrap_or_else(|| {
                    s.channels.push(d);
                    s.readings.push(0.);
                    s.channels.len() - 1
                });
            s.addresses.push(k);
        }
        s.slots = std::array::from_fn(|slot| s.find_slot(slot));
        s
    }
    pub(super) fn joint_count(&self) -> usize {
        self.joints.len()
    }

    pub(super) fn advance(&mut self, r: &Robot, d: &Value, hip: f64, now: f64, drone: usize) {
        let flying = self.tree[1].has(Input::Prop);
        let v = if flying {
            let d = &r.drones[drone];
            vector![d.vx, d.vy, d.vz]
        } else {
            vector![r.vx, r.vy, r.vz]
        };
        let dt = PHYSICS_DT;
        let orientation = if flying {
            let [x, y, z, w] = r.drones[drone].quaternion;
            UnitQuaternion::new_normalize(Quaternion::new(w, x, y, z))
        } else {
            q(r)
        };
        let gravity = orientation.inverse()
            * (vector![0., 0., -9.81] - ((v - self.last_velocity) / dt).cap_magnitude(40.));
        self.last_velocity = v;
        self.index += self.ammo.saturating_sub(r.ammo) as f64;
        self.ammo = r.ammo;
        let c = Command {
            r,
            rest: n(d, "suspension_rest_m"),
            hip,
            arm: arm_inputs(r, d),
            age: now - r.last_shot_time,
            ammo: self.index,
            drone,
            now,
        };
        {
            // Sleep only at rest. Compare with the last active sample so small
            // movements accumulate and slow travel cannot be lost to rounding.
            let mut moving = (flying && r.drones[drone].state == "flying")
                || (gravity - self.reference_gravity).norm_squared() > 0.0001
                || self.links.iter().any(|l| l.impact.norm_squared() > 0.);
            if moving {
                self.reference_gravity = gravity;
            }
            for (k, clip) in self.channels.iter().enumerate() {
                let x = clip.value(&c);
                self.readings[k] = x;
                let spinning = matches!(clip.key, Input::Spin | Input::Wheel | Input::Prop);
                if spinning && x.abs() > 0.01 {
                    moving = true;
                }
                let eps = if r.drones.is_empty() {
                    if spinning {
                        0.01
                    } else {
                        1e-6
                    }
                } else {
                    0.
                };
                if k == self.state.len() {
                    self.state.push(x);
                    moving = true;
                } else if (x - self.state[k]).abs() > eps {
                    self.state[k] = x;
                    moving = true;
                }
            }
            if moving {
                self.idle = 0;
            } else {
                self.idle += 1;
            }
            if self.idle > 30 {
                return;
            }
        }
        let mut addresses = self.addresses.iter();
        self.deflection = 0.;
        for (i, p) in self.tree.iter().enumerate().skip(1) {
            let parent = self.links[p.parent as usize].nominal;
            let l = &mut self.links[i];
            let mounted = !p.upper || installed(r);
            let reconnect = self.bodies[l.body].is_enabled() != mounted;
            if reconnect {
                self.bodies[l.body].set_enabled(mounted);
                self.joints
                    .get_mut(l.joint.unwrap(), true)
                    .unwrap()
                    .data
                    .set_enabled(mounted);
                l.play = Play::default();
            }
            if !mounted {
                for _ in &p.drives {
                    addresses.next();
                }
                continue;
            }
            let (mut x, mut speed) = (0., 0.);
            for clip in &p.drives {
                let input = self.readings[*addresses.next().unwrap()];
                if matches!(clip.key, Input::Wheel | Input::Spin | Input::Prop) {
                    speed = input;
                } else {
                    x += clip.sample(input);
                }
            }
            let target = if l.linear {
                Iso::translation(x, 0., 0.)
            } else {
                Iso::rotation(Vec3::x() * x)
            };
            l.nominal = parent * l.anchor * target * l.inverse_basis;
            if self.first || reconnect {
                self.bodies[l.body].set_position(l.nominal, true);
            }
            if self.first || reconnect {
                l.coordinate = x;
            }
            l.rate = if p.has(Input::Prop) {
                speed.abs().max(100.)
            } else if p.has(Input::Wheel) {
                speed.abs().max(100.)
            } else if l.free {
                speed.abs().max(80.)
            } else if l.linear {
                2.
            } else {
                joint_motor::rpm_rate(320.)
            };
            // Only load-induced elastic deflection can move the mounting point.
            let mut carrier = l.anchor;
            let dir = l.nominal.rotation * l.span;
            let load = gravity * l.mass + std::mem::take(&mut l.impact) / dt;
            let tip = ((load - dir * load.dot(&dir)) * l.compliance).cap_magnitude(l.length * 0.02);
            let decay = (-dt / (l.mass * l.compliance).sqrt()).exp();
            l.flex = tip + (l.flex - tip) * decay;
            self.deflection = self.deflection.max(l.flex.norm());
            carrier.translation.vector += parent.rotation.inverse() * l.flex;
            carrier.rotation = UnitQuaternion::from_scaled_axis(
                parent.rotation.inverse() * dir.cross(&l.flex) * (1.5 / l.length),
            ) * carrier.rotation;
            let joint = &mut self.joints.get_mut(l.joint.unwrap(), true).unwrap().data;
            l.mount = carrier;
            joint.set_local_frame1(carrier);
            if p.drives.is_empty() {
                continue;
            }
            let axis = if l.linear {
                JointAxis::LinX
            } else {
                JointAxis::AngX
            };
            let half = if l.linear {
                CLEARANCE * 0.5
            } else {
                CLEARANCE * 0.5 / l.radius
            };
            let limit = if l.linear {
                l.mass * 120. + 30.
            } else {
                (l.mass * 60. * l.length).clamp(0.2, 50.)
            };
            if l.free {
                let prev = l.play.output;
                let out = l.play.advance(l.play.last + speed * dt, half, true);
                joint.set_motor_velocity(axis, (out - prev) / dt, 160.);
            } else {
                let goal = l.play.advance(x, half, l.linear);
                joint.set_motor(
                    axis,
                    if l.linear { goal } else { angle(goal) },
                    0.,
                    22500.,
                    300.,
                );
            }
            joint.set_motor_max_force(axis, limit);
        }
        self.first = false;
        self.pipeline.step(
            &gravity,
            &IntegrationParameters {
                dt,
                ..Default::default()
            },
            &mut self.islands,
            &mut self.broad,
            &mut self.narrow,
            &mut self.bodies,
            &mut self.colliders,
            &mut self.joints,
            &mut self.multi,
            &mut self.ccd,
            None,
            &(),
            &(),
        );
        self.finish_step(r, d, v, r.drones.is_empty() || flying);
    }

    fn finish_step(&mut self, r: &Robot, d: &Value, v: Vec3, all: bool) {
        // A failed local joint solve must never move a field collider. Reset
        // just this assembly, including Rapier's cached constraint impulses.
        // Its nominal and actual frames then coincide, so this substep uses
        // the chassis' ordinary external shapes. Resume the drives next step.
        if !self.project(PHYSICS_DT, all) {
            let mut reset = Self::new(self.tree, d, r);
            reset.last_velocity = v;
            reset.ammo = self.ammo;
            reset.index = self.index;
            *self = reset;
        }
    }
    // Read every relative coordinate before moving any ancestor. Otherwise
    // projecting a parent injects its correction into the next joint.
    fn project(&mut self, dt: f64, all: bool) -> bool {
        for i in 1..self.links.len() {
            let p = &self.tree[i];
            let root = self.links[p.parent as usize].body;
            let l = &mut self.links[i];
            let b = &self.bodies[l.body];
            if !b.is_enabled() {
                continue;
            }
            // Check before extracting coordinates. A free joint ignores
            // orientation error, and the subsequent projection can otherwise
            // conceal a bad rotation while retaining NaN velocities.
            if !b.translation().norm_squared().is_finite()
                || !b.rotation().quaternion().norm_squared().is_finite()
                || !b.linvel().norm_squared().is_finite()
                || !b.angvel().norm_squared().is_finite()
            {
                return false;
            }
            if !all && !l.circuit {
                continue;
            }
            l.previous = l.coordinate;
            let data = &self.joints.get(l.joint.unwrap()).unwrap().data;
            let a = &self.bodies[root];
            let anchor = a.position() * data.local_frame1;
            let axis = anchor.rotation * Vec3::x();
            let relative = anchor.inverse() * b.position() * data.local_frame2;
            let difference = if l.linear {
                relative.translation.vector.x - l.coordinate
            } else {
                angle(2. * relative.rotation.i.atan2(relative.rotation.w) - l.coordinate)
            };
            let mut rate = if p.drives.is_empty() {
                0.
            } else {
                (difference / dt).clamp(-l.rate, l.rate)
            };
            if l.free {
                rate = axis.dot(&(b.angvel() - a.angvel())).clamp(-l.rate, l.rate);
            }
            l.coordinate = if l.linear {
                l.coordinate + rate * dt
            } else {
                angle(l.coordinate + rate * dt)
            };
        }
        for _ in 0..8 {
            let mut changed = false;
            for c in &self.circuits {
                if c.paths
                    .iter()
                    .flatten()
                    .all(|&i| self.bodies[self.links[i].body].is_enabled())
                {
                    changed |= c.close(&mut self.links);
                }
            }
            if !changed {
                break;
            }
        }
        for i in 1..self.links.len() {
            let p = &self.tree[i];
            let l = &self.links[i];
            if (!all && !l.circuit) || !self.bodies[l.body].is_enabled() {
                continue;
            }
            let a = &self.bodies[self.links[p.parent as usize].body];
            let b = &self.bodies[l.body];
            let anchor = a.position() * l.mount;
            let axis = anchor.rotation * Vec3::x();
            let rate = if l.free {
                axis.dot(&(b.angvel() - a.angvel())).clamp(-l.rate, l.rate)
            } else if l.linear {
                (l.coordinate - l.previous) / dt
            } else {
                angle(l.coordinate - l.previous) / dt
            };
            let pose = anchor * l.displacement() * l.inverse_basis;
            let omega = a.angvel() + if l.linear { Vec3::zeros() } else { axis * rate };
            let center = pose * b.mass_properties().local_mprops.local_com;
            let pivot = Point::from(anchor.translation.vector);
            let velocity = a.velocity_at_point(&pivot)
                + omega.cross(&(center - pivot))
                + if l.linear { axis * rate } else { Vec3::zeros() };
            let body = &mut self.bodies[l.body];
            body.set_position(pose, true);
            body.set_linvel(velocity, true);
            body.set_angvel(omega, true);
        }
        true
    }
    fn index(&self, slot: usize) -> Option<usize> {
        self.slots.get(slot).copied().flatten()
    }
    fn find_slot(&self, slot: usize) -> Option<usize> {
        self.tree.iter().position(|p| match slot {
            0 => matches!(p.label.as_str(), "Turret" | "HCYaw" | "Waist"),
            1 => matches!(p.label.as_str(), "GunPitch" | "HCLauncher"),
            2 => matches!(p.label.as_str(), "FoldArm" | "ElevationLink" | "SpinePitch"),
            3..=6 => p
                .drives
                .iter()
                .any(|c| c.key == Input::Wheel && c.index == slot - 3),
            7 => p.label == "LegR_Thigh",
            8 => p.label == "LegR_Shank",
            9 => p.label == "LegL_Thigh",
            10 => p.label == "LegL_Shank",
            _ => false,
        })
    }
    pub(super) fn correct(&self, slot: usize, pose: Iso) -> Iso {
        let Some(i) = self.index(slot) else {
            return pose;
        };
        let l = &self.links[i];
        let x = self.bodies[l.body].position();
        let mut out = pose;
        let delta = if l.free {
            UnitQuaternion::identity()
        } else {
            x.rotation * l.nominal.rotation.inverse()
        };
        out.translation.vector += (x.translation.vector - l.nominal.translation.vector
            + (delta * (pose.translation.vector - l.nominal.translation.vector)
                - (pose.translation.vector - l.nominal.translation.vector)))
            .cap_magnitude(l.length * 0.02 + 0.001);
        out.rotation = UnitQuaternion::from_scaled_axis(delta.scaled_axis().cap_magnitude(0.025))
            * out.rotation;
        out
    }
    pub(super) fn react(&mut self, slot: usize, impulse: Vec3, point: Point<f64>) {
        // Aggregate shells also cover arms and auxiliary links. Resolve the
        // actual recipient from the contact point in the same body frame.
        let mut best = self.index(slot);
        let mut distance = if best.is_some() { 0.01 } else { 0.005 };
        for (i, l) in self.links.iter().enumerate().skip(1) {
            if !self.bodies[l.body].is_enabled() {
                continue;
            }
            let pose = self.bodies[l.body].position() * l.offset;
            let gap = l.shape.distance_to_point(&pose, &point, false);
            if gap < distance {
                distance = gap;
                best = Some(i);
            }
        }
        if let Some(i) = best {
            let l = &mut self.links[i];
            let j = impulse.cap_magnitude(l.mass * 10.);
            self.bodies[l.body].apply_impulse_at_point(j, point, true);
            l.impact += j;
        }
    }
}

impl Assembly {
    pub(super) fn displacement(&self, key_is_prop: bool, k: usize) -> Vec3 {
        let key = if key_is_prop {
            Input::Prop
        } else {
            Input::Lift
        };
        let Some((i, _)) = self
            .tree
            .iter()
            .enumerate()
            .filter(|(_, p)| p.drives.iter().any(|d| d.key == key && d.index == k))
            .max_by(|a, b| a.1.area.total_cmp(&b.1.area))
        else {
            return Vec3::zeros();
        };
        let l = &self.links[i];
        (self.bodies[l.body].translation() - l.nominal.translation.vector).cap_magnitude(0.0005)
    }
    fn closure_error(&self) -> f64 {
        let mut peak = 0f64;
        for (i, p) in self.tree.iter().enumerate() {
            let b = &self.bodies[self.links[i].body];
            if !b.is_enabled() {
                continue;
            }
            for c in &p.loops {
                let a = &self.bodies[self.links[c.other].body];
                if !a.is_enabled() {
                    continue;
                }
                let mut delta = ((a.position() * frame(c.a)).inverse()
                    * (b.position() * frame(c.b)))
                .translation
                .vector;
                if c.linear {
                    delta.x = 0.;
                }
                peak = peak.max(delta.norm());
            }
        }
        peak
    }
    // Read the solved state only on explicit observation requests.
    pub(super) fn telemetry(&self) -> Value {
        let sleeping = self.idle > 30;
        let mut state = Vec::with_capacity(self.links.len() - 1);
        for (i, p) in self.tree.iter().enumerate().skip(1) {
            let l = &self.links[i];
            let a = &self.bodies[self.links[p.parent as usize].body];
            let b = &self.bodies[l.body];
            let joint = &self.joints.get(l.joint.unwrap()).unwrap().data;
            let anchor = a.position() * joint.local_frame1;
            let child = b.position() * joint.local_frame2;
            let relative = anchor.inverse() * child;
            let dir = anchor.rotation * Vec3::x();
            let pivot = Point::from(child.translation.vector);
            let (position, rate, axis) = if l.linear {
                (
                    relative.translation.vector.x,
                    dir.dot(&(b.velocity_at_point(&pivot) - a.velocity_at_point(&pivot))),
                    JointAxis::LinX,
                )
            } else {
                (
                    angle(2. * relative.rotation.i.atan2(relative.rotation.w)),
                    dir.dot(&(b.angvel() - a.angvel())),
                    JointAxis::AngX,
                )
            };
            let enabled = b.is_enabled();
            let active = enabled && !sleeping;
            let impulse = joint.motor(axis).map_or(0., |m| m.impulse);
            state.push(json!([
                i,
                p.label,
                if p.drives.is_empty() {
                    "fixed"
                } else if l.linear {
                    "slide"
                } else {
                    "hinge"
                },
                enabled,
                position,
                if active { rate } else { 0. },
                if active { impulse } else { 0. },
                l.flex.norm()
            ]));
        }
        json!({"sleeping":sleeping,"closure_error_m":self.closure_error(),"joints":state})
    }
    #[cfg(test)]
    pub(super) fn verify(&self) -> (f64, f64) {
        assert!(self.colliders.is_empty());
        assert_eq!(self.narrow.contact_pairs().count(), 0);
        assert_eq!(self.bodies.len(), self.tree.len());
        assert_eq!(
            self.joints.len() + 1,
            self.bodies.len() + self.tree.iter().map(|p| p.loops.len()).sum::<usize>()
        );
        let mut peak = 0f64;
        for (i, l) in self.links.iter().enumerate() {
            let b = &self.bodies[l.body];
            assert_eq!(b.is_dynamic(), i != 0);
            assert!(b
                .translation()
                .iter()
                .chain(b.angvel().iter())
                .all(|x| x.is_finite()));
            assert!(l.mass > 0.);
            assert!(
                b.angvel().norm() < 500. || self.tree[i].has(Input::Prop),
                "{}: {}",
                self.tree[i].label,
                b.angvel().norm()
            );
            if l.free {
                peak = peak.max(b.angvel().norm())
            }
        }
        (self.links.iter().map(|l| l.mass).sum(), peak)
    }
}
#[test]
fn failed_turret_solve_cannot_move_the_chassis() {
    let teams = ["red", "blue"]
        .map(|team| (team.to_string(), vec![Deployment { slot: 7, model: 2775 }]))
        .into();
    let mut e = Engine::new_with_terrain(42, 30., "rmuc2027", Some(teams), None, true).unwrap();
    let mut world = PhysicsWorld::new(&e.court, &e.robots, &config().robot_designs);
    world.enable_player_drive(&mut e.robots);
    let r = &e.robots[0];
    let d = &world.designs[0];
    let mut a = Assembly::new(&profile(r).unwrap().tree, d, r);
    a.advance(r, d, 0., 0., 0);
    let turret = a.index(0).unwrap();
    let body = a.links[turret].body;
    let mut bad = *a.bodies[body].position();
    bad.translation.vector.fill(f64::NAN);
    a.bodies[body].set_position(bad, true);
    a.finish_step(r, d, Vec3::zeros(), true);
    let pose = Iso::translation(0.1, 0., 0.4);
    assert_eq!(a.correct(0, pose), pose);
    assert!(a.first);
    a.advance(r, d, 0., PHYSICS_DT, 0);
    assert!(!a.first);
    a.verify();
}

#[test]
fn reversal_crosses_both_flanks() {
    let mut gear = Play::default();
    for (x, y) in [(0., 0.), (0.02, 0.019), (0.0181, 0.019), (0.017, 0.018)] {
        assert!((gear.advance(x, 0.001, false) - y).abs() < 1e-10);
    }
}
