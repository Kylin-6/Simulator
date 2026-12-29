//! 2027 infantry and sentry. All inputs are scoped to the seat's own camera.
use super::{defense::{self, Defense, Search}, routes::*, weapon};
use serde_json::{json, Value as V};

const HOME: [P; 3] = [[10.8, 6.25], [10.8, 9.35], [10.8, 7.65]];
const AWAY: [P; 3] = [[17.2, 5.65], [17.2, 8.75], [17.2, 7.15]];
const SCREEN: [P; 3] = [[12.25, 4.85], [12.2, 10.3], [10.8, 7.5]];
const SUPPORT: [P; 3] = [[15.35, 10.1], [16.1, 4.65], [13.85, 4.8]];
const SIEGE: [P; 3] = [[19.85, 5.45], [20.05, 9.4], [22.25, 6.1]];
const OPEN: [P; 1] = [[21.429, 7.5]];
fn covered(o: &V, r: &V, p: &V) -> bool {
    list(&o["robots"]).iter().any(|m| {
        yes(&m["alive"])
            && !yes(&m["weak"])
            && m["slot"] != r["slot"]
            && list(&p["zones"])
                .iter()
                .any(|z| list(&o["zones"][z.as_str().unwrap()]["occupants"]).contains(&m["id"]))
    })
}
fn held(p: &V, team: &str) -> bool {
    p["controller"] == team && p["control"] == "full"
}
fn ready(m: &V) -> bool {
    yes(&m["alive"]) && !yes(&m["weak"]) && n(&m["hp"]) >= 0.29 * n(&m["max_hp"])
}
struct View<'a> {
    o: &'a V,
    r: &'a V,
    a: &'a V,
    rules: &'a V,
    t: f64,
    team: &'a str,
    other: &'a str,
    enemies: Vec<&'a V>,
    near: Vec<&'a V>,
}
impl View<'_> {
    fn fit(&self, r: &V) -> Option<TunnelFit> {
        tunnel_fit(r, &self.o["robot_models"][r["model_slot"].to_string()], self.rules)
    }

    fn infantry(&self) -> Vec<&V> {
        let mut infantry: Vec<_> = list(&self.o["robots"]).iter()
            .filter(|m| m["role"] == "infantry" && yes(&m["alive"]))
            .map(|m| (m, self.fit(m)))
            .filter(|(m, fit)| ready(m) || m.get("weak_until").is_some() && fit.is_some())
            .collect();
        let compare_fit = infantry.iter().any(|(m, _)| rm26(m));
        infantry.sort_by(|(a, left), (b, right)| {
            right.is_some().cmp(&left.is_some())
                .then_with(|| match (left, right) {
                    (Some(x), Some(y)) if compare_fit => x.seconds.total_cmp(&y.seconds)
                        .then_with(|| y.clearance.total_cmp(&x.clearance)),
                    _ => std::cmp::Ordering::Equal,
                })
                .then_with(|| a["slot"].as_u64().cmp(&b["slot"].as_u64()))
        });
        infantry.into_iter().map(|(m, _)| m).collect()
    }

    fn resupply(&self, state: &mut Ground, out: &mut V) -> bool {
        let (r, o, team, t) = (self.r, self.o, self.team, self.t);
        let economy = &o["teams"][team];
        let on = |key: String| list(&r["last_raw_zones"]).iter().any(|z| z == &key);
        let shop = ["base", "supply", "high_point"]
            .iter()
            .any(|z| on(format!("{team}_{z}")))
            || ["red_outpost", "blue_outpost"]
                .iter()
                .any(|&z| held(&o["positions"][z], team) && on(z.into()));
        let weak = yes(&r["weak"]);
        state.heal = weak && r.get("weak_until").is_none()
            || n(&r["hp"]) / n(&r["max_hp"]) < if state.heal { 0.78 } else { 0.29 };
        if weak || state.heal && !shop {
            return state.heal;
        }
        let ammo = n(&r["ammo"]);
        if r["role"] == "sentry" {
            let due = (t / n(&self.rules["sentry"]["supply_grant"]["interval_s"])).floor()
                > n(&r["supply_grants_taken"]);
            let home = &o["positions"][format!("{team}_outpost")];
            return state.heal
                || due && (ammo == 0. || ammo < 45. && (held(home, team) || covered(o, r, home)));
        }
        if ammo >= 30. || !list(&r["pending_ammo"]).is_empty() {
            state.refill_since = None;
            return state.heal;
        }
        let p = &self.rules["economy"]["ammo"]["17mm"];
        let cap = n(&p["team_purchase_cap"]);
        let left = cap - n(&economy["purchased_17"]);
        let batch = n(&p["local_batch"]);
        let remote = n(&p["remote_batch"]);
        let coins = n(&economy["resources"]);
        let remaining = n(&o["remaining"]);
        // Two opening loads, then release the balance gradually until the last minute.
        let reserve = (cap - 2. * remote) * ((remaining - 60.) / (t + remaining - 60.).max(1.)).clamp(0., 1.);
        // Never strand an empty seat behind the pacing reserve. Keep a local
        // refill for the other low infantry, even if it is still on the way.
        let partner = list(&o["robots"]).iter().find(|m|
            m["role"] == "infantry" && m["slot"] != r["slot"] && !yes(&m["red_card"])
            && n(&m["ammo"]) < 30. && list(&m["pending_ammo"]).is_empty());
        let share = if partner.is_some() { (left / (2. * batch)).floor() * batch } else { left };
        let available = (left - reserve).max(((30. - ammo) / batch).ceil() * batch).min(left)
            .min(if partner.is_some() { (left - 30.).max(share).max(batch) } else { left });
        if left < batch || coins < n(&p["local_cost"]) {
            state.refill_since = None;
            return state.heal;
        }
        if shop {
            state.refill_since = None;
            if available < batch { return state.heal; }
            if let Some(m) = partner {
                if (available.min(coins) < 2. * remote)
                    && (n(&m["slot"]) < n(&r["slot"])) == (o["tick"].as_u64().unwrap_or(0) % 4 == 0) {
                    return true;
                }
            }
            let load = if remaining < 30. { 40. } else { remote };
            let batches = (available.min(load - ammo) / batch)
                .floor()
                .min((coins / n(&p["local_cost"])).floor());
            if batches > 0. {
                out["buy_ammo"] = json!({"amount":(batches*batch) as u64,"remote":false});
            }
        } else if remaining > 10. && (remaining > 30. || ammo <= 8.) {
            let elapsed = t - *state.refill_since.get_or_insert(t);
            // Prefer the home shop. Remote delivery takes six seconds and costs 50% more.
            if elapsed >= 18. && ammo <= 8. && available >= remote
                && t - n(&r["last_damage_time"]).max(n(&r["last_shot_time"])) >= 6.
                && coins >= n(&p["remote_cost"]) + 150.
            {
                out["buy_ammo"] = json!({"amount":p["remote_batch"],"remote":true});
            } else {
                return true;
            }
        }
        state.heal
    }
    fn mission(&self, f: &mut Field, supply: bool) -> (&'static str, &'static [P]) {
        let (o, r, a, team, other, t) = (self.o, self.r, self.a, self.team, self.other, self.t);
        let pos = &o["positions"];
        let home = &pos[format!("{team}_outpost")];
        let away = &pos[format!("{other}_outpost")];
        let base = &pos[format!("{team}_base")];
        let open = yes(&o["bases"][other]["armor_open"]);
        let active = |p: &V| list(&p["active"]).iter().any(|x| x == other);
        let mut secure = held(home, team) && !active(home);
        let captured = away["controller"] == team;
        let sentry = r["role"] == "sentry";
        let mates = list(&o["robots"]);
        let guard = mates.iter().find(|m| ready(m) && m["role"] == "sentry");
        if held(home, team) && !secure && !sentry && f.tunnel.is_some() {
            if let Some(g) = guard {
                secure = dist(xy(g), zone(a, &format!("{team}_central"))) < 5.;
            }
        }
        let infantry = self.infantry();
        let point = infantry.is_empty() || infantry[0]["slot"] == r["slot"];
        let alone = infantry.len() < 2;
        let fortress = &self.rules["buffs"]["fortress"];
        if !supply && !sentry
            && n(&r["fortress_hold"]) > 0.
            && !open
            && t - n(&r["fortress_last_contact"]) <= n(&fortress["enemy_timer_retention_s"])
        {
            return ("open", &OPEN);
        }
        if supply {
            return (
                "recover",
                if sentry {
                    &[[2.1, 12.48]]
                } else {
                    &[[1.65, 13.45]]
                },
            );
        }
        if (active(base) || base["controller"] != team) && (sentry || !point || alone) {
            return ("base", &[[6.571, 7.5], [4.15, 6.], [4.15, 9.]]);
        }
        if !secure && (sentry || (!point || alone) && !covered(o, r, home)) {
            return ("recover_post", &HOME);
        }
        if sentry {
            if self.enemies.iter().any(|e| local(a, team, xy(e))[0] < 12.) {
                return ("intercept", &HOME);
            }
            if captured && covered(o, r, away) {
                if open && f.tunnel.is_some() {
                    return ("siege", &SIEGE);
                }
                return ("support", &SCREEN);
            }
            // Only leave the home screen if another robot is actually on the
            // friendly post and an ally has already reached the other one.
            if rm26(r) && f.tunnel.is_some() && covered(o, r, home)
                && list(&away["active"]).iter().any(|side| side == team)
            {
                return ("support", &SUPPORT);
            }
            return ("screen", &[HOME[0], HOME[1], HOME[2], SCREEN[0], SCREEN[1]]);
        }
        if captured && t >= n(&fortress["enemy_activation_after_s"]) && !open && (alone || !point) {
            return ("open", &OPEN);
        }
        if !secure && guard.is_none() && !covered(o, r, home) {
            return ("recover_post", &HOME);
        }
        if open && captured && (!point || covered(o, r, away)) {
            return ("siege", &SIEGE);
        }
        if point {
            return (if captured { "hold" } else { "capture" }, &AWAY);
        }
        let target = local(a, team, AWAY[2]);
        let lead = infantry[0];
        if !covered(o, r, away)
            && t > 22.
            && dist(xy(r), target) + 2.5 < dist(xy(lead), target)
            && (f.tunnel.is_none()
                || f.route(xy(r), target, None, false, None).0 + 2.5
                    < Field::new(a, lead, self.fit(lead))
                        .route(xy(lead), target, None, false, None)
                        .0)
        {
            return (if captured { "hold" } else { "capture" }, &AWAY);
        }
        if !secure
            && mates.iter().any(|m| {
                ready(m)
                    && m["role"] == "heavy"
                    && (n(&m["carried_units"]) > 0.
                        || list(&m["dual_cargo"]["hands"]).iter().any(|x| !x.is_null())
                        || m["unit_pickup"]["stage"] == "carrying")
            })
        {
            return ("escort", &SCREEN);
        }
        if secure && !captured && guard.is_some() && ready(r) && f.tunnel.is_some() {
            return ("flank", &SIEGE[..2]);
        }
        ("flank", &SUPPORT)
    }
}
#[derive(Default)]
pub(super) struct Ground {
    nav: Nav,
    defense: Defense,
    search: Search,
    heal: bool,
    refill_since: Option<f64>,
    goal: Option<P>,
    job: &'static str,
    sent: f64,
    arrived: Option<f64>,
    relief: Option<f64>,
    recent: Vec<P>,
}
impl Ground {
    pub fn available_for_rune(&self, t: f64) -> bool {
        !self.heal && !matches!(self.job,"recover"|"base"|"open")
            && (self.job == "rune" || self.nav.crossing.is_none() && !self.nav.committed(t))
    }

