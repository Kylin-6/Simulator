//! Manual driving shares the native controller's trajectory solver.
use super::{
    routes::*,
    weapon::{solve, target_point},
    Input, Samples,
};
use serde_json::{json, Value as V};
use std::time::{Duration, Instant};

// Both serial-leg infantry use single-press jumps and the physics-clock
// landing controller. Keep input latching and pilot registration together.
pub(crate) fn balance_pilot(model: &V) -> bool {
    model == 305 || model == 2735
}

pub(crate) struct Sight {
    input: Input,
    samples: Samples,
}
impl Sight {
    pub fn new(court: &V) -> Self {
        Self {
            input: Input {
                nodes: vec![],
                boxes: vec![],
                margin: 0.,
                terrain: serde_json::from_value(court["terrain"].clone()).unwrap(),
                height: n(&court["height"]),
                slope: n(&court["floor_slope_deg"]).to_radians().tan(),
            },
            samples: Samples::default(),
        }
    }
    fn clear(&mut self, court: &V, a: [f64; 3], b: [f64; 3]) -> bool {
        for w in list(&court["obstacles"]) {
            let (s, c) = n(&w["rotation"]).sin_cos();
            let (dx, dy) = (n(&w["w"]) / 2., n(&w["h"]) / 2.);
            let local = |[x, y, z]: [f64; 3]| {
                let x = x - n(&w["x"]) - dx;
                let y = y - n(&w["y"]) - dy;
                [c * x + s * y, c * y - s * x, z]
            };
            let start = local(a);
            let end = local(b);
            let bottom = n(&w["bottom"]);
            let (mut lo, mut hi) = (0_f64, 1_f64);
            for (i, (left, right)) in [
                (-dx, dx),
                (-dy, dy),
                (bottom, bottom + w["height"].as_f64().unwrap_or(1.)),
            ]
            .into_iter()
            .enumerate()
            {
                let d = end[i] - start[i];
                if d.abs() < 1e-9 {
                    if start[i] < left || start[i] > right {
                        lo = 2.;
                        break;
                    }
                } else {
                    let (u, v) = ((left - start[i]) / d, (right - start[i]) / d);
                    lo = lo.max(u.min(v));
                    hi = hi.min(u.max(v));
                }
            }
            if lo <= hi {
                return false;
            }
        }
        let steps = ((b[0] - a[0]).hypot(b[1] - a[1]).hypot(b[2] - a[2]) * 10.).ceil() as usize;
        (1..steps).all(|i| {
            let t = i as f64 / steps as f64;
            let point = |i: usize| a[i] + (b[i] - a[i]) * t;
            self.samples.height(&self.input, point(0), point(1)) <= point(2) + 0.12
        })
    }
}
#[derive(Default)]
pub(crate) struct Pilot {
    held: Option<(V, Instant)>,
    assist: Option<String>,
    jump: Option<V>,
    fire: bool,
    order: Option<(V, Instant)>,
    lob: Option<(f64, f64, Instant)>,
}
impl Pilot {
    pub fn send(&mut self, q: &V, model: &V) {
        let now = Instant::now();
        let mut action = q["action"].clone();
        let obj = action.as_object_mut().unwrap();
        if let Some(v) = obj.remove("buy_ammo") {
            self.order = Some((v, now))
        }
        if balance_pilot(model) && obj.get("jump").is_some_and(|v| n(v) > 0.) {
            self.jump = obj.remove("jump")
        }
        if model == 2712 || obj.contains_key("rune_target") {
            self.fire = false
        } else if action["fire"] == true
            && self
                .held
                .as_ref()
                .is_none_or(|(a, t)| a["fire"] != true || t.elapsed().as_millis() > 350)
        {
            self.fire = true
        }
        self.assist = q["assist"].as_str().map(str::to_owned);
        self.held = Some((action, now))
    }
    pub fn sample(&mut self, f: &V, r: &V, court: &V, sight: &mut Sight, design: &V) -> (V, bool) {
        let speed = design["muzzle_speed_mps"].as_f64().unwrap_or(25.);
        let mut a =
            json!({"brake":true,"move":[0.,0.],"fire":false,"aim":r["aim"],"pitch":r["pitch"]});
        let active = self
            .held
            .as_ref()
            .is_some_and(|(_, t)| t.elapsed().as_millis() <= 350);
        if active {
            a = self.held.as_ref().unwrap().0.clone();
            if let Some(j) = self.jump.take() {
                a["jump"] = j
            }
            if std::mem::take(&mut self.fire) {
                a["fire"] = json!(true)
            }
            // Heat protection and lob settling can inhibit a held trigger.
            // Keep the dual mount tracking until the actual release arrives.
            if a["fire"] == true && !r["dual_launcher"].is_null() {
                a["track_launcher"] = json!(true);
            }
            if a["fire"] == true
                && !(r["posture"] == "attack" && yes(&r["posture_enhanced"]))
                && r["launcher"] != "fitted"
                && n(&r["heat"]) + if r["role"] == "heavy" { 100. } else { 10. }
                    > n(&r["max_heat"]) + 1e-8
            {
                a["fire"] = json!(false)
            }
            if let Some(id) = &self.assist {
                let mut target = list(&f["robots"])
                    .iter()
                    .find(|v| v["id"] == *id && v["team"] != r["team"] && yes(&v["alive"]))
                    .map(|v| (v, false));
                for t in ["red", "blue"] {
                    let post = &f["outposts"][t];
                    if *id == format!("{t}_outpost")
                        && post["owner"].as_str().unwrap_or(t) != r["team"]
                        && n(&post["hp"]) > 0.
                    {
                        target = Some((post, true))
                    }
                    let base = &f["bases"][t];
                    if *id == format!("{t}_base") && r["team"] != t && n(&base["hp"]) > 0. {
                        target = Some((base, false))
                    }
                }
                if let Some((v, post)) = target {
                    let p = target_point(r, v, xy(v), false, post);
                    let [x, y] = xy(r);
                    let z = n(&r["z"]);
                    let h = r["muzzle_height_m"].as_f64().unwrap_or(0.45);
                    let eye = [x, y, z + 1.27 * h];
                    let d = (p[0] - x).hypot(p[1] - y);
                    if a["aim"]
                        .as_f64()
                        .is_none_or(|v| wrap((p[1] - y).atan2(p[0] - x) - v).abs() <= 0.8)
                        && a["pitch"]
                            .as_f64()
                            .is_none_or(|v| ((p[2] - eye[2]).atan2(d) - v).abs() <= 0.56)
                        && sight.clear(court, eye, p)
                        && sight.clear(court, [x, y, z + h + 0.08], p)
                    {
                        let (yaw, pitch, _) = solve(r, p, speed);
                        a["aim"] = json!(yaw);
                        a["pitch"] = json!(pitch * if d > 10. { 0.8 } else { 1. });
                    }
                }
            }
            if let Some(p) = a.as_object_mut().unwrap().remove("aim_point") {
                if let Ok(point) = serde_json::from_value::<[f64; 3]>(p) {
                    let (yaw, pitch, ok) = solve(r, point, speed);
                    if ok {
                        a["aim"] = json!(yaw);
                        a["pitch"] = json!(pitch);
                        if self.lob.is_none_or(|(y, p, _)| {
                            (yaw - y).abs() > 0.012 || (pitch - p).abs() > 0.012
                        }) {
                            let rate = design["turret_pitch_rate_rad_s"].as_f64().unwrap_or(2.5);
                            self.lob = Some((
                                yaw,
                                pitch,
                                Instant::now()
                                    + Duration::from_secs_f64(
                                        (pitch - n(&r["pitch"])).abs() / rate.max(0.2) + 0.12,
                                    ),
                            ))
                        }
                        if Instant::now() < self.lob.unwrap().2 {
                            a["fire"] = json!(false)
                        }
                    } else {
                        a["fire"] = json!(false);
                        a.as_object_mut().unwrap().remove("track_launcher");
                    }
                }
            }
        } else {
            self.jump = None;
            self.fire = false;
        }
        if f["tick"].as_u64().unwrap_or(0) % 2 == 0 {
            if let Some((order, t)) = self.order.take() {
                if t.elapsed().as_secs_f64() < 2. {
                    a["buy_ammo"] = order
                }
            }
        }
        (a, active)
    }
}

#[test]
fn dual_heat_guard_keeps_tracking_until_release() {
    let mut pilot = Pilot::default();
    let teams = ["red", "blue"].map(|team| (team.to_owned(), vec![rmuc_sim::Deployment { slot: 1, model: 2712 }]));
    let engine = rmuc_sim::Engine::new_with_terrain(42, 420., "rmuc2027", Some(teams.into()), None, true).unwrap();
    let court = json!(engine.court);
    let mut sight = Sight::new(&court);
    let design = &engine.robot_models["2712"];
    let robot = json!({"role":"heavy","launcher":"installed","heat":260.,"max_heat":300.,
        "dual_launcher":{"rise":1.,"yaw":0.,"pitch":0.1,"ready":true,"trigger":true}});
    for held in [true, false] {
        pilot.send(&json!({"action":{"fire":held,"aim":1.,"pitch":0.1}}), &design["slot"]);
        let (a, active) = pilot.sample(&json!({"tick":1}), &robot, &court, &mut sight, design);
        assert!(active);
        assert_eq!(a["fire"], false);
        assert_eq!(a["track_launcher"] == true, held);
    }
}
