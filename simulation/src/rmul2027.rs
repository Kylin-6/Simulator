//! RoboMaster University League 2027, 3V3. The single-round referee is
//! independent of the RMUC economy, XP, structures, posture and commander.
//! Printed page references are for the Chinese manual dated 2026-10-15.
use super::*;

#[cfg(test)]
#[path = "rmul2027_tests.rs"]
mod tests;

const SECOND: u64 = (1.0 / DT) as u64;
const CONTROL: u64 = 600;
const DEATH: u64 = 10;
const CAPTURE: u8 = 5;
const RELEASE: f64 = 2.;
const EPS: f64 = 1e-8;
const INCOME: [(u64, u32); 5] = [(1, 200), (61, 200), (121, 200), (181, 300), (241, 300)];

fn rival(team: &str) -> &'static str {
    if team == "red" {
        "blue"
    } else {
        "red"
    }
}

// The only combat parameters consumed by the shared shot and card machinery.
// Do not fill in omitted sections from another competition.
pub(super) fn rules() -> Value {
    json!({
        "source":"RoboMaster 2027 机甲大师高校联盟赛比赛规则手册 V1.0.0（20261015）",
        "url":"https://bbs.robomaster.com/wiki/20204847/1969150",
        "season":"2027","physics_hz":120,
        "match":{"duration_s":RMUL_SECONDS,"slots":RMUL_SLOTS,"preparation_s":0,"self_check_s":15,"countdown_s":5},
        "initial_ammo":{"heavy":0,"infantry":0,"sentry":750},
        "profiles":{
            "defaults":{"infantry_chassis":"hp","infantry_weapon":"cooling"},
            "infantry_chassis":{"hp":[{"hp":350,"power_w":75}],"power":[{"hp":300,"power_w":90}]},
            "infantry_weapon":{"cooling":[{"max_heat":88,"cooling":24}],"burst":[{"max_heat":230,"cooling":14}]}
        },
        "heavy":{"stages":[{"hp":100,"power_w":50,"max_heat":0,"cooling":0},
                          {"hp":450,"power_w":50,"max_heat":250,"cooling":66}]},
        "sentry":{"automatic":{"hp":400,"power_w":100,"max_heat":260,"cooling":30}},
        "projectiles":{"17mm":{"muzzle_limit_mps":25,"heat_per_shot":10},
                       "42mm":{"muzzle_limit_mps":16.5,"heat_per_shot":100}},
        "damage":{"17mm":20,"42mm":200,"collision":2,"armor_interval_17_s":0.05,"armor_interval_42_s":0.20,
                  "normal_speed_min_17_mps":12,"normal_speed_min_42_mps":8},
        "power":{"buffer_capacity_j":60,"cutoff_s":5},
        "economy":{"periodic_schedule":INCOME,"cost_per_batch":10,"batch_17":10,"batch_42":1},
        "control":{"initial":CONTROL,"death":DEATH,"capture":CAPTURE},
        "buffs":{"release_delay_s":RELEASE,"highland_defense":0.25,"tunnel_cooling":1.5,"tunnel_duration_s":60},
        "penalties":{"offender_hp_ratio":0.15,"teammate_hp_ratio":0.05,"repeat_window_s":30,"offender_fpv_s":5,
                     "teammate_fpv_s":2,"sentry_chassis_off_s":2,"yellow_limit":3}
    })
}

/// Host-reported hardware measurements. Normal player input cannot set these.
#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub struct Modules {
    pub main_offline: bool,
    pub armor_offline: u8,
    pub supercap_offline: bool,
    pub speed_offline: bool,
    pub launcher_loss_percent: u8,
}

#[derive(Default, Serialize, Deserialize, Clone)]
pub struct RobotState {
    pub deaths: u32,
    pub modules: Modules,
    pub forbidden_seconds: f64,
    #[serde(skip)]
    forbidden_cards: u32,
    #[serde(skip)]
    last_tunnel_card: Option<(u32, f64)>,
    #[serde(skip)]
    offline_at: Option<f64>,
    #[serde(skip)]
    masked_42: bool,
}

