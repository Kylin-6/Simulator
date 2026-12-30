//! Team orders for the 2027 university match. State belongs to one scheduler,
//! never to a replay or to a player's projected frame.
use super::{Engine, Robot};
use serde::Serialize;
use std::collections::BTreeMap;

type P = [f64; 2];
// Positions are in the team's attacking direction. Look points are world coordinates.
const HOME: &[P] = &[[10.8, 6.25], [10.8, 9.35], [10.8, 7.65]];
const AWAY: &[P] = &[[17.2, 5.65], [17.2, 8.75], [17.2, 7.15]];
const SCREEN: &[P] = &[[12.25, 4.85], [12.2, 10.3], [10.8, 7.5]];
const SUPPORT: &[P] = &[[15.35, 10.1], [16.1, 4.65], [13.85, 4.8]];
const SIEGE: &[P] = &[[19.85, 5.45], [20.05, 9.4], [22.25, 6.1]];
// The three spawn coordinates lie inside the home base card (table 5-21).
const BASE: &[P] = &[[3.85, 7.5], [3.2, 6.15], [3.2, 8.85]];
const FORTRESS: P = [6.571, 7.5];
const OPEN: &[P] = &[[21.429, 7.5]];
const LANE_0: &[P] = &[SCREEN[0], SUPPORT[2]];
const LANE_1: &[P] = &[SUPPORT[1], SIEGE[0]];
const LANE_2: &[P] = &[SCREEN[1], SUPPORT[0]];
const LANE_3: &[P] = &[SUPPORT[0], SIEGE[1]];
const MEMORY: f64 = 4.5;

#[derive(Serialize, Debug)]
pub struct Order {
    pub job: &'static str,
    pub points: &'static [P],
    pub focus: Option<String>,
    pub watch: Option<P>,
    pub visible: Vec<String>,
}
#[derive(Default)]
pub struct Commander {
    sides: [Side; 2],
    pub orders: BTreeMap<String, Order>,
}
#[derive(Default)]
struct Side {
    visible: BTreeMap<u32, Vec<String>>,
    tracks: BTreeMap<String, Track>,
    focus: Option<String>,
    lead: Option<u32>,
    wing: Option<(u32, bool, f64)>,
}
struct Track {
    p: P,
    v: P,
    seen: f64,
    hp: f64,
}
fn pos(r: &Robot) -> P {
    [r.x, r.y]
}
fn distance(a: P, b: P) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}
impl Track {
    fn predict(&self, t: f64) -> P {
        // Cap both time and displacement. A lost target cannot coast through
        // half the court, and stale velocity gradually loses its influence.
        let age = t - self.seen;
        let dt = (age + 1.1)
            .min(1.8)
            .min(3. / self.v[0].hypot(self.v[1]).max(0.01))
            * (1. - age / MEMORY).clamp(0., 1.);
        [self.p[0] + self.v[0] * dt, self.p[1] + self.v[1] * dt]
    }
}
impl Commander {
    pub fn plan(
        &mut self,
        e: &Engine,
        available: impl Fn(&Robot) -> bool,
        reserved: impl Fn(&Robot) -> bool,
    ) {
        self.orders.clear();
        if e.is_rmul() || e.season != 2027 {
            return;
        }
        for (side, (team, other)) in self
            .sides
            .iter_mut()
            .zip([("red", "blue"), ("blue", "red")])
        {
            let friends: Vec<_> = e.robots.iter().filter(|r| r.team == team).collect();
            let mut bots: Vec<_> = friends
                .iter()
                .copied()
                .filter(|r| r.role != "aerial" && available(r))
                .collect();
            side.observe(e, &friends, other);
            bots.sort_by_key(|r| r.slot);
            side.dispatch(e, team, other, &bots, &mut self.orders, &reserved);
        }
    }
}
impl Side {
    fn observe(&mut self, e: &Engine, friends: &[&Robot], other: &str) {
        let t = e.time();
        self.visible.clear();
        self.tracks.retain(|_, m| t - m.seen < MEMORY);
        for r in e
            .robots
            .iter()
            .filter(|r| r.team == other && r.role != "aerial")
        {
            // The same camera eligibility, aperture, range and occlusion as observation().
            let mut seen = false;
            for a in friends
                .iter()
                .filter(|a| e.camera_available(a) && e.visible(a, r))
            {
                self.visible.entry(a.slot).or_default().push(r.id.clone());
                seen = true;
            }
            if !seen {
                continue;
            }
            if !r.alive || r.invulnerable {
                self.tracks.remove(&r.id);
                continue;
            }
            let mut v = [r.vx, r.vy];
            if let Some(old) = self.tracks.get(&r.id).filter(|m| t - m.seen < 0.5) {
                for (x, last) in v.iter_mut().zip(old.v) {
                    *x = 0.65 * last + 0.35 * *x;
                }
            }
            self.tracks.insert(
                r.id.clone(),
                Track {
                    p: pos(r),
                    v,
                    seen: t,
                    hp: r.hp / r.max_hp,
                },
            );
        }
    }

