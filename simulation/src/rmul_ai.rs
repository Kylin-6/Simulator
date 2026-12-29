//! Small-court policy. These are tactical choices, independent of referee state changes.
//! Never use a team mate's camera to select the automatic sentry's target.
use super::*;
use std::f64::consts::{PI, TAU};

type Point = [f64; 2];

fn separation(a: Point, b: Point) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}

fn wrap(a: f64) -> f64 {
    (a + PI).rem_euclid(TAU) - PI
}

impl Engine {
    /// Per-seat driver shared by native matches, recorded actions and offline training.
    pub fn league_action(&self, team: &str, slot: u32) -> Value {
        let Some(r) = self.robots.iter().find(|r| r.team == team && r.slot == slot)
            .filter(|r| self.court.name == RMUL_MAP && r.alive && !r.red_card && !r.rmul_offline())
        else { return json!({}) };
        let court = &self.court;
        let local = |[x, y]: Point| if team == "red" { [x, y] } else { [court.width - x, court.height - y] };
        let here = local([r.x, r.y]);
        let [x, y] = here;
        let zone = |id: &str| {
            let z = court.zones.iter().find(|z| z.id == id).expect("RMUL card");
            [z.x, z.y]
        };
        // Plan in red-side coordinates, then rotate both velocity and aim into world space.
        let deck = court.terrain.iter().find(|t| t.id == "red_deck").expect("RMUL highland");
        let [cx, cy] = zone("central");
        let home = zone("red_supply");
        let bench = court.spawn_points["red"]["1"];
        let highland = zone("red_highland");
        let heavy = slot == 1;
        let sentry = slot == 7;
        let mounting = heavy && !matches!(r.launcher.as_str(), "fitted" | "installed");
        let supply = r.zone_contacts.contains_key(&format!("{team}_supply"));
        let funds = self.teams[team].resources;
        let mut action = json!({"brake":true, "fire":false});
        if supply && !sentry && funds >= 10. && r.ammo < if heavy { 2 } else { 20 } {
            // Leave half of a fresh 200-coin grant for a team mate who is still at home.
            let units = ((funds / 10.).floor() as u32).min(10);
            action["buy_ammo"] = json!({"amount": if heavy { units } else { units * 10 }});
        }
        if mounting && separation(here, bench) < 0.16 {
            action["install_launcher"] = json!(true);
            action["move"] = json!([0., 0.]);
            return action;
        }
        let heal = r.hp < r.max_hp * if supply { 0.85 } else { 0.24 };
        let refill = !sentry && r.ammo == 0 && (funds >= 10. || self.tick <= 21);
        let retreat = r.weak || heal || refill || mounting;
        let climb = r.step_climb_m >= deck.elevation - 1e-5;
        let guard = climb && (sentry || (!heavy && !self.robots.iter().any(|a|
            a.team == team && a.slot == 7 && a.alive && !a.weak && a.step_climb_m >= deck.elevation)));
        let objective = if mounting { bench }
            else if retreat { [home[0] + if heavy { -0.32 } else { 0.38 }, home[1] + 0.4] }
            else if guard { highland }
            else if heavy { [cx - 0.9, cy + 0.28] }
            else if sentry { [cx + 0.64, cy + 0.98] }
            else { [cx - 0.26, cy + 0.92] };
        // Both ends of the ground route clear the vertical 200 mm riser. The
        // highland approach is perpendicular to its edge so both tracks engage.
        let margin = r.chassis_size_m[0].hypot(r.chassis_size_m[1]) / 2. + 0.16;
        let near = deck.x - margin;
        let far = deck.x + deck.w + margin;
        let lane = deck.y + deck.h + margin;
        let mut target = objective;
        // A team mate can push the guard past the staging point before it
        // reaches the card's lane. Back away from the riser to line up again.
        let approach_end = if sentry { deck.x } else { near + 0.12 };
        let approaching = guard && !retreat && x < approach_end;
        let on_deck = x > deck.x && x < deck.x + deck.w && y <= deck.y + deck.h;
        if retreat && on_deck {
            target = [near, highland[1]];
        } else if retreat && x > near + 0.12 {
            target = if x > deck.x + deck.w && y < lane - 0.18 { [far, lane] } else { [near, lane] };
        } else if approaching && (y - highland[1]).abs() > 0.16 {
            target = [near, highland[1]];
        } else if !guard && !retreat && x < far - 0.12 {
            target = if x < deck.x && y < lane - 0.15 { [near, lane] } else { [far, lane] };
        }
        let goal = local(target);
        let d = separation(here, target);
        let mut motion = [(goal[0] - r.x) - 0.21 * r.vx, (goal[1] - r.y) - 0.21 * r.vy];
        let norm = motion[0].hypot(motion[1]).max(0.01);
        let throttle = (d * 1.15).min(if guard && !retreat { 0.58 } else { 0.78 });
        for v in &mut motion { *v *= throttle / norm; }
        if d < 0.09 { motion = [0., 0.]; }
        for a in self.robots.iter().filter(|a| a.team == team && a.slot != slot && !a.red_card) {
            let gap = (r.x - a.x).hypot(r.y - a.y).max(0.01);
            if gap < 0.83 && d > 0.14 {
                let weight = (0.83 - gap) * 2.1 / gap;
                motion[0] += (r.x - a.x) * weight;
                motion[1] += (r.y - a.y) * weight;
            }
        }
        action["move"] = json!(motion);
        if approaching && sentry {
            // Strafe with both front tracks facing the lip.
            action["heading"] = json!(if team == "red" { 0. } else { PI });
        } else if d > 0.14 {
            action["heading"] = json!((goal[1] - r.y).atan2(goal[0] - r.x));
        }
        if guard && !retreat && (y - highland[1]).abs() < 0.5 && x < highland[0] {
            action["climb"] = json!(1.);
        }
        let aim_at = local(if guard { [cx, cy] } else { [cx + 1.2, cy - 0.65] });
        action["aim"] = json!((aim_at[1] - r.y).atan2(aim_at[0] - r.x));
        if r.weak || r.ammo == 0 || mounting { return action; }
        let foe = self.robots.iter().filter(|a| a.team != team && a.alive && !a.invulnerable
            && !a.red_card && self.visible(r, a))
            .min_by(|a, b| dist(a.x,a.y,r.x,r.y).total_cmp(&dist(b.x,b.y,r.x,r.y)));
        if let Some(foe) = foe {
            let (origin, _) = physics::muzzle(r);
            let dist_to = |p: &[f64;3]| dist(origin[0], origin[1], p[0], p[1]);
            let points = Self::sight_points(foe);
            let p = points[2..].iter().min_by(|a,b| dist_to(a).total_cmp(&dist_to(b))).unwrap();
            let spec = &self.specs[&r.role];
            let speed = self.robot_models[&r.design_slot().to_string()]["muzzle_speed_mps"]
                .as_f64().unwrap_or(spec.projectile_speed);
            let flight = dist_to(p) / speed;
            let dx = p[0] - origin[0] + flight * (foe.vx - r.vx);
            let dy = p[1] - origin[1] + flight * (foe.vy - r.vy);
            let dz = p[2] - origin[2] + flight * (foe.vz - r.vz + 4.905 * flight);
            let yaw = dy.atan2(dx);
            let pitch = dz.atan2(dx.hypot(dy));
            action["aim"] = json!(yaw);
            action["pitch"] = json!(pitch);
            action["fire"] = json!(wrap(yaw - r.aim).abs() < 0.09 && (pitch - r.pitch).abs() < 0.065
                && (r.launcher == "fitted" || r.heat + spec.heat_per_shot * if heavy { 1. } else { 2. } <= r.max_heat));
        } else if r.launcher == "fitted" && supply {
            // Fire the required confirmation round on the range before departing.
            action["aim"] = json!(if team == "red" { PI / 2. } else { -PI / 2. });
            action["pitch"] = json!(-0.16);
            action["fire"] = json!(true);
        }
        action
    }
}
