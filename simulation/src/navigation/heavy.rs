//! Shipped 2711 and 2712 policies. State is local to the controlling seat.
use super::{defense::Defense, routes::*, weapon};
use serde_json::{json, Value as V};
use std::{collections::HashMap, f64::consts::PI};
fn angle([x, y]: P) -> f64 {
    y.atan2(x)
}
fn scale(p: P, k: f64) -> P {
    p.map(|x| x * k)
}
fn unit(p: P) -> P {
    scale(p, 1. / len(p).max(1e-12))
}
fn brake(h: f64) -> V {
    json!({"move":[0.,0.],"heading":h,"brake":true,"_busy":true})
}
fn active(c: &V) -> bool {
    matches!(
        c["stage"].as_str(),
        Some("moving" | "unloading" | "inserting")
    )
}
fn merge(a: &mut V, b: V) {
    if let V::Object(m) = b {
        a.as_object_mut().unwrap().extend(m);
    }
}
#[derive(Default)]
pub(super) struct Heavy {
    nav: Nav,
    clear_base: bool,
    first_departure: Option<f64>,
    outbound_seconds: Option<f64>,
    clear_plinth: bool,
    single_exit_until: Option<f64>,
    tried: bool,
    grabbing: bool,
    carry: usize,
    retry: f64,
    rescue: HashMap<String, f64>,
    trail: Vec<(f64, P, f64)>,
    tries: u32,
    until: f64,
    escape: P,
    bearing: f64,
    progress: V,
    since: f64,
    back: f64,
    centering: bool,
    defense: Defense,
    heal: bool,
    task: &'static str,
    index: usize,
    arrived: Option<f64>,
    started: f64,
}
struct View<'a> {
    r: &'a V,
    o: &'a V,
    a: &'a V,
    model: &'a V,
    price: &'a V,
    unlocks: &'a V,
    t: f64,
    p: P,
    team: &'a str,
    other: &'a str,
    eco: &'a V,
    core: &'a V,
    dual: bool,
    frame: &'a V,
    x: P,
    y: P,
    origin: P,
    center: P,
    done: &'a [V],
    count: usize,
    field: Option<&'a mut Field>,
    approach: &'a mut Field,
    order: &'a rmuc_sim::uc_command::Order,
    state: &'a mut Heavy,
}
impl Heavy {
    pub fn decide(
        &mut self,
        r: &V,
        o: &V,
        a: &V,
        design: &V,
        rules: &V,
        field: Option<&mut Field>,
        approach: &mut Field,
        order: &rmuc_sim::uc_command::Order,
    ) -> V {
        let team = o["team"].as_str().unwrap();
        let t = n(&o["time"]);
        let eco = &o["teams"][team];
        let mut out = json!({"move":[0.,0.],"aim":null,"pitch":0.04,"fire":false});
        if !yes(&r["alive"]) || yes(&r["red_card"]) {
            self.defense = Defense::default();
            self.heal = false;
            self.nav = Nav::default();
            self.progress = V::Null;
            self.centering = false;
            out["revive"] = json!(
                !yes(&r["red_card"]) && t < 330.
                    && rmuc_sim::paid_revive_ready(t, n(&r["death_time"]))
                    && n(&eco["resources"]) >= (t / 60.).ceil() * 80. + n(&r["level"]) * 20. + 100.
            );
            return out;
        }
        let frame = &a["assembly_frames"][team];
        let mut v = View {
            r,
            o,
            a,
            t,
            p: xy(r),
            team,
            other: if team == "red" { "blue" } else { "red" },
            eco,
            model: design,
            price: &rules["economy"]["ammo"]["42mm"],
            unlocks: &rules["assembly"]["unlock_times_s"],
            core: &o["assemblies"][team],
            dual: r["arm_count"] == 2,
            frame,
            x: point(&frame["x_axis"]),
            y: point(&frame["y_axis"]),
            origin: point(&frame["origin"]),
            center: zone(a, &format!("{team}_assembly")),
            done: list(&eco["completed_difficulties"]),
            count: n(&r["carried_units"]) as usize
                + if r["dual_cargo"].is_null() {
                    usize::from(r["unit_pickup"]["stage"] == "carrying" && !yes(&r["unit_pickup"]["from_bay"]))
                } else {
                    list(&r["dual_cargo"]["hands"]).iter().filter(|v| !v.is_null()).count()
                },
            field,
            approach,
            order,
            state: self,
        };
        merge(&mut out, v.task());
        let busy = out.as_object_mut().unwrap().remove("_busy") == Some(V::Bool(true))
            || yes(&out["pick_unit"])
            || out.get("assembly").is_some()
            || yes(&out["install_launcher"])
            || yes(&out["assembly_confirm"])
            || !r["unit_pickup"].is_null();
        if yes(&out["track_launcher"]) {
            out["heading"] = out["aim"].clone();
        }
        if !busy && !yes(&r["weak"]) && !yes(&r["tipped"]) && out.get("rescue").is_none() {
            v.state.defense.spin(o, r, false, &mut out);
        }
        out
    }
}
impl View<'_> {
    fn zone(&self, name: &str) -> P {
        zone(self.a, &format!("{}_{name}", self.team))
    }
    fn fixture(&self, name: &str) -> &V {
        list(&self.a["field_geometry"]["fixtures"])
            .iter()
            .find(|f| f["kind"] == name && f["team"] == self.team)
            .unwrap()
    }
    fn drive(&mut self, goal: P, tolerance: f64) -> V {
        let (r, t, p) = (self.r, self.t, self.p);
        let gap = dist(p, goal);
        if gap <= tolerance {
            return json!({"move":[0.,0.]});
        }
        let mates = list(&self.o["robots"]);
        let s = &mut self.state;
        if t >= 4. && n(&r["step_climb_m"]) >= 0.2 {
            if s.nav.crossing.is_some() || gap > 1.2 {
                let mut out = s.nav.drive(
                    self.field.as_deref_mut().unwrap(),
                    r,
                    goal,
                    t,
                    &mates.iter().collect::<Vec<_>>(),
                );
                if s.nav.crossing.is_some() {
                    out["_busy"] = json!(true);
                }
                return out;
            }
            s.nav = Nav::default();
        }
        let mut m = self.approach.approach_move(r, goal);
        let mut out = json!({});
        let heading = n(&r["heading"]);
        if t >= s.until {
            if len(m) < 0.01 {
                s.trail.clear();
            } else {
                s.trail.push((t, p, heading));
                s.trail.retain(|x| t - x.0 <= 1.5);
                let (start, prev, h) = s.trail[0];
                if t - start >= 1.4 && dist(p, prev) <= 0.1 && wrap(heading - h).abs() <= 0.15 {
                    s.tries += 1;
                    let a = angle(m)
                        + PI
                        + if (n(&r["slot"]) as u32 + s.tries) % 2 == 1 {
                            0.9
                        } else {
                            -0.9
                        };
                    s.escape = [0.7 * a.cos(), 0.7 * a.sin()];
                    s.until = t + 0.7;
                    s.bearing = heading;
                    s.trail.clear();
                }
            }
        }
        if t < s.until {
            m = s.escape;
            out["heading"] = json!(s.bearing);
        }
        if len(m) >= 0.2 {
            let u = unit(m);
            for mate in mates {
                if !yes(&mate["alive"]) || n(&mate["slot"]) >= n(&r["slot"]) {
                    continue;
                }
                let d = sub(xy(mate), p);
                if (1e-6..=1.6).contains(&len(d)) && dot(d, u) / len(d) >= 0.45 {
                    let k = if d[0] * u[1] > d[1] * u[0] {
                        0.86
                    } else {
                        -0.86
                    };
                    m = plus(scale(u, 0.5), k, [-u[1], u[0]]);
                    break;
                }
            }
        }
        if n(&r["supercap_energy_j"]) > 250.
            && (self.approach.climbs(p, m) || len(vel(r)) < 0.3 && len(m) > 0.2)
        {
            out["power"] = json!(200);
        }
        out["move"] = json!(m);
        out
    }
    fn task(&mut self) -> V {
        let (r, c, t, p) = (self.r, self.core, self.t, self.p);
        if yes(&r["weak"]) {
            return self.drive(self.zone("supply"), 0.35);
        }
        let (work, h) = self.dock();
        if active(c) && (self.dual || c["difficulty"] != 4) {
            if c["difficulty"] == 4 {
                self.state.tried = true;
            }
            if c["stage"] == "inserting" {
                if self.dual && c["difficulty"] == 4 {
                    return self.paired(h);
                }
                if self.dual && c["difficulty"] == 3 {
                    return self.dual_flip(h);
                }
                if let Some(cmd) = self.realign(work, h) {
                    return cmd;
                }
            }
            if dist(p, work) > 0.10 {
                return self.approach_core(work, h);
            }
            if c["stage"] == "unloading" {
                return brake(h);
            }
            return self.assemble(h);
        }
        self.state.progress = V::Null;
        self.state.centering = false;
        self.state.back = 0.;
        let launcher = r["launcher"].as_str().unwrap_or("locked");
        self.state.rescue.retain(|_, start| t - *start <= 75.);
        if self.count == 0 && launcher != "installing" {
            let tipped = list(&self.o["robots"])
                .iter()
                .filter(|m| {
                    yes(&m["tipped"])
                        && m["role"] != "aerial"
                        && m["slot"] != r["slot"]
                        && !(m.get("hip_angle").is_some() && yes(&m["alive"]) && yes(&m["powered"]))
                        && dist(p, xy(m)) < 7.
                        && t - self
                            .state
                            .rescue
                            .get(m["id"].as_str().unwrap())
                            .copied()
                            .unwrap_or(t)
                            < 15.
                })
                .min_by(|a, b| dist(p, xy(a)).total_cmp(&dist(p, xy(b))));
            if let Some(m) = tipped {
                self.state
                    .rescue
                    .entry(m["id"].as_str().unwrap().to_owned())
                    .or_insert(t);
                let mut cmd = if dist(p, xy(m)) > 0.8 {
                    self.drive(plus(xy(m), 0.62, unit(sub(p, xy(m)))), 0.1)
                } else {
                    json!({"brake":true})
                };
                cmd["rescue"] = m["slot"].clone();
                return cmd;
            }
        }
        let done = |k: u32| self.done.iter().any(|v| *v == k);
        if matches!(launcher, "unlocked" | "installing") {
            if self.dual && done(3) && !self.state.clear_plinth {
                if dot(sub(p, self.center), self.x) < n(&self.model["chassis_size_m"][0]) / 2. {
                    return json!({"move":[-h.cos(),-h.sin()],"heading":h,"_busy":true});
                }
                self.state.clear_plinth = true;
            }
            let bench = point(&self.fixture("workbench")["dock_point"]);
            if dist(p, bench) > 0.25 {
                return self.drive(bench, 0.2);
            }
            let mut out = json!({"brake":true,"install_launcher":true});
            self.buy(&mut out, 8., 100.);
            return out;
        }
        let station = self.fixture("resource");
        let dir = point(&station["pick_dir"]);
        let rack = plus(
            point(&station["pick_point"]),
            if self.dual { -0.48 } else { -0.6 },
            dir,
        );
        let available = n(&self.eco["energy_units_left"]) > 0.;
        let level = if matches!(launcher, "installed" | "fitted") {
            let other = &self.o["assemblies"][self.other];
            if !self.dual
                || done(4)
                || self.state.tried
                || t >= 285.
                || active(other)
                || n(&other["repeat_cooldown_s"]) > 0.
            {
                return self.combat();
            }
            if self.count < 2 {
                if available && dist(p, rack) < 3. {
                    return self.pick(rack, dir);
                }
                return self.combat();
            }
            4
        } else {
            let Some(level) = (1..=3).find(|&k| !done(k)) else {
                return self.combat();
            };
            let load = if level == 1 && !r["dual_cargo"].is_null() {
                4
            } else if level == 3 && !self.dual {
                1
            } else {
                2
            };
            if self.count == 0 && !available {
                return self.combat();
            }
            if self.count == 0 || self.count < load && available && dist(p, rack) < 1. {
                return self.pick(rack, dir);
            }
            level
        };
        let unlock = n(&self.unlocks[level as usize - 1]);
        // Measure the first loaded trip only up to the final approach.
        // Alignment, manipulation and time waiting for the core are not travel.
        let at_rack = dist(p, rack) < 1.;
        if level == 1 && self.state.outbound_seconds.is_none() {
            if at_rack {
                self.state.first_departure = Some(t);
            } else if dist(p, work) < 1. {
                self.state.outbound_seconds = self.state.first_departure.map(|start| t - start);
            }
        }
        let remaining = (unlock - t).max(n(&c["repeat_cooldown_s"]));
        if level == 3 && at_rack && remaining > self.state.outbound_seconds.unwrap_or(0.) {
            return brake(angle(dir));
        }
        // The old staging point is down the bevel. Stay on the plinth
        // with the next unit and let the arm retract without backing off.
        if matches!(level, 2 | 3) && remaining > 3. && dist(p, work) < 0.4 {
            return brake(n(&r["heading"]));
        }
        if !matches!(level, 2 | 3) && remaining > 3. {
            let wait = plus(work, 0.85, self.x);
            if dist(p, wait) > 0.18 {
                return self.approach_core(wait, h);
            }
            return brake(h);
        }
        if dist(p, work) > self.tolerance() {
            return self.approach_core(work, h);
        }
        let mut out = brake(h);
        if t + 1e-6 >= unlock && n(&c["repeat_cooldown_s"]) <= 0. {
            out["assembly"] = json!(level);
        }
        out
    }
    fn pick(&mut self, rack: P, dir: P) -> V {
        if self.t < 4.
            && !self.state.clear_base
            && list(&self.o["robots"])
                .iter()
                .any(|m| m["role"] == "infantry" && m["slot"] == 4 && yes(&m["alive"]))
        {
            let exit = if self.team == "red" {
                [4.65, 9.8]
            } else {
                [23.35, 5.2]
            };
            if dist(self.p, exit) >= 0.45 {
                return self.drive(exit, 0.35);
            }
            self.state.clear_base = true;
        }
        let h = angle(dir);
        // Let the gripper retract at the level-two heading, then clear
        // the fixture diagonally before handing control back to navigation.
        if !self.dual && self.count == 0 && self.core["stage"] == "complete"
            && self.core["difficulty"] == 2 && dist(self.p, self.center) < 1.4
        {
            if n(&self.core["repeat_cooldown_s"]) > 1. {
                let mut out = brake(angle(scale(self.y, -1.)));
                out["_busy"] = json!(true);
                return out;
            }
            if self.t < *self.state.single_exit_until.get_or_insert(self.t + 1.5) {
                let exit = plus(scale(dir, 0.8), 0.6, [dir[1], -dir[0]]);
                return json!({"move":exit,"heading":h,"power":200,"_busy":true});
            }
        }
        let s = &mut self.state;
        let grabbing = !self.r["unit_pickup"].is_null();
        if s.grabbing && !grabbing && self.count <= s.carry && self.t >= s.retry {
            s.retry = self.t + 0.8;
        }
        s.grabbing = grabbing;
        s.carry = self.count;
        if self.t < s.retry {
            let mut out = self.drive(plus(rack, -0.4, dir), 0.1);
            out["heading"] = json!(h);
            return out;
        }
        let gap = dist(self.p, rack);
        let lane = dot(sub(self.p, rack), [h.sin(), -h.cos()]).abs() <= 0.05;
        let mut out = if gap <= 0.12 && lane {
            brake(h)
        } else {
            let out = self.drive(rack, 0.03);
            if yes(&out["_busy"]) {
                return out;
            }
            out
        };
        out["heading"] = json!(h);
        out["pick_unit"] = json!(gap <= 0.3 && lane);
        if self.r["dual_cargo"].is_null() {
            out["pickup_arm"] = json!(if self.dual { self.count % 2 } else { 0 });
        }
        out
    }

    fn tolerance(&self) -> f64 {
        if self.dual {
            0.10
        } else {
            0.04
        }
    }
    fn paired_stop(&self, offset: f64) -> P {
        plus(
            plus(self.origin, dist(self.origin, self.center), self.x),
            offset,
            self.y,
        )
    }
    fn dock(&self) -> (P, f64) {
        let h = angle(scale(self.x, -1.));
        if self.dual && self.done.contains(&json!(3)) {
            return (self.paired_stop(0.), h);
        }
        if self.dual {
            return (
                self.paired_stop(n(&self.frame["initial_pose"][1])),
                wrap(h + PI / 4.),
            );
        }
        if self.done.contains(&json!(2)) && !self.done.contains(&json!(3)) {
            return (
                plus(self.center, -0.03, self.y),
                wrap(h - angle(point(&self.model["arm"]["base_m"]))),
            );
        }
        (
            plus(plus(self.center, -0.05, self.x), -0.08, self.y),
            angle(scale(self.y, -1.)),
        )
    }
    fn approach_core(&mut self, goal: P, h: f64) -> V {
        let d = dist(self.p, goal);
        if d < 0.4 {
            let m = scale(
                sub(goal, self.p),
                (0.6 / d).min(4.) / n(&self.r["speed_reference_mps"]),
            );
            return json!({"move":m,"heading":h,"_busy":true});
        }
        let mut out = self.drive(goal, 0.1);
        let m = point(&out["move"]);
        if d < 1. && len(m) > 0. && len(m) < 0.25 {
            out["move"] = json!(scale(unit(m), 0.25));
        }
        if d < 1.2 {
            out["_busy"] = json!(true);
        }
        out
    }
    fn realign(&mut self, goal: P, h: f64) -> Option<V> {
        let c = self.core;
        let progress = json!([
            c["difficulty"],
            c["attempt"],
            c["operation"],
            (n(&c["progress"]) * 1000.).round(),
            (n(&c["operation_progress"]) * 100.).round(),
            (n(&c["rotation"]) * 10.).round(),
            (n(&c["confirm_progress_s"]) * 100.).round()
        ]);
        let tol = if self.dual { 0.10 } else { 0.018 };
        let s = &mut self.state;
        if progress != s.progress {
            s.since = self.t;
            s.progress = progress;
        }
        if self.t - s.since >= 5. {
            s.since = self.t;
            s.back = self.t + 0.55;
            s.centering = true;
        }
        if self.t < s.back {
            let back = plus(goal, 0.16, self.x);
            return Some(if dist(self.p, back) > 0.025 {
                self.approach_core(back, h)
            } else {
                brake(h)
            });
        }
        if s.centering {
            if dist(self.p, goal) > tol {
                return Some(self.approach_core(goal, h));
            }
            s.centering = false;
            s.since = self.t;
        }
        None
    }
    fn paired(&mut self, h: f64) -> V {
        let core = self.core;
        let a = &core["cores"][0];
        let b = &core["cores"][1];
        let offset = n(&core["current_pose"][1]) - n(&core["core_spacing_m"]) / 2.;
        let mut goal = self.paired_stop(offset);
        // Stay at the card centre until both lifts finish. Move to the
        // measured 480 mm stop for the shared flip and independent Q turns.
        if ![a,b].iter().any(|c| matches!(c["operation"].as_str(), Some("inserting" | "lifting"))) {
            goal = plus(plus(self.origin, 0.480, self.x), offset, self.y);
        }
        let mut out = brake(h);
        out["assembly_core"] = json!(2);
        if dist(self.p, goal) > 0.018 {
            merge(&mut out, self.approach_core(goal, h));
            out["brake"] = json!(false);
        }
        // Keep the two arms on the same step until both have settled.
        for (op, key) in [("inserting", "assembly_insert"), ("lifting", "assembly_lift"),
                          ("flipping", "assembly_flip")] {
            if a["operation"] == op || b["operation"] == op {
                out[key] = json!(true);
                return out;
            }
        }
        if a["operation"] == "rotating" || b["operation"] == "rotating" {
            out["assembly_rotate"] = a["target_rotation"].clone();
            out["assembly_rotate2"] = b["target_rotation"].clone();
        } else if a["operation"] == "complete" && b["operation"] == "complete"
            && self.t >= n(&core["retry_at"]) {
            out["assembly_confirm"] = json!(true);
        }
        out
    }
    fn dual_flip(&mut self, h: f64) -> V {
        let c = self.core;
        let (grip, _) = self.grip();
        let work = self.paired_stop(dot(sub(grip, self.origin), self.y));
        let margin = n(&c["requirements"]["tip_tolerance_m"]);
        let mut heading = h;
        // A pin far across the card can take the wrist outside the square
        // workspace as Q turns. Centre on that pin during P, then stay
        // braked for small offsets instead of chasing the moving grip.
        if c["operation"] == "flipping" && dist(self.p, work) > self.tolerance() {
            self.state.centering = true;
        }
        if self.state.centering {
            if dist(self.p, work) > margin {
                return self.approach_core(work, h);
            }
            self.state.centering = false;
        }
        if matches!(
            c["operation"].as_str(),
            Some("rotating" | "verifying" | "complete")
        ) {
            heading = wrap(angle(sub(grip, self.p)) + PI / 4.);
            if dist(self.p, grip) <= dist(work, grip) + margin {
                return self.assemble(heading);
            }
        }
        if c["blocked_reason"] == "arm_out_of_reach" && dist(self.p, work) > margin {
            return self.approach_core(work, heading);
        }
        self.assemble(heading)
    }
    // Transform the two core pivots into the world-space wrist target.
    fn grip(&self) -> (P, V) {
        let c = self.core;
        let pose = &c["current_pose"];
        let (sa, ca) = (angle(self.x) + n(&pose[3]).to_radians()).sin_cos();
        let (sf, cf) = n(&pose[4]).to_radians().sin_cos();
        let (sr, cr) = n(&pose[5]).to_radians().sin_cos();
        let (sp, cp) = n(&c["flipped"]).to_radians().sin_cos();
        let (sq, cq) = n(&c["rotation"]).to_radians().sin_cos();
        let rotate = |out: f64, up: f64, side: f64| {
            let v = cr * up - sr * side;
            let l = sr * up + cr * side;
            let h = sf * out - cf * v;
            [ca * h - sa * l, sa * h + ca * l, cf * out + sf * v]
        };
        let tx = 0.169 - n(&c["inserted"]) + 0.075;
        let ty = -0.208 + n(&c["lifted"]);
        let lever = sp * tx + cp * ty - 0.015;
        let [dx, dy, dz] = rotate(
            cp * tx - sp * ty - 0.169,
            0.015 + cq * lever + 0.208,
            sq * lever,
        );
        let tip = plus(
            plus(plus(self.origin, n(&pose[0]), self.x), n(&pose[1]), self.y),
            1.,
            [dx, dy],
        );
        if self.dual {
            return (tip, V::Null);
        }
        let ground = self.origin[1].min(n(&self.a["height"]) - self.origin[1])
            * n(&self.a["floor_slope_deg"]).to_radians().tan();
        let z = ground + n(&self.frame["z0_m"]) + n(&pose[2]) + dz;
        let mut feed = rotate(0., -sq, cq);
        let axis = rotate(cp, cq * sp, sq * sp);
        let cross = |[x, y, z]: [f64; 3], [a, b, c]: [f64; 3]| {
            [y * c - z * b, z * a - x * c, x * b - y * a]
        };
        let q = &self.r["quaternion"];
        let [u, v, w, k] = [0, 1, 2, 3].map(|i: usize| n(&q[i]));
        let side = cross(
            [
                2. * (u * w + k * v),
                2. * (v * w - k * u),
                1. - 2. * (u * u + v * v),
            ],
            feed,
        );
        let project = |v: [f64; 3]| -axis.iter().zip(v).map(|(x, y)| x * y).sum::<f64>();
        let roll = project(cross(feed, side)).atan2(project(side));
        let arm = &self.model["arm"];
        let [bx, by] = point(&arm["base_m"]);
        let (s, c0) = n(&self.r["heading"]).sin_cos();
        let delta = sub(sub(tip, self.p), [bx * c0 - by * s, bx * s + by * c0]);
        let reach = len(delta);
        let length = n(&arm["tool_length_m"]);
        let dir = [feed[0], feed[1]];
        let tool = len(dir) * length;
        let boom = n(&arm["limits"][2][1]) - n(&c["requirements"]["tip_tolerance_m"]);
        if reach * tool > 1e-8 && len(plus(delta, -length, dir)) > boom {
            let turn = ((reach * reach + tool * tool - boom * boom) / (2. * reach * tool))
                .clamp(-1., 1.)
                .acos();
            let bearing = angle(delta);
            let (s, c) = (bearing + turn.copysign(wrap(angle(dir) - bearing))).sin_cos();
            feed = [c * len(dir), s * len(dir), feed[2]];
        }
        (
            tip,
            json!({"tip":[tip[0],tip[1],z],"dir":feed,"frame":"world","roll":roll}),
        )
    }
    fn assemble(&self, h: f64) -> V {
        let c = self.core;
        let mut out = brake(h);
        for op in ["assembly_insert", "assembly_lift", "assembly_flip"] {
            out[op] = json!(true);
        }
        let cores = list(&c["cores"]);
        if !self.dual
            || c["stage"] == "inserting"
                && self.t >= n(&c["retry_at"])
                && cores
                    .iter()
                    .chain(std::iter::once(c).filter(|_| cores.is_empty()))
                    .all(|x| {
                        x["operation"] == "complete"
                            || n(&c["difficulty"]) <= 2. && x["operation"] == "verifying"
                    })
        {
            out["assembly_confirm"] = json!(true);
        }
        if !self.dual
            && c["difficulty"] == 3
            && matches!(
                c["operation"].as_str(),
                Some("flipping" | "rotating" | "verifying")
            )
        {
            out["heading"] = json!(wrap(h - 10_f64.to_radians()));
            out["arm"] = self.grip().1;
        }
        out["assembly_rotate"] = json!(n(&cores.first().unwrap_or(&c)["target_rotation"]));
        out
    }

    fn shops(&self) -> (bool, P, f64) {
        let mut here = false;
        let mut nearest = self.zone("supply");
        let mut best = f64::INFINITY;
        for (team, kind, radius) in [
            (self.team, "base", 1.6),
            (self.team, "supply", 1.),
            (self.team, "high_point", 1.),
            (self.team, "outpost", 1.),
            (self.other, "outpost", 1.),
        ] {
            let key = format!("{team}_{kind}");
            let pos = &self.o["positions"][&key];
            if kind == "outpost" && (pos["controller"] != self.team || pos["control"] != "full") {
                continue;
            }
            let p = zone(self.a, &key);
            let d = dist(p, self.p);
            here |= d <= radius;
            if d < best {
                best = d;
                nearest = p;
            }
        }
        (here, nearest, best)
    }
    fn left(&self) -> f64 {
        n(&self.price["team_purchase_cap"]) - n(&self.eco["purchased_42"])
    }
    fn buy(&self, out: &mut V, low: f64, reserve: f64) {
        let r = self.r;
        let p = self.price;
        let funds = n(&self.eco["resources"]) - reserve;
        if n(&r["ammo"]) >= low || self.t < 1.05 || !list(&r["pending_ammo"]).is_empty() {
            return;
        }
        if self.shops().0 {
            let amount = self
                .left()
                .min(20.)
                .min((funds / n(&p["local_cost"])).floor()) as u32;
            if amount > 0 {
                out["buy_ammo"] = json!({"amount":amount,"remote":false});
            }
        } else if self.left() >= n(&p["remote_batch"])
            && funds >= n(&p["remote_cost"])
            && self.t - n(&r["last_shot_time"]).max(n(&r["last_damage_time"])) >= 6.2
        {
            out["buy_ammo"] = json!({"amount":p["remote_batch"],"remote":true});
        }
    }
    fn post(&mut self) -> P {
        let (task,points)=(self.order.job,self.order.points);
        let s = &mut self.state;
        if s.task != task {
            s.task = task;
            s.index = 0;
            s.started = self.t;
            s.arrived = None;
        }
        let goal = local(self.a, self.team, points[s.index]);
        if dist(self.p, goal) < 0.8 {
            s.arrived.get_or_insert(self.t);
        }
        if self.t - s.arrived.unwrap_or(self.t) > 7. || self.t - s.started > 24. {
            s.index = (s.index + 1) % points.len();
            s.arrived = None;
            s.started = self.t;
        }
        goal
    }
    fn combat(&mut self) -> V {
        let r = self.r;
        let mut out = json!({});
        self.buy(&mut out, 3., 60.);
        let (here, shop, d) = self.shops();
        let needs = self.left() > 0. && list(&r["pending_ammo"]).is_empty();
        self.state.heal = n(&r["hp"]) < n(&r["max_hp"]) * if self.state.heal { 0.78 } else { 0.3 };
        if self.state.heal {
            self.state.defense.end_duel();
            merge(&mut out, self.drive(self.zone("supply"), 0.35));
            return out;
        }
        let pos = &self.o["positions"][format!("{}_outpost", self.other)];
        let vulnerable = (pos["controller"] != self.other || pos["control"] != "full")
            && n(&self.o["bases"][self.other]["hp"]) > 0.;
        let refill = needs && !here && (d <= 12. || r["ammo"] == 0)
            && n(&r["ammo"]) < 3. && out.get("buy_ammo").is_none();
        let goal = if refill { shop } else { self.post() };
        merge(&mut out, self.drive(goal, if refill { 0.3 } else { 0.5 }));
        weapon::heavy(
            self.o,
            r,
            self.model["muzzle_speed_mps"].as_f64().unwrap_or(15.6),
            self.other,
            vulnerable,
            self.order.focus.as_deref(),
            &mut out,
        );
        if refill || yes(&out["_busy"]) {
            self.state.defense.end_duel();
        } else {
            let enemies: Vec<_> = list(&self.o["enemies"]).iter().filter(|e|
                yes(&e["alive"]) && yes(&e["targetable"]) && !yes(&e["invulnerable"])).collect();
            let field = self.field.as_deref_mut().unwrap_or(self.approach);
            if self.state.defense.separate(field, r, &enemies, self.t, &mut out) {
                self.state.nav = Nav::default();
                self.state.trail.clear();
            }
        }
        out
    }
}