impl Robot {
    pub fn main_offline(&self) -> bool {
        self.offline_at.is_some() || self.rmul_offline()
    }
    pub fn rmul_offline(&self) -> bool {
        self.rmul.as_ref().is_some_and(|s| s.modules.main_offline)
    }
}

#[derive(Default, Serialize, Deserialize, Clone)]
pub struct Capture {
    pub red: u8,
    pub blue: u8,
}

impl Capture {
    /// §3.3.4.1. Disputed points freeze. Partial progress on a neutral
    /// point does not decay when it is empty; only held points decay.
    fn second(&mut self, owner: &mut Option<String>, red: bool, blue: bool) {
        match (red, blue) {
            (true, false) if self.blue > 0 => self.blue -= 1,
            (false, true) if self.red > 0 => self.red -= 1,
            (true, false) => self.red = (self.red + 1).min(CAPTURE),
            (false, true) => self.blue = (self.blue + 1).min(CAPTURE),
            (false, false) if owner.is_some() => {
                self.red = self.red.saturating_sub(1);
                self.blue = self.blue.saturating_sub(1);
            }
            _ => return,
        }
        if self.red == CAPTURE {
            *owner = Some("red".into());
        } else if self.blue == CAPTURE {
            *owner = Some("blue".into());
        } else if self.red == 0 && self.blue == 0 {
            *owner = None;
        }
    }
}

impl Engine {
    pub fn is_rmul(&self) -> bool {
        self.court.name == RMUL_MAP
    }

    pub(super) fn init_rmul(&mut self) {
        for team in self.teams.values_mut() {
            team.control = Some(CONTROL);
            team.level_cap = 1;
        }
        for zone in self.court.zones.iter().filter(|z| z.kind == "control") {
            self.zones.get_mut(&zone.id).unwrap().capture = Some(Capture::default());
        }
        // Keep inert slots in the frame for existing replay and HUD readers.
        for b in self.bases.values_mut().chain(self.outposts.values_mut()) {
            b.hp = 0.;
            b.max_hp = 0.;
            b.radius = 0.;
            b.owner = None;
            b.rotation_stopped = true;
        }
        for r in &mut self.robots {
            r.posture.clear();
            if r.role == "heavy" {
                r.launcher = "unlocked".into();
            }
        }
        for role in RMUL_ROLES {
            let spec = self.specs.get_mut(role).unwrap();
            let params = &self.rules[role];
            let caliber = if is_42(role) { "42mm" } else { "17mm" };
            let (chassis, weapon) = match role {
                "heavy" => (&params["stages"][0], &params["stages"][0]),
                "sentry" => (&params["automatic"], &params["automatic"]),
                _ => (
                    &self.rules["profiles"]["infantry_chassis"]["hp"][0],
                    &self.rules["profiles"]["infantry_weapon"]["cooling"][0],
                ),
            };
            spec.hp = chassis["hp"].as_f64().unwrap();
            spec.cooling = weapon["cooling"].as_f64().unwrap();
            spec.max_heat = weapon["max_heat"].as_f64().unwrap();
            spec.damage = self.rules["damage"][caliber].as_f64().unwrap();
            spec.heat_per_shot = self.rules["projectiles"][caliber]["heat_per_shot"]
                .as_f64()
                .unwrap();
            spec.ammo = self.rules["initial_ammo"][role].as_u64().unwrap() as u32;
        }
    }

    pub(super) fn before_step_rmul(&mut self, actions: &mut [Action]) {
        self.update_referee_locks();
        for (i, a) in actions.iter_mut().enumerate() {
            if self.tick == 0 && !self.robots[i].profile_locked {
                self.select_profile_2027(i, &a.rpc);
                self.robots[i].profile_locked = true;
            }
            let r = &self.robots[i];
            if r.red_card || !r.alive || r.rmul_offline() {
                *a = Action {
                    aim: Some(r.aim),
                    pitch: r.pitch,
                    ..Default::default()
                };
                continue;
            }
            if r.role == "heavy" {
                if a.rpc["remove_launcher"] == true && self.workbench_docked(i) {
                    let r = &mut self.robots[i];
                    if r.launcher != "unlocked" {
                        r.launcher = "unlocked".into();
                        r.launcher_progress = 0.;
                        r.hp = r.hp.min(100.);
                        self.apply_performance_2027(i, false);
                        self.event("launcher_removed", json!({"robot":self.robots[i].id}));
                    }
                } else if a.rpc["install_launcher"] == true {
                    self.install_launcher(i);
                } else if r.launcher == "installing" {
                    self.robots[i].launcher = "unlocked".into();
                    self.robots[i].launcher_progress = 0.;
                }
            }
            if let Some(order) = a.rpc.get("buy_ammo") {
                if let Err(reason) = self.buy_rmul(i, order) {
                    self.event(
                        "ammo_refused",
                        json!({"robot":self.robots[i].id,"reason":reason}),
                    );
                }
            }
            let r = &self.robots[i];
            if r.dual_launcher.is_some()
                && a.yaw_rate.is_none()
                && self.launcher_order_2027(i, a, self.time()).0
                && dual_launcher::DualLauncher::available(r, a)
            {
                a.heading = Some(a.aim.unwrap_or(r.aim));
            }
        }
    }