    fn objective(&mut self, v: &View, f: &mut Field, job: &'static str, points: &[P]) -> P {
        let (t, r, a, team) = (v.t, v.r, v.a, v.team);
        if let Some(g) = self.goal {
            if f.tunnel.is_some() && self.nav.crossing.is_some() {
                return g;
            }
            if self.job == "flank" && matches!(job, "capture" | "hold") && f.tunnel.is_some() {
                if t - *self.relief.get_or_insert(t) < 2. {
                    return g;
                }
            } else {
                self.relief = None;
            }
            if dist(xy(r), g) <= 0.45 {
                self.arrived.get_or_insert(t);
            }
            if self.job == job
                && (points.len() == 1
                    || t - self.arrived.unwrap_or(t)
                        < (if v.enemies.is_empty() { 4.8 } else { 2.6 })
                        && t - self.sent < 19.)
            {
                return g;
            }
            if !matches!(job, "recover" | "open" | "base" | "recover_post")
                && !matches!(self.job, "recover" | "open")
                && t - self.sent < 2.
            {
                return g;
            }
        }
        let graph = points.len() > 1 && f.tunnel.is_some();
        let mut goals: Vec<_> = points.iter().map(|&p| local(a, team, p)).collect();
        if graph && matches!(job, "flank" | "support" | "siege") {
            let id = format!("{}_trapezoid", v.other);
            if let Some(d) = list(&a["terrain"]).iter().find(|d| d["id"] == id) {
                goals.push(plus(xy(d), 0.5, [n(&d["w"]), n(&d["h"])]));
            }
        }
        let (_, g) = goals
            .into_iter()
            .enumerate()
            .map(|(i, p)| {
                let crowd: f64 = list(&v.o["robots"])
                    .iter()
                    .filter(|m| yes(&m["alive"]) && m["role"] != "aerial" && m["id"] != r["id"])
                    .map(|m| (2. - dist(p, xy(m))).max(0.))
                    .sum();
                let exposure = (v
                    .enemies
                    .iter()
                    .map(|e| dist(p, xy(e)))
                    .reduce(f64::min)
                    .unwrap_or(4.)
                    - 4.)
                    .abs();
                let repeat: f64 = self
                    .recent
                    .iter()
                    .enumerate()
                    .filter(|(_, q)| dist(p, **q) < 0.7)
                    .map(|(k, _)| (k + 1) as f64 * 3.)
                    .sum();
                let score = if graph {
                    let distance = f
                        .route(
                            xy(r),
                            p,
                            self.nav.avoid(t),
                            false,
                            Some((r, &v.near, false)),
                        )
                        .0;
                    (repeat / 3.).min(3.) + 3. * crowd + 0.4 * exposure + 0.32 * distance
                } else {
                    repeat + 3. * crowd + 0.4 * exposure + 0.18 * dist(xy(r), p) + 0.28 * i as f64
                };
                (score, p)
            })
            .min_by(|x, y| x.0.total_cmp(&y.0))
            .unwrap();
        self.job = job;
        self.goal = Some(g);
        self.sent = t;
        self.arrived = None;
        self.recent.push(g);
        if self.recent.len() > 3 {
            self.recent.remove(0);
        }
        g
    }
    pub fn decide(&mut self, f: &mut Field, o: &V, r: &V, a: &V, rules: &V, speed: f64, rune_goal: Option<P>) -> V {
        let t = n(&o["time"]);
        let team = o["team"].as_str().unwrap();
        let other = if team == "red" { "blue" } else { "red" };
        let mut out = json!({"move":[0.,0.],"aim":null,"pitch":0.04,"fire":false});
        if !yes(&r["alive"]) || yes(&r["red_card"]) {
            *self = Self::default();
            let cost = (t / 60.).ceil() * 80. + n(&r["level"]) * 20.;
            let economy = &o["teams"][team];
            let p = &rules["economy"]["ammo"]["17mm"];
            let fast = n(&o["bases"][team]["hp"]) < n(&rules["respawn"]["fast_when_base_hp_below"])
                || list(&r["last_raw_zones"]).contains(&json!(format!("{team}_supply")));
            let rate = if fast { n(&rules["respawn"]["fast_progress_per_s"]) } else { 1. };
            let wait = (n(&r["respawn_required"]) - n(&r["respawn_progress"])) / rate;
            let infantry = r["role"] == "infantry";
            let useful = n(&r["ammo"]) >= 10. || !list(&r["pending_ammo"]).is_empty()
                || n(&economy["purchased_17"]) + n(&p["remote_batch"]) <= n(&p["team_purchase_cap"]);
            out["revive"] = json!(
                !yes(&r["red_card"])
                    && rmuc_sim::paid_revive_ready(t, n(&r["death_time"]))
                    && if infantry {
                        useful && wait > 15. && n(&o["remaining"]) > 12.
                            && (r["instant_revives"] == 0 || n(&o["remaining"]) < 60.)
                            && n(&economy["resources"]) >= cost + 2. * n(&p["remote_cost"])
                    } else {
                        t < 330. && n(&economy["resources"]) >= cost + 200.
                    }
            );
            return out;
        }
        if o["tick"] == 0 && r["role"] == "infantry" {
            out["profile"] = json!({"chassis":r["chassis_profile"],"weapon":r["weapon_profile"]});
        }
        let mut near: Vec<_> = list(&o["robots"]).iter().collect();
        let visible = list(&o["vision"][r["slot"].to_string()]["enemies"]);
        let mut enemies = vec![];
        for e in list(&o["enemies"]) {
            if yes(&r["transform_allowed"]) {
                if !visible.contains(&e["id"]) {
                    continue;
                }
                near.push(e);
            }
            if e["role"] != "aerial"
                && yes(&e["alive"])
                && yes(&e["targetable"])
                && !yes(&e["invulnerable"])
            {
                enemies.push(e);
            }
        }
        let v = View {
            o,
            r,
            a,
            rules,
            t,
            team,
            other,
            enemies,
            near,
        };
        let supply = v.resupply(self, &mut out);
        let (job, points) = v.mission(f, supply);
        let goal = if let Some(p) = rune_goal.filter(|_| !matches!(job,"recover"|"base"|"open")) {
            self.job = "rune";
            self.goal = None;
            // A deliberate stop must not accumulate time in Nav's stuck detector.
            if dist(xy(r), p) <= 0.30 {
                self.nav = Nav::default();
                self.search = Search::default();
            }
            p
        } else {
            self.objective(&v, f, job, points)
        };
        if v.enemies.is_empty() && (r["role"] == "infantry" && t < 1.2
            || r["slot"] == 4
                && t < 3.
                && list(&o["robots"]).iter().any(|m| {
                    m["role"] == "heavy"
                        && dist(xy(m), xy(r)) < 1.6
                        && local(a, team, xy(m))[1] < 9.55
                }))
        {
            self.defense.spin(o, r, false, &mut out);
            return out;
        }
        let motion = self.nav.drive(f, r, goal, t, &v.near);
        out.as_object_mut()
            .unwrap()
            .extend(motion.as_object().unwrap().clone());
        if transit_controls(r, t, &mut out) {
            self.search = Search::default();
            return out;
        }
        let firing = weapon::track(o, r, &v.enemies, goal, &mut out, speed, other,
            n(&rules["economy"]["ammo"]["17mm"]["team_purchase_cap"]));
        let free = self.nav.crossing.is_none() && !self.nav.committed(t) && !yes(&out["transform"])
            && n(&r["transform_progress"]) <= 1e-8 && !yes(&r["self_righting"])
            && !yes(&r["tipped"]) && !yes(&r["weak"]);
        if free && !firing && r["role"] == "sentry" {
            self.search.sweep(r, t, &mut out);
        } else {
            self.search = Search::default();
        }
        if free {
            let fighting = !supply && v.enemies.iter().any(|e| dist(xy(r), xy(e)) <= 9.5);
            if fighting && self.defense.separate(f, r, &v.enemies, t, &mut out) {
                self.nav = Nav::default();
            } else if fighting && r["model_slot"] == 2774 {
                defense::weave(f, r, t, &mut out);
            } else if !fighting {
                self.defense.end_duel();
            }
            self.defense.spin(o, r, fighting, &mut out);
        }
        if r["role"] == "sentry" && t >= n(&r["posture_ready_at"]) {
            let hp = n(&r["hp"]);
            let max = n(&r["max_hp"]);
            let posture = if self.nav.crossing.is_some() || dist(xy(r), goal) > 4. {
                "move"
            } else if t - n(&r["last_damage_time"]) < 2. && hp < 0.5 * max {
                "defense"
            } else if firing {
                "attack"
            } else {
                "move"
            };
            let enhanced = posture == "defense" && hp < 0.3 * max;
            if r["posture"] != posture || yes(&r["posture_enhanced"]) != enhanced {
                out["posture"] = json!(posture);
                out["posture_enhanced"] = json!(enhanced);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn point_infantry_uses_fold_time_then_clearance_in_a_mixed_roster() {
        let config = rmuc_sim::config();
        for (third, fourth, point) in [
            (2736,2737,4), (2738,2737,3), (2737,2738,4), (305,2736,4),
            (2736,2736,3), (2733,2734,3),
        ] {
            let robot = |slot: u32, model: u32| json!({"model_slot":model,"slot":slot,"role":"infantry",
                "alive":true,"hp":200,"max_hp":200,
                "transform_allowed":config.robot_designs[&model.to_string()]["transform_allowed"]});
            let mut o = json!({"robots":[robot(3,third),robot(4,fourth)],"robot_models":{}});
            for model in [third, fourth] {
                o["robot_models"][model.to_string()] = config.robot_designs[&model.to_string()].clone();
            }
            let v = View { o:&o, r:&o["robots"][0], a:&V::Null, rules:&config.rulebook_2027,
                t:0., team:"red", other:"blue", enemies:vec![], near:vec![] };
            assert_eq!(v.infantry()[0]["slot"], point, "{third}/{fourth}");
        }
    }
}