    fn dispatch(
        &mut self,
        e: &Engine,
        team: &str,
        other: &str,
        bots: &[&Robot],
        orders: &mut BTreeMap<String, Order>,
        reserved: &impl Fn(&Robot) -> bool,
    ) {
        let t = e.time();
        let local = |p: P| {
            if team == "red" {
                p
            } else {
                [e.court.width - p[0], e.court.height - p[1]]
            }
        };
        let home = &e.positions[&format!("{team}_outpost")];
        let away = &e.positions[&format!("{other}_outpost")];
        let base = &e.positions[&format!("{team}_base")];
        let on = |r: &Robot, zones: &[String]| {
            zones.iter().any(|z| e.zones[z].occupants.contains(&r.id))
        };
        let secure = home.controller == team
            && home.control == "full"
            && !home.active.iter().any(|s| s == other);
        let captured = away.controller == team;
        let open = e.bases[other].armor_open;
        let mode = e.uc_tactics.get(team).map(String::as_str).unwrap_or("auto");
        let danger = base.controller != team || base.active.iter().any(|s| s == other);
        let ready = |r: &Robot| {
            r.alive
                && !r.red_card
                && !r.weak
                && !r.tipped
                && !reserved(r)
                && r.hp >= 0.29 * r.max_hp
                && r.ammo > 0
        };
        let home_point = local(HOME[2]);
        let away_point = local(AWAY[2]);
        // Project the next contested card, including a bypass into the fortress.
        // Require inward movement for early warnings outside the card itself.
        let closing = |m: &Track, goal: P, radius: f64| {
            let current = distance(m.p, goal);
            let future = distance(m.predict(t), goal);
            t - m.seen < 2. && (current < radius || future < radius + 1. && future + 0.65 < current)
        };
        let attackers = self
            .tracks
            .values()
            .filter(|m| closing(m, home_point, 3.))
            .count();
        let incoming = attackers > 0;
        let bypass = self
            .tracks
            .values()
            .any(|m| closing(m, local(FORTRESS), 2.3));
        let score = |id: &str, m: &Track| {
            let p = m.predict(t);
            let proximity = bots
                .iter()
                .filter(|r| ready(r))
                .map(|r| distance(pos(r), p))
                .fold(12., f64::min);
            let key = if danger || bypass {
                local(if danger { BASE[0] } else { FORTRESS })
            } else if mode == "push" {
                away_point
            } else {
                home_point
            };
            proximity * 0.6 + distance(p, key) * 0.45 + m.hp * 2. + (t - m.seen) * 2.
                - if self.focus.as_deref() == Some(id) {
                    1.4
                } else {
                    0.
                }
        };
        let target = self
            .tracks
            .iter()
            .min_by(|(a, x), (b, y)| score(a, x).total_cmp(&score(b, y)));
        self.focus = target.map(|(id, _)| id.clone());
        let watch = target.map(|(_, m)| {
            let [x, y] = m.predict(t);
            [x.clamp(0., e.court.width), y.clamp(0., e.court.height)]
        });
        let fortress = &e.rules["buffs"]["fortress"];
        let opening = |r: &Robot| {
            r.role == "infantry"
                && r.fortress_hold > 0.
                && !open
                && t - r.fortress_last_contact
                    <= fortress["enemy_timer_retention_s"].as_f64().unwrap()
        };
        let mut ground: Vec<_> = bots
            .iter()
            .copied()
            .filter(|r| r.alive && !r.red_card && r.role != "heavy" && !opening(r) && !reserved(r))
            .collect();
        // Prefer an armed sentry. A depleted or absent guard hands over to
        // the closest fit seat, with a bias for a robot already on the card.
        let guard_score = |r: &Robot| {
            distance(pos(r), home_point) + if ready(r) { 0. } else { 20. }
                - if r.role == "sentry" { 9. } else { 0. }
                - if on(r, &home.zones) { 3. } else { 0. }
        };
        let guard = ground
            .iter()
            .copied()
            .min_by(|a, b| guard_score(a).total_cmp(&guard_score(b)))
            .filter(|r| r.role == "sentry" || danger || !secure || incoming || mode == "guard");
        ground.retain(|r| Some(r.slot) != guard.map(|g| g.slot));
        let mut infantry: Vec<_> = ground
            .iter()
            .copied()
            .filter(|r| r.role == "infantry")
            .collect();
        let fit = |r: &Robot| {
            tunnel_fit(
                r.transform_allowed,
                &e.robot_models[&r.design_slot().to_string()],
                &e.rules,
            )
        };
        let mixed = infantry
            .iter()
            .any(|r| matches!(r.design_slot(), 2736 | 2737 | 2738));
        let rank = |r: &Robot| {
            let d = distance(pos(r), away_point);
            let cost = if t < 22. { 0. } else { d };
            cost + if ready(r) { 0. } else { 20. }
                - if on(r, &away.zones) { 6. } else { 0. }
                - if self.lead == Some(r.slot) { 2.5 } else { 0. }
        };
        infantry.sort_by(|a, b| {
            rank(a)
                .total_cmp(&rank(b))
                .then_with(|| compare_fit(fit(a), fit(b), mixed))
                .then(a.slot.cmp(&b.slot))
        });
        self.lead = infantry.first().map(|r| r.slot);
        // Do not recall two infantry to replace one depleted guard. If the
        // guard left for the rune, the remaining point robot can still advance.
        let covered = bots.iter().any(|r| ready(r) && on(r, &home.zones));
        let relief = !secure && !covered
            || incoming && guard.is_some_and(|g| g.hp < 0.43 * g.max_hp || g.ammo < 15)
            || attackers >= 2 && !captured;
        // Require one specific, ready wing and one different front robot.
        // A second infantry may be at the rune or reloading. Counting ready
        // teammates alone used to send both infantry down the same lane.
        let pinch = target.and_then(|(_, m)| {
            if t - m.seen >= 2. || matches!(mode, "guard" | "push") || danger || bypass {
                return None;
            }
            let p = local(m.predict(t));
            let in_range = |r: &Robot| {
                ready(r) && distance(pos(r), m.p) < if mode == "pincer" { 12. } else { 8.5 }
            };
            let point = infantry.first().copied();
            let wing = infantry.iter().copied().find(|r| {
                in_range(r)
                    && (Some(r.slot) != self.lead
                        || mode == "pincer"
                            && !captured
                            && infantry.len() == 1
                            && guard.is_some_and(in_range))
            })?;
            let front = if p[0] < 14. {
                [guard, point]
            } else {
                [point, guard]
            };
            let anchor = front
                .into_iter()
                .flatten()
                .find(|a| a.slot != wing.slot && in_range(a))
                .or_else(|| {
                    bots.iter().copied().find(|a| {
                        a.role == "heavy"
                            && matches!(a.launcher.as_str(), "installed" | "fitted")
                            && in_range(a)
                    })
                })?;
            Some((wing.slot, anchor, p))
        });
        let cargo = e.robots.iter().any(|r| {
            r.team == team
                && r.role == "heavy"
                && r.alive
                && (r.carried_units > 0 || r.gripper_unit())
        });
        for &r in bots {
            let lead = Some(r.slot) == self.lead;
            let (job, points) = if r.role == "heavy" {
                if danger || bypass {
                    ("base", if danger { BASE } else { std::slice::from_ref(&FORTRESS) })
                } else if mode == "guard" || home.controller != team {
                    ("recover_post", &[[12., 9.6], [10.8, 6.3]][..])
                } else if mode == "push" || captured || away.control != "full" {
                    ("push", &[[16., 5.2], [17.1, 8.8], [15.4, 10.]][..])
                } else {
                    ("support", &[[14.9, 5.], [12.3, 4.8], [15.4, 10.]][..])
                }
            } else if danger && (!lead || ground.len() < 2) {
                ("base", BASE)
            } else if bypass && !lead && !guard.is_some_and(|g| g.slot == r.slot) {
                ("base", std::slice::from_ref(&FORTRESS))
            } else if opening(r) {
                ("open", OPEN)
            } else if guard.is_some_and(|g| g.slot == r.slot) {
                if !secure {
                    ("recover_post", HOME)
                } else if incoming {
                    ("intercept", HOME)
                } else {
                    ("screen", HOME)
                }
            } else if r.role == "sentry" && !ready(r) {
                ("screen", HOME)
            } else if !lead && (mode == "guard" || relief && mode == "auto") {
                ("relieve", HOME)
            } else if captured
                && !reserved(r)
                && !open
                && r.role == "infantry"
                && (!lead || infantry.len() == 1)
                && t >= fortress["enemy_activation_after_s"].as_f64().unwrap()
            {
                ("open", OPEN)
            } else if captured && open && !lead {
                ("siege", SIEGE)
            } else if !lead && mode == "push" {
                ("push", AWAY)
            } else if lead && !pinch.is_some_and(|(slot, _, _)| slot == r.slot) {
                (if captured { "hold" } else { "capture" }, AWAY)
            } else if let Some((_, anchor, p)) = pinch.filter(|(slot, _, _)| *slot == r.slot) {
                // Keep the front robot on task and lock only its partner's lane.
                let low = match self.wing {
                    Some((slot, low, until)) if slot == r.slot && until > t => low,
                    _ => {
                        let low = local(pos(anchor))[1] >= p[1];
                        self.wing = Some((r.slot, low, t + 4.));
                        low
                    }
                };
                match (low, p[0] < 14.) {
                    (true, true) => ("pin_low", LANE_0),
                    (true, false) => ("pin_low", LANE_1),
                    (false, true) => ("pin_high", LANE_2),
                    (false, false) => ("pin_high", LANE_3),
                }
            } else if incoming && mode != "push" && !covered {
                ("intercept", SCREEN)
            } else if !secure && cargo {
                ("escort", SCREEN)
            } else if !captured
                && secure
                && infantry.len() > 1
                && t > 22.
                && infantry
                    .first()
                    .is_some_and(|a| distance(pos(a), away_point) > 6.)
            {
                ("push", AWAY)
            } else if secure && !captured && fit(r).is_some() {
                ("flank", &SIEGE[..2])
            } else {
                ("flank", SUPPORT)
            };
            orders.insert(
                r.id.clone(),
                Order {
                    job,
                    points,
                    focus: self.focus.clone(),
                    watch,
                    visible: self.visible.remove(&r.slot).unwrap_or_default(),
                },
            );
        }
    }
}