    fn buy_rmul(&mut self, i: usize, order: &Value) -> Result<(), &'static str> {
        let r = &self.robots[i];
        let batch = match r.role.as_str() {
            "heavy" => 1u64,
            "infantry" => 10,
            _ => return Err("哨兵本局不可增购弹丸"),
        };
        if !order.is_object()
            || !matches!(order.get("remote"), None | Some(Value::Bool(false)))
            || !self.contacted_zone_2027(i, "supply", Some(&r.team))
        {
            return Err("请在己方补给区兑换");
        }
        let amount = match order.get("amount") {
            None => batch,
            Some(value) => value.as_u64().unwrap_or_default(),
        };
        if amount == 0 || amount % batch != 0 || amount > u32::MAX as u64 {
            return Err("请按整批兑换");
        }
        let cost = (amount / batch * 10) as f64;
        let t = self.teams.get_mut(&r.team).unwrap();
        if t.resources < cost {
            return Err("本队金币不足");
        }
        t.resources -= cost;
        if batch == 1 {
            t.purchased_42 += amount as u32;
        } else {
            t.purchased_17 += amount as u32;
        }
        self.robots[i].ammo += amount as u32;
        self.event(
            "ammo_purchase",
            json!({"robot":self.robots[i].id,"amount":amount,"cost":cost,"remote":false}),
        );
        Ok(())
    }

    // §3.3.4.2. The bonus is active only while behind; the two coin grants are
    // recorded separately per team, including a threshold crossed by a death.
    fn comeback_rmul(&self, team: &str) -> (f64, f64) {
        let deficit = self.teams[rival(team)]
            .control
            .unwrap()
            .saturating_sub(self.teams[team].control.unwrap());
        if deficit >= 400 {
            (0.5, 0.5)
        } else if deficit >= 200 {
            (0.67, 0.33)
        } else {
            (1., 0.25)
        }
    }

    fn income_rmul(&mut self) {
        if self.tick % SECOND == 0 {
            if let Some((_, coins)) = INCOME.iter().find(|(s, _)| *s == self.tick / SECOND) {
                for t in self.teams.values_mut() {
                    t.resources += f64::from(*coins);
                }
                self.event("income", json!({"coins":coins,"reason":"schedule"}));
            }
        }
        for side in ["red", "blue"] {
            let other = self.teams[rival(side)].control.unwrap();
            for (index, gap) in [200, 400].into_iter().enumerate() {
                let t = self.teams.get_mut(side).unwrap();
                if other.saturating_sub(t.control.unwrap()) >= gap
                    && t.rmul_grants & (1 << index) == 0
                {
                    t.rmul_grants |= 1 << index;
                    t.resources += 200.;
                    self.event(
                        "income",
                        json!({"team":side,"coins":200,"reason":"control_gap","gap":gap}),
                    );
                }
            }
        }
    }

    /// §§3.3.2, 3.3.4. A red card on an existing wreck cannot cost another death.
    pub(super) fn death_rmul(&mut self, i: usize) {
        let now = self.time();
        let r = &mut self.robots[i];
        if !r.alive {
            return;
        }
        let s = r.rmul.as_mut().unwrap();
        s.deaths += 1;
        s.last_tunnel_card = None;
        r.hp = 0.;
        r.alive = false;
        r.powered = false;
        r.death_time = now;
        r.heat = 0.;
        r.overheated = r.heat_permanent_lock;
        r.buffer_energy_j = 60.;
        r.zone_contacts.clear();
        r.last_raw_zones.clear();
        r.crossing_buffs.clear();
        r.invulnerable_until = 0.;
        r.invulnerable = false;
        r.weak = false;
        r.respawn_progress = 0.;
        r.respawn_required = f64::from(s.deaths) * 5.;
        if r.launcher == "installing" {
            r.launcher = "unlocked".into();
            r.launcher_progress = 0.;
        }
        let team = r.team.clone();
        self.lose_control_rmul(&team, DEATH);
        self.robots[i].respawn_required *= self.comeback_rmul(&team).0;
    }

    fn lose_control_rmul(&mut self, side: &str, amount: u64) {
        let control = self.teams.get_mut(side).unwrap().control.as_mut().unwrap();
        *control = control.saturating_sub(amount);
    }

    fn recover_rmul(&mut self) {
        let now = self.time();
        for i in 0..self.robots.len() {
            let r = &self.robots[i];
            if r.red_card || r.rmul_offline() || r.alive {
                continue;
            }
            let factor = self.comeback_rmul(&r.team).0;
            let r = &mut self.robots[i];
            r.respawn_required = f64::from(r.rmul.as_ref().unwrap().deaths) * 5. * factor;
            // Do not credit the time before the lethal contact.
            r.respawn_progress += (now - r.death_time).clamp(0., DT);
            if r.respawn_progress + EPS < r.respawn_required {
                continue;
            }
            r.respawn_progress = 0.;
            r.respawned_at = now;
            r.hp = (r.max_hp * 0.2).round();
            r.alive = true;
            r.weak = true;
            r.invulnerable_until = now + 30.;
            self.event("respawn",json!({"robot":self.robots[i].id,"team":self.robots[i].team,"hp":self.robots[i].hp,"instant":false,"weak":true}));
        }
    }

    /// §3.3.5 and figure 3-9. The supply card is also the first tunnel card.
    /// Use raw reads, not the 2-second release grace, to time tunnel crossings.
    pub(super) fn update_rmul_zones(&mut self) {
        let now = self.time();
        for z in self.zones.values_mut() {
            z.occupants.clear();
            z.contested = false;
        }
        for i in 0..self.robots.len() {
            let r = &self.robots[i];
            let active = r.alive && !r.rmul_offline() && !r.red_card;
            let raw: Vec<_> = self
                .court
                .zones
                .iter()
                .filter(|z| active && z.kind != "workbench" && self.card_contact_2027(i, z))
                .collect();
            let r = &mut self.robots[i];
            let s = r.rmul.as_mut().unwrap();
            r.defense_buff = 0.;
            r.cooling_multiplier = 1.;
            r.invulnerable = false;
            r.shield = 0.;
            r.last_raw_zones.clear();
            if !active {
                s.last_tunnel_card = None;
                r.zone_contacts.clear();
                continue;
            }
            for z in raw {
                r.last_raw_zones.push(z.id.clone());
                if z.kind == "supply" && z.owner.as_ref() == Some(&r.team) && r.weak {
                    r.weak = false;
                    r.invulnerable_until = 0.;
                }
                if z.group.as_ref() == Some(&r.team) {
                    if let Some(order) = z.order {
                        if s.last_tunnel_card
                            .is_some_and(|(prev, t)| prev != order && now - t <= 3. + EPS)
                        {
                            r.crossing_buffs.insert("tunnel".into(), now + 60.);
                        }
                        s.last_tunnel_card = Some((order, now));
                    }
                } else {
                    s.last_tunnel_card = None;
                }
                if z.kind == "control" && !r.weak || z.owner.as_ref() == Some(&r.team) {
                    r.zone_contacts.insert(z.id.clone(), now);
                }
            }
            r.zone_contacts
                .retain(|_, last| now - *last < RELEASE - EPS);
            r.crossing_buffs.retain(|_, until| *until > now + EPS);
            if r.crossing_buffs.contains_key("tunnel") {
                r.cooling_multiplier = 1.5;
            }
            for key in r.zone_contacts.keys() {
                self.zones
                    .get_mut(key)
                    .unwrap()
                    .occupants
                    .push(r.id.clone());
                if matches!(key.as_str(), "red_highland" | "blue_highland") {
                    r.defense_buff = 0.25;
                }
            }
            let invulnerable = self.robot_invulnerable_2027(i);
            let r = &mut self.robots[i];
            r.invulnerable = invulnerable;
            r.shield = (r.invulnerable_until - now).max(0.);
        }
        for z in self.zones.values_mut().filter(|z| z.capture.is_some()) {
            let present = |side: &str| {
                z.occupants
                    .iter()
                    .any(|id| self.robots[self.source_index[id]].team == side)
            };
            let (red, blue) = (present("red"), present("blue"));
            z.contested = red && blue;
            if self.tick > 0 && self.tick % SECOND == 0 {
                let c = z.capture.as_mut().unwrap();
                c.second(&mut z.owner, red, blue);
                z.progress = f64::from(c.red.max(c.blue));
            }
        }
    }

    fn drain_rmul(&mut self) {
        for side in ["red", "blue"] {
            let held = self
                .zones
                .values()
                .filter(|z| z.capture.is_some() && z.owner.as_deref() == Some(side))
                .count();
            self.teams.get_mut(side).unwrap().captured_seconds += held as f64;
            self.lose_control_rmul(rival(side), held as u64);
        }
    }

    fn heal_rmul(&mut self) {
        for i in 0..self.robots.len() {
            let r = &self.robots[i];
            if !r.alive
                || r.rmul_offline()
                || r.respawned_at == self.time()
                || !r.zone_contacts.contains_key(&format!("{}_supply", r.team))
            {
                continue;
            }
            let rate = self.comeback_rmul(&r.team).1;
            self.robots[i].hp = (r.hp + r.max_hp * rate).round().min(r.max_hp);
        }
    }

    fn winner_rmul(&mut self) -> bool {
        let (red, blue) = (
            self.teams["red"].control.unwrap(),
            self.teams["blue"].control.unwrap(),
        );
        let zero = red == 0 || blue == 0;
        if !zero && self.time() < self.duration {
            return false;
        }
        let score = |side: &str| {
            let t = &self.teams[side];
            let hp = self
                .robots
                .iter()
                .filter(|r| r.team == side && r.alive && !r.rmul_offline())
                .map(|r| r.hp)
                .sum::<f64>();
            (t.control.unwrap(), t.attack_damage, hp)
        };
        let cmp = if zero {
            red.cmp(&blue)
        } else {
            score("red").partial_cmp(&score("blue")).unwrap()
        };
        let winner = match cmp {
            std::cmp::Ordering::Greater => Some("red".into()),
            std::cmp::Ordering::Less => Some("blue".into()),
            _ => None,
        };
        self.finish(winner, if zero { "control_zero" } else { "timeout" });
        true
    }

    pub(super) fn after_step_rmul(&mut self) {
        self.update_referee_locks();
        if self.tick % (SECOND / 10) == 0 {
            for i in 0..self.robots.len() {
                self.settle_heat_power_2027(i);
            }
        }
        self.modules_rmul();
        self.forbidden_rmul();
        if self.teams.values().any(|t| t.control == Some(0)) {
            self.update_rmul_zones();
            self.winner_rmul();
            return;
        }
        self.recover_rmul();
        self.update_rmul_zones();
        if self.tick % SECOND == 0 {
            self.drain_rmul();
        }
        self.income_rmul();
        if self.tick % SECOND == 0 {
            self.heal_rmul();
        }
        self.winner_rmul();
    }

    /// R45 (figure 6-1) covers the entire 2.5 m × 2 m rectangle,
    /// including the workbench. This is not an RFID condition.
    fn forbidden_rmul(&mut self) {
        for i in 0..self.robots.len() {
            let r = &mut self.robots[i];
            let (x, y) = if r.team == "red" {
                (self.court.width - r.x, self.court.height - r.y)
            } else {
                (r.x, r.y)
            };
            let active = r.alive && !r.red_card && !r.rmul_offline();
            let s = r.rmul.as_mut().unwrap();
            if !active || !(0.0..=2.5).contains(&x) || !(0.0..=2.0).contains(&y) {
                s.forbidden_seconds = 0.;
                s.forbidden_cards = 0;
                continue;
            }
            s.forbidden_seconds += DT;
            if s.forbidden_seconds > 3. + 10. * f64::from(s.forbidden_cards) + EPS {
                s.forbidden_cards += 1;
                self.yellow_card(i, "R45");
            }
        }
    }

    pub(super) fn set_modules_rmul(&mut self, i: usize, modules: Modules) {
        let now = self.time();
        let r = &mut self.robots[i];
        let s = r.rmul.as_mut().unwrap();
        if !modules.main_offline {
            s.offline_at = None;
        } else {
            s.offline_at.get_or_insert(now);
            r.zone_contacts.clear();
            r.powered = false;
        }
        s.modules = modules;
        if s.modules.launcher_loss_percent >= 5 {
            s.masked_42 = true;
        }
        self.event("rmul_modules",json!({"robot":self.robots[i].id,"modules":self.robots[i].rmul.as_ref().unwrap().modules}));
    }

    pub(super) fn heavy_enabled_rmul(&self, team: &str) -> bool {
        let now = self.time();
        self.robots
            .iter()
            .filter(|r| r.role == "heavy" && r.team == team)
            .any(|r| {
                let s = r.rmul.as_ref().unwrap();
                now - r.last_shot_time < 4. - EPS
                    && !s.masked_42
                    && s.modules.launcher_loss_percent < 5
                    && (r.alive || now - r.death_time < 3. - EPS)
                    && !s.offline_at.is_some_and(|t| now - t >= 3. - EPS)
            })
    }

    fn modules_rmul(&mut self) {
        let now = self.time();
        for i in 0..self.robots.len() {
            let r = &mut self.robots[i];
            let s = r.rmul.as_mut().unwrap();
            let m = &s.modules;
            if m.launcher_loss_percent >= 5
                || (!r.alive && now - r.death_time >= 3. - EPS)
                || s.offline_at.is_some_and(|t| now - t >= 3. - EPS)
            {
                s.masked_42 = true;
            } else if r.alive && !m.main_offline && r.ammo > 0 {
                s.masked_42 = false;
            }
            if !r.alive || self.tick % (SECOND / 2) != 0 {
                continue;
            }
            let amount = if m.main_offline {
                if self.tick % SECOND == 0 {
                    (r.max_hp * 0.05).round()
                } else {
                    0.
                }
            } else {
                4. * f64::from(m.armor_offline + u8::from(m.supercap_offline))
            };
            self.non_attack_rmul(i, amount, "module_offline");
        }
    }

    /// Table 3-8. Use the same contact impulse filter as the physics world,
    /// but a chassis or wheel contact outside a detector cannot cause damage.
    pub(super) fn collision_rmul(&mut self, impact: &Value) {
        let Some(&i) = impact["robot"]
            .as_str()
            .and_then(|id| self.source_index.get(id))
        else {
            return;
        };
        let r = &self.robots[i];
        if !r.alive || r.rmul_offline() || self.robot_invulnerable_2027(i) {
            return;
        }
        let point = ["x", "y", "z"].map(|k| impact[k].as_f64().unwrap());
        let face = physics::face_at_point(r, point);
        let mm = physics::armor_point_mm(r, face, point);
        let now = self.time();
        if mm
            .iter()
            .zip(physics::SMALL_ARMOR_MM)
            .any(|(pos, limit)| *pos < 0. || *pos > limit)
            || now - r.armor_hit_times[face] < 0.05 - EPS
        {
            return;
        }
        self.robots[i].armor_hit_times[face] = now;
        self.non_attack_rmul(i, 2., "armor_collision");
    }

    fn non_attack_rmul(&mut self, i: usize, amount: f64, kind: &str) {
        let now = self.time();
        let r = &mut self.robots[i];
        let damage = amount.min(r.hp);
        if damage <= 0. {
            return;
        }
        r.hp -= damage;
        r.last_damage_time = now;
        let event = json!({"robot":r.id,"team":r.team,"damage":damage,"hp":r.hp});
        if r.hp <= 0. {
            self.death_rmul(i);
        }
        self.event(kind, event);
    }
}