#[test]
fn third_load_leaves_the_rack_on_the_measured_schedule() {
    let config = rmuc_sim::config();
    let rules = &config.rulebook_2027;
    let unlock = n(&rules["assembly"]["unlock_times_s"][2]);
    let model = &config.robot_designs["2711"];
    let engine = rmuc_sim::Engine::new_with_terrain(42, 420., "rmuc2027", None, None, true).unwrap();
    let a = json!(engine.court);
    for team in ["red", "blue"] {
        let rack = list(&a["field_geometry"]["fixtures"]).iter()
            .find(|f| f["team"] == team && f["kind"] == "resource").unwrap();
        let home = plus(point(&rack["pick_point"]), -0.6, point(&rack["pick_dir"]));
        let center = zone(&a, &format!("{team}_assembly"));
        let mut ai = Heavy::default();
        let mut r = json!({"team":team,"slot":1,"model_slot":2711,"role":"heavy","arm_count":1,
            "alive":true,"carried_units":2,"speed_reference_mps":model["speed_reference_mps"]});
        let mut field = Field::approach(&a, &r);
        let mut o = json!({"team":team,"teams":{(team):{"completed_difficulties":[],"energy_units_left":3}},
            "assemblies":{(team):{"stage":"idle","repeat_cooldown_s":0.}}});
        let mut step = |t:f64, p:P, level:u32, hand:bool| {
            o["time"] = json!(t);
            o["teams"][team]["completed_difficulties"] = json!((1..level).collect::<Vec<_>>());
            r["carried_units"] = json!(if hand { 0 } else if level == 1 { 2 } else { 1 });
            r["unit_pickup"] = if hand { json!({"stage":"carrying","from_bay":false}) } else { V::Null };
            r["x"] = json!(p[0]);
            r["y"] = json!(p[1]);
            ai.decide(&r, &o, &a, model, rules, None, &mut field,
                &rmuc_sim::uc_command::Order{job:"support",points:&[[14.9,5.]],focus:None,watch:None,visible:vec![]})
        };
        step(15., home, 1, false);
        step(25., center, 1, false);
        for hand in [false, true] {
            let hold = step(35., center, 2, hand);
            assert_eq!(point(&hold["move"]), [0., 0.]);
            assert_eq!(hold["brake"], true);
        }
        assert_eq!(point(&step(unlock - 11., home, 3, false)["move"]), [0.,0.]);
        assert!(len(point(&step(unlock - 10., home, 3, false)["move"])) > 0.);
        assert!(step(unlock - 1., center, 3, false).get("assembly").is_none());
        assert_eq!(step(unlock, center, 3, false)["assembly"], 3);
    }
}