fn compare_fit(a: Option<TunnelFit>, b: Option<TunnelFit>, mixed: bool) -> std::cmp::Ordering {
    b.is_some().cmp(&a.is_some()).then_with(|| match (a, b) {
        (Some(x), Some(y)) if mixed => x
            .seconds
            .total_cmp(&y.seconds)
            .then_with(|| y.clearance.total_cmp(&x.clearance)),
        _ => std::cmp::Ordering::Equal,
    })
}
// The rules describe a range of lintel heights. Plan for the lowest one,
// using the width with the chassis aligned, including the side armour.
#[derive(Clone, Copy, Debug)]
pub struct TunnelFit {
    pub seconds: f64,
    pub clearance: f64,
    pub passage: f64,
    pub width: f64,
    pub length: f64,
}
pub fn tunnel_fit(
    allowed: bool,
    model: &serde_json::Value,
    rules: &serde_json::Value,
) -> Option<TunnelFit> {
    if !allowed || model["transform_allowed"] != true || model["capabilities"]["tunnel"] != true {
        return None;
    }
    let geometry = &rules["terrain_geometry"];
    let positive = |v: &serde_json::Value| v.as_f64().filter(|n| n.is_finite() && *n > 0.);
    let mut heights = geometry["tunnel_clearance_m"].as_array()?.iter();
    let mut roof = positive(heights.next()?)?;
    for h in heights {
        roof = roof.min(positive(h)?);
    }
    let passage = positive(&geometry["tunnel_passage_m"])?;
    let width = positive(&model["extended_m"][1])?;
    let length = positive(&model["extended_m"][0])?;
    let seconds = positive(&model["transform_time_s"])?;
    let clearance = roof - positive(&model["folded_height_m"])?;
    (clearance >= 0. && width <= passage).then_some(TunnelFit {
        seconds,
        clearance,
        passage,
        width,
        length,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn court() -> Engine {
        let mut e = Engine::new_with_terrain(42, 420., "rmuc2027", None, None, true).unwrap();
        for r in &mut e.robots {
            r.ammo = 100;
        }
        e
    }
    #[test]
    fn only_camera_contacts_are_remembered_and_they_expire() {
        let mut e = court();
        e.apply_training_scenario(&serde_json::json!({"robots":{
            "red-3":{"x":4.9,"y":5.75,"heading":0.},
            "blue-3":{"x":6.5,"y":5.75,"heading":3.14}
        }}))
        .unwrap();
        for r in &mut e.robots {
            if r.id != "red-3" {
                r.fpv_blocked_until = 10.;
            }
            if r.id == "blue-3" {
                r.vx = 2.;
            }
        }
        let mut c = Commander::default();
        c.plan(&e, |_| true, |_| false);
        assert!(c.orders["red-3"].visible.iter().any(|id| id == "blue-3"));
        assert!(c.orders["red-4"].visible.is_empty());
        assert_eq!(c.orders["red-4"].focus.as_deref(), Some("blue-3"));
        assert!(c.orders["red-4"].watch.unwrap()[0] > 6.5);
        assert!(c.orders["blue-4"].focus.is_none());
        for r in &mut e.robots {
            r.fpv_blocked_until = 10.;
            if r.id == "blue-3" {
                r.x = 22.;
                r.alive = false;
            }
        }
        e.tick = 20;
        c.plan(&e, |_| true, |_| false);
        assert!(c.orders["red-3"].visible.is_empty());
        assert!(c.orders["red-4"].watch.unwrap()[0] < 10.);
        e.tick = 90;
        c.plan(&e, |_| true, |_| false);
        assert!(c.orders["red-4"].watch.is_none());
    }

    #[test]
    fn a_wing_flanks_opposite_the_guard_and_yields_to_relief() {
        for team in ["red", "blue"] {
            let other = if team == "red" { "blue" } else { "red" };
            let mut e = court();
            let local = |p: P| {
                if team == "red" {
                    p
                } else {
                    [e.court.width - p[0], e.court.height - p[1]]
                }
            };
            for r in e.robots.iter_mut().filter(|r| r.team == team) {
                [r.x, r.y] = local(match r.slot {
                    7 => HOME[1],
                    3 => AWAY[1],
                    _ => SCREEN[0],
                });
                r.weak = false;
                r.tipped = false;
            }
            let mut side = Side::default();
            side.tracks.insert(
                format!("{other}-3"),
                Track {
                    p: local([13., 7.5]),
                    v: [0., 0.],
                    hp: 0.6,
                    seen: 0.,
                },
            );
            let mut orders = BTreeMap::new();
            let bots = || {
                e.robots
                    .iter()
                    .filter(|r| r.team == team && r.role != "aerial")
                    .collect::<Vec<_>>()
            };
            side.dispatch(&e, team, other, &bots(), &mut orders, &|_| false);
            let flank = orders
                .values()
                .find(|o| o.job == "pin_low")
                .expect("wing opposite high guard");
            assert!(flank.points.iter().all(|p| p[1] < 7.5));
            assert!(orders
                .values()
                .any(|o| o.job == "capture" && o.focus == flank.focus));
            side.dispatch(&e, team, other, &bots(), &mut orders, &|r| r.slot == 7);
            assert!(orders
                .values()
                .all(|o| o.job != "pin_low" && o.job != "pin_high"));
            assert!(orders
                .iter()
                .any(|(id, o)| id != &format!("{team}-7") && o.job == "intercept"));
            e.uc_tactics.insert(team.into(), "pincer".into());
            let robots: Vec<_> = e
                .robots
                .iter()
                .filter(|r| r.team == team && r.role != "aerial")
                .collect();
            for busy in [3, 4] {
                side.dispatch(&e, team, other, &robots, &mut orders, &|r| r.slot == busy);
                let wings: Vec<_> = orders
                    .iter()
                    .filter(|(_, o)| matches!(o.job, "pin_low" | "pin_high"))
                    .collect();
                assert_eq!(wings.len(), 1);
                assert_eq!(wings[0].0, &format!("{team}-{}", 7 - busy));
                assert_eq!(wings[0].1.job, "pin_low");
            }
            side.dispatch(&e, team, other, &robots, &mut orders, &|r| r.slot != 3);
            assert!(orders
                .values()
                .all(|o| !matches!(o.job, "pin_low" | "pin_high")));
        }
    }

    #[test]
    fn only_the_command_seat_changes_its_team_plan() {
        let mut e = court();
        let send = |e: &mut Engine, slot: u32, mode: &str, id: &str| {
            e.advance(
                &serde_json::json!({"red":{},"blue":{},"commander":[{"team":"red","request_id":id,
                "slot":slot,"action":{"tactic":mode}}]}),
            );
        };
        send(&mut e, 7, "push", "sentry");
        send(&mut e, 6, "invalid", "unknown");
        assert!(e.uc_tactics.is_empty());
        send(&mut e, 6, "guard", "one");
        send(&mut e, 6, "push", "one");
        assert_eq!(e.uc_tactics["red"], "guard");
        assert!(!e.uc_tactics.contains_key("blue"));
        let mut c = Commander::default();
        c.plan(&e, |r| r.team == "red", |_| false);
        assert!(c.orders.values().any(|o| o.job == "relieve"));
        send(&mut e, 6, "push", "two");
        c.plan(&e, |r| r.team == "red", |_| false);
        assert!(c.orders.values().any(|o| o.job == "push"));
        c.plan(&e, |r| r.id == "red-4", |_| false);
        assert_eq!(c.orders.len(), 1);
        assert!(c.orders.contains_key("red-4"));
    }

    #[test]
    fn point_infantry_uses_fold_time_then_clearance_in_a_mixed_roster() {
        use crate::Deployment;
        for (third, fourth, point) in [
            // Both take 0.8 s. The 2736 now has the lower folded roof.
            (2736, 2737, 3),
            (2737, 2736, 4),
            (2738, 2737, 3),
            (2737, 2738, 4),
            (305, 2736, 4),
            (2736, 2736, 3),
            (2733, 2734, 3),
        ] {
            let teams = ["red", "blue"].map(|team| {
                (
                    team.to_owned(),
                    vec![
                        Deployment {
                            slot: 3,
                            model: third,
                        },
                        Deployment {
                            slot: 4,
                            model: fourth,
                        },
                    ],
                )
            });
            let mut e =
                Engine::new_with_terrain(42, 420., "rmuc2027", Some(teams.into()), None, true)
                    .unwrap();
            for r in &mut e.robots {
                r.ammo = 100;
            }
            let mut c = Commander::default();
            c.plan(&e, |_| true, |_| false);
            for team in ["red", "blue"] {
                assert_eq!(
                    c.orders[&format!("{team}-{point}")].job,
                    "capture",
                    "{third}/{fourth}"
                );
            }
        }
    }
}
