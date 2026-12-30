//! Match-local scheduling. Observations and routes never cross match boundaries.
use super::traffic::Traffic;
use super::{ground::Ground, heavy::Heavy, routes::*};
use rmuc_sim::{Engine, DT};
use serde_json::{json, Value as V};
use std::collections::HashMap;
use std::time::{Duration, Instant};

enum Controller {
    Ground(Ground),
    Heavy(Box<Heavy>),
}
struct Seat {
    team: String,
    slot: u32,
    controller: Controller,
}
#[derive(Default)]
pub(crate) struct Scheduler {
    court: V,
    rules: V,
    approaches: HashMap<String, Field>,
    seats: Vec<Seat>,
    patrols: HashMap<String, Patrol>,
    fields: HashMap<(String, u64, u64, bool, bool), Field>,
    routes: HashMap<(String, bool), Nav>,
    traffic: Traffic,
    pub(super) commander: rmuc_sim::uc_command::Commander,
    marked: std::collections::BTreeSet<String>,
    rune: rmuc_sim::RunePlanner,
    deadline: Option<Instant>,
    interval: u64,
    last: Option<u64>,
    vision: V,
    held: V,
    orders: V,
}
fn key(r: &V) -> (String, u64, u64, bool, bool) {
    (
        r["team"].as_str().unwrap().into(),
        r["model_slot"].as_u64().unwrap(),
        n(&r["radius"]).to_bits(),
        r["model_slot"] == 2771 || r["model_slot"] == 2711 || n(&r["step_climb_m"]) >= 0.2,
        yes(&r["transform_allowed"]),
    )
}
fn field_for(court: &V, r: &V, models: &std::collections::BTreeMap<String,V>, rules: &V) -> Field {
    let fit = models.get(&r["model_slot"].to_string())
        .and_then(|model| tunnel_fit(r, model, rules));
    Field::new(court, r, fit)
}
impl Scheduler {
    pub fn setup(&mut self, e: &Engine, q: &V) -> Result<V, String> {
        let interval = q["interval"]
            .as_u64()
            .filter(|&v| v > 0)
            .ok_or("invalid policy interval")?;
        let court = json!(e.court);
        if e.season != 2027 || !yes(&court["field_geometry"]["player_terrain"]) {
            return Err("built-in controllers require 2027 player terrain".into());
        }
        let mut seats = vec![];
        for s in list(&q["seats"]) {
            let robot = e
                .robots
                .iter()
                .find(|r| s["team"] == r.team && s["slot"] == r.slot)
                .ok_or("unknown seat")?;
            let controller = match robot.role.as_str() {
                "sentry" | "infantry" if s["kind"] == "ground" => {
                    Controller::Ground(Ground::default())
                }
                "heavy" if s["kind"] == "heavy" => Controller::Heavy(Box::default()),
                _ => return Err("unsupported seat".into()),
            };
            seats.push(Seat {
                team: robot.team.clone(),
                slot: robot.slot,
                controller,
            });
        }
        let config = rmuc_sim::config();
        // League play has no assembly racks, highways, aerial orders or outposts.
        // Share the same small-court controller with the offline WASM player.
        if e.court.name == rmuc_sim::RMUL_MAP {
            *self = Self {
                // A purchase is a one-tick action. Holding it for the RMUC planning
                // interval would spend the human player's share of the first grant.
                interval: 1, court, seats, orders: q["orders"].clone(),
                held: json!({"red":{},"blue":{}}),
                ..Self::default()
            };
            return Ok(json!({"ready":true,"graph_ms":0}));
        }
        // Build independent graphs in bounded batches before the first live input.
        let build_start = Instant::now();
        let mut fields = HashMap::new();
        let mut approaches = HashMap::new();
        let robots: Vec<_> = seats
            .iter()
            .map(|s| {
                json!(e
                    .robots
                    .iter()
                    .find(|r| r.team == s.team && r.slot == s.slot)
                    .unwrap())
            })
            .collect();
        let mut tasks = Vec::new();
        for r in &robots {
            // 2712 uses the rack graph throughout. 2711 also needs a
            // step graph when the player drive engages after tick zero.
            if r["role"] == "heavy" {
                tasks.push((r, true));
            }
            if r["role"] != "heavy" || key(r).3 {
                tasks.push((r, false));
            }
        }
        let build = |(r, approach): (&V, bool)| {
            if approach {
                Field::approach(&court, r)
            } else {
                field_for(&court, r, &e.robot_models, &config.rulebook_2027)
            }
        };
        let workers = std::thread::available_parallelism().map_or(1, |n| n.get().min(8));
        for group in tasks.chunks(workers) {
            std::thread::scope(|scope| -> Result<(), String> {
                let jobs: Vec<_> = group[1..]
                    .iter()
                    .map(|&task| {
                        std::thread::Builder::new().spawn_scoped(scope, move || build(task))
                    })
                    .collect();
                let mut jobs = jobs.into_iter();
                for (index, &task) in group.iter().enumerate() {
                    let (r, approach) = task;
                    let graph = if index == 0 {
                        build(task)
                    } else if let Some(Ok(job)) = jobs.next() {
                        job.join().map_err(|_| "graph worker failed")?
                    } else {
                        build(task)
                    };
                    if approach {
                        approaches.insert(r["team"].as_str().unwrap().to_owned(), graph);
                    } else {
                        fields.insert(key(r), graph);
                    }
                }
                Ok(())
            })?;
        }
        *self = Self {
            interval,
            traffic: Traffic::new(&court),
            court,
            rules: config.rulebook_2027,
            fields,
            approaches,
            seats,
            orders: q["orders"].clone(),
            held: json!({"red":{},"blue":{}}),
            ..Self::default()
        };
        Ok(json!({"ready":true,"graph_ms":build_start.elapsed().as_secs_f64()*1000.}))
    }
    fn decide(&mut self, e: &Engine, workers: usize) -> Result<(), String> {
        if self.interval == 0 {
            return Err("built-in scheduler not initialized".into());
        }
        let due = e.tick % self.interval == 0 && self.last != Some(e.tick);
        if e.court.name == rmuc_sim::RMUL_MAP {
            if due {
                for s in &self.seats {
                    self.held[&s.team][s.slot.to_string()] = e.league_action(&s.team, s.slot);
                }
                self.last = Some(e.tick);
            }
            return Ok(());
        }

        if due {
            // Sample independent cameras from a single immutable tick. Retain
            // ordering so each state transition uses its own observation.
            let observe = |group: &[Seat]| {
                group
                    .iter()
                    .map(|s| e.observation_without_court(&s.team, Some(&[s.slot])))
                    .collect::<Vec<_>>()
            };
            let views = if workers < 2 || self.seats.len() < 4 {
                observe(&self.seats)
            } else if rmuc_sim::DESKTOP_WORKERS {
                rmuc_sim::match_samples(&self.seats, |s| e.observation_without_court(&s.team, Some(&[s.slot])))
            } else {
                std::thread::scope(|scope| {
                    let mut groups = self.seats.chunks(self.seats.len().div_ceil(workers));
                    let first = groups.next().unwrap();
                    let jobs: Vec<_> = groups
                        .map(|group| {
                            std::thread::Builder::new().spawn_scoped(scope, move || observe(group))
                        })
                        .collect();
                    let mut views = observe(first);
                    for job in jobs {
                        let Ok(job) = job else {
                            return observe(&self.seats);
                        };
                        views.extend(job.join().expect("observation thread"));
                    }
                    views
                })
            };
            self.commander.plan(e,
                |r| self.seats.iter().any(|s|s.team==r.team && s.slot==r.slot),
                |r| self.marked.contains(&r.id) || self.rune.goal(e,&r.team,r.slot).is_some()
                    || self.seats.iter().any(|s|s.team==r.team && s.slot==r.slot &&
                        matches!(&s.controller, Controller::Ground(g) if g.recovering())));

            for (seat, o) in self.seats.iter_mut().zip(views) {
                let team = seat.team.as_str();
                let slot = seat.slot.to_string();

                let r = list(&o["robots"])
                    .iter()
                    .find(|r| r["slot"] == seat.slot)
                    .ok_or("missing controlled robot")?;
                self.traffic
                    .sample(e, r["id"].as_str().unwrap(), &o["vision"][&slot]["enemies"]);
                self.vision[team][&slot] = o["vision"][&slot]["enemies"].clone();
                let field = if r["role"] != "heavy" || key(r).3 {
                    Some(
                        self.fields
                            .entry(key(r))
                            .or_insert_with(|| field_for(&self.court, r, &e.robot_models, &self.rules)),
                    )
                } else {
                    None
                };
                let design = &e.robot_models[&r["model_slot"].to_string()];
                self.held[team][&slot] = match &mut seat.controller {
                    Controller::Ground(g) => g.decide(
                        field.unwrap(),
                        &o,
                        r,
                        &self.court,
                        &self.rules,
                        design["muzzle_speed_mps"].as_f64().unwrap_or(25.),
                        self.rune.goal(e, team, seat.slot),
                        &self.commander.orders[r["id"].as_str().unwrap()],
                    ),
                    Controller::Heavy(h) => h.decide(
                        r,
                        &o,
                        &self.court,
                        design,
                        &self.rules,
                        field,
                        self.approaches.get_mut(team).unwrap(),
                        &self.commander.orders[r["id"].as_str().unwrap()],
                    ),
                };
            }
            self.last = Some(e.tick);
        }
        Ok(())
    }

    pub fn plan(&mut self, e: &Engine, workers: usize) -> Result<V, String> {
        self.decide(e, workers)?;
        let due = e.tick % self.interval == 0;
        Ok(
            json!({"due":due,"actions":self.held,"orders":self.orders,"vision":if due{&self.vision}else{&V::Null}}),
        )
    }

    // The host delivers new inputs only. The clock, held policy samples,
    // per-tick steering and final replay command are all owned here.
    pub fn step(&mut self, e: &mut Engine, workers: usize, q: &V) -> Result<(V, V), String> {
        let now = Instant::now();
        if let Some(speed) = q["speed"].as_f64() {
            if ![0.5, 1., 2., 4., 8.].contains(&speed) {
                return Err("unsupported playback speed".into());
            }
            let period = Duration::from_secs_f64(DT / speed);
            let start = self
                .deadline
                .filter(|&d| now.saturating_duration_since(d) < period)
                .unwrap_or(now);
            self.deadline = Some(start + period);
        } else {
            self.deadline = None;
        }
        self.decide(e, workers)?;
        let mut commands = q["commands"].clone();
        for team in ["red", "blue"] {
            let actions = commands[team]
                .as_object_mut()
                .ok_or("missing team commands")?;
            for (slot, action) in self.held[team].as_object().unwrap() {
                if !actions.contains_key(slot) {
                    actions.insert(slot.clone(), action.clone());
                }
            }
            if let Some(orders) = self.orders[team].as_object() {
                for (slot, order) in orders {
                    if !actions.contains_key(slot) {
                        actions.insert(slot.clone(), order.clone());
                    }
                }
            }
        }
        if e.court.name != rmuc_sim::RMUL_MAP {
            self.rune.apply(e, &mut commands, |r| {
                let slot = r.slot.to_string();
                q["commands"][&r.team].get(&slot).is_none()
                    && q["manual"][&r.team].get(&slot).is_none()
                    && self.seats.iter().any(|s| s.team == r.team && s.slot == r.slot
                        && matches!(&s.controller, Controller::Ground(g) if g.available_for_rune(e.time())))
            });
            self.traffic.apply(
                e,
                &mut commands,
                &q["manual"],
                &self.orders,
                &q["patrols"],
                self.interval,
            );
        }
        e.advance(&commands);
        let frame = e.dynamic_snapshot();
        self.traffic.resources(&frame);
        Ok((frame, commands))
    }

    // The desktop host owns accepted manual sentry patrols.
    #[allow(dead_code)]
    pub fn set_marked<'a>(&mut self, ids: impl Iterator<Item = &'a String>) {
        self.marked = ids.cloned().collect();
    }

    // Publish first. Use the remaining frame time for the next camera
    // sample, never for speculative physics or manual input.
    pub fn wait(&mut self, e: &Engine, workers: usize) -> Result<(), String> {
        if let Some(deadline) = self.deadline {
            if e.status != "finished" && Instant::now() < deadline {
                self.decide(e, workers)?;
            }
            std::thread::sleep(deadline.saturating_duration_since(Instant::now()));
        }
        Ok(())
    }
    pub fn route(&mut self, e: &Engine, q: &V) -> Result<V, String> {
        let robot = e
            .robots
            .iter()
            .find(|r| q["id"] == r.id)
            .ok_or("unknown robot")?;
        if self.interval == 0 {
            return Err("built-in scheduler not initialized".into());
        }
        let r = json!(robot);
        let field = self
            .fields
            .entry(key(&r))
            .or_insert_with(|| field_for(&self.court, &r, &e.robot_models, &self.rules));
        let nav = self
            .routes
            .entry((robot.id.clone(), yes(&q["commander"])))
            .or_default();
        if yes(&q["reset"]) {
            *nav = Nav::default();
            if yes(&q["commander"]) {
                self.patrols.remove(&robot.id);
            }
        }
        let goal: P = serde_json::from_value(q["goal"].clone()).map_err(|e| e.to_string())?;
        if yes(&q["snap"]) {
            return Ok(
                json!({"goal":field.route(xy(&r),goal,None,true,None).1.last().map(|x|x.0)}),
            );
        }
        if yes(&q["commander"]) {
            if !self.patrols.contains_key(&robot.id)
                && yes(&q["reachable"])
                && nav.crossing.is_none()
                && field.arrived(&r, goal)
            {
                *nav = Nav::default();
                self.patrols
                    .insert(robot.id.clone(), Patrol::new(field, goal, e.tick));
            }
            if let Some(p) = self.patrols.get_mut(&robot.id) {
                let mut motion = p.movement(field, &r, e.tick);
                transit_controls(&r, e.time(), &mut motion);
                return Ok(json!({"patrol":true,"motion":motion}));
            }
        }
        let allies: Vec<_> = e
            .robots
            .iter()
            .filter(|m| m.team == robot.team)
            .map(|m| json!(m))
            .collect();
        let mut motion = nav.drive(
            field,
            &r,
            goal,
            e.time(),
            &allies.iter().collect::<Vec<_>>(),
        );
        transit_controls(&r, e.time(), &mut motion);
        Ok(json!({"motion":motion,"cross":nav.crossing.is_some()}))
    }
}

#[test]
#[ignore = "runs a complete match"]
fn rune_ai_full_match() {
    let mut e = Engine::new_with_terrain(42, 420., "rmuc2027", None, None, true).unwrap();
    let seats: Vec<_> = e.robots.iter().filter(|r| r.role != "aerial").map(|r|
        json!({"team":r.team,"slot":r.slot,"kind":if r.role=="heavy" {"heavy"} else {"ground"}})).collect();
    let mut scheduler = Scheduler::default();
    scheduler.setup(&e, &json!({"interval":2,"seats":seats,"orders":{}})).unwrap();
    let modes = json!({"red":{"6":"ai"},"blue":{"6":"ai"}});
    let mut active = [[0;2];2];
    let mut max_angle = 0.0_f64;
    let yaw = n(&e.court.rune["axis_yaw"]);
    while e.status != "finished" {
        let mut q = json!({"commands":{"red":{},"blue":{}},"manual":{},"patrols":[]});
        if e.tick == 0 {
            q["commands"] = json!({"red":{},"blue":{},"player_drive":true,"player_field":true,
                "player_pickup_lift":true,"step_base_armor":true,"player_armor":"red"});
        }
        e.command_ai_hangars(&modes, &mut q["commands"]);
        let (_, actions) = scheduler.step(&mut e, 1, &q).unwrap();
        if e.tick%200==0 && e.time()>=180. {
            for r in e.robots.iter().filter(|r|matches!(r.role.as_str(),"infantry"|"sentry")) {
                if let Some(p)=scheduler.rune.goal(&e,&r.team,r.slot){
                    println!("station {} {} {:.1},{:.1} to {:.1},{:.1} ammo={} hp={} job={}",e.time(),r.id,r.x,r.y,p[0],p[1],r.ammo,r.hp,scheduler.commander.orders[&r.id].job);
                }
            }
        }
        for (index, team) in ["red","blue"].iter().enumerate() {
            let shooters = actions[*team].as_object().unwrap().iter().filter(|(_,a)|
                a["rune_start"] == true || a.get("rune_target").is_some()).collect::<Vec<_>>();
            assert!(shooters.len() <= 1);
            if let Some((slot,action)) = shooters.first() {
                let r = e.robots.iter().find(|r|r.team==*team && r.slot.to_string()==**slot).unwrap();
                let dx=n(&e.court.rune["x"])-r.x;
                let dy=n(&e.court.rune["y"])-r.y;
                let sign=if *team=="red" {1.} else {-1.};
                let angle=(dy*yaw.cos()-dx*yaw.sin()).abs().atan2(sign*(dx*yaw.cos()+dy*yaw.sin())).to_degrees();
                max_angle = max_angle.max(angle);
                assert!(angle<2.1, "{} {}°",r.id,angle);
                if action["rune_start"]==true {
                    println!("{} ({:.3},{:.3}) {:.2}°",r.id,r.x,r.y,angle);
                }
            }
            for event in e.events.iter().filter(|v| v["team"] == *team) {
                if event["type"] == "rune_activated" {
                    active[index][usize::from(event["mode"] == "large")] += 1;
                }
                if matches!(event["type"].as_str(),Some("rune_start"|"rune_reset"|"rune_timeout"|"rune_activated")) {
                    println!("{} {} {:?} {}", e.time(), team, shooters.first().map(|(s,_)|s), event);
                }
            }
        }
    }
    println!("{}s {active:?}, worst angle {max_angle:.3}°",e.time());
    assert!(active.iter().all(|side|side[0] > 0 && side[1] > 0));
}

#[test]
fn paid_revive_is_not_requested_until_two_seconds_after_death() {
    let mut e = Engine::new_with_terrain(42, 420., "rmuc2027", None, None, true).unwrap();
    let mut seats = Vec::new();
    for r in e.robots.iter_mut().filter(|r| r.team == "red" && r.role != "aerial") {
        seats.push(json!({"team":r.team,"slot":r.slot,"kind":if r.role=="heavy" {"heavy"} else {"ground"}}));
        r.alive = false;
        r.death_time = 120.;
        r.respawn_required = 22.;
        r.ammo = 30;
        r.last_raw_zones.clear();
    }
    e.teams.get_mut("red").unwrap().resources = 800.;
    let mut scheduler = Scheduler::default();
    scheduler.setup(&e, &json!({"interval":2,"seats":seats,"orders":{}})).unwrap();
    for (tick, ready) in [(2400, false), (2438, false), (2440, true)] {
        e.tick = tick;
        let plan = scheduler.plan(&e, 1).unwrap();
        for slot in ["1", "3", "4", "7"] {
            assert_eq!(plan["actions"]["red"][slot]["revive"], ready, "tick {tick}, slot {slot}");
        }
    }
}

#[test]
#[ignore = "runs a complete match"]
fn ammo_economy_full_match() {
    let mut e = Engine::new_with_terrain(42, 420., "rmuc2027", None, None, true).unwrap();
    let seats: Vec<_> = e.robots.iter().filter(|r| r.role != "aerial").map(|r|
        json!({"team":r.team,"slot":r.slot,"kind":if r.role=="heavy" {"heavy"} else {"ground"}})).collect();
    let mut scheduler = Scheduler::default();
    scheduler.setup(&e, &json!({"interval":2,"seats":seats,"orders":{}})).unwrap();
    let q = json!({"commands":{"red":{},"blue":{},"player_drive":true},"manual":{},"patrols":[]});
    let mut purchases = [0_u64; 2];
    while e.status != "finished" {
        let (frame, actions) = scheduler.step(&mut e, 1, &q).unwrap();
        for event in list(&frame["events"]) {
            if event["type"] == "ammo_purchase" && e.robots.iter().any(|r| r.role == "infantry" && event["robot"] == r.id) {
                purchases[usize::from(yes(&event["remote"]))] += event["amount"].as_u64().unwrap();
            }
        }
        for r in &e.robots {
            if r.role == "sentry" {
                assert!(actions[&r.team][r.slot.to_string()].get("buy_ammo").is_none());
            }
        }
        if e.tick % 1200 == 0 || e.status == "finished" {
            println!("{}s local/remote {purchases:?} red {} blue {} {:?}", e.time(), e.teams["red"].purchased_17, e.teams["blue"].purchased_17,
                e.robots.iter().filter(|r| r.role=="infantry" || r.role=="sentry")
                    .map(|r| (&r.id,r.ammo,r.instant_revives,r.last_shot_time)).collect::<Vec<_>>());
            if e.time() <= 300. {
                assert!(e.teams.values().all(|team| team.purchased_17 < 1000));
            }
        }
    }
}

// CPU wall time of the actual scheduler and simulation, excluding pacing and rendering.
#[cfg(test)]
fn measured_field(tick_limit: u64) {
    let mut e = Engine::new_with_terrain(42, 420., "rmuc2027", None, None, true).unwrap();
    let seats:Vec<_>=e.robots.iter().filter(|r|r.role!="aerial").map(|r|
        json!({"team":r.team,"slot":r.slot,"kind":if r.role=="heavy"{"heavy"}else{"ground"}})).collect();
    let mut scheduler = Scheduler::default();
    scheduler
        .setup(&e, &json!({"interval":2,"seats":seats,"orders":{}}))
        .unwrap();
    let modes = json!({"red":{"6":"ai"},"blue":{"6":"ai"}});
    let workers = std::thread::available_parallelism().map_or(1, |n| (n.get() / 2).clamp(1, 3));
    let roster: Vec<_> = e.robots.iter().map(|r| (&r.id, r.design_slot())).collect();
    println!("FIELD seed=42 workers={workers} roster={roster:?}");
    let mut times = Vec::new();
    let mut peaks = vec![0.; e.robots.len()];
    let mut joints = vec![0; e.robots.len()];
    let started = Instant::now();
    while e.status != "finished" && e.tick < tick_limit {
        let t = Instant::now();
        let mut q = json!({"commands":{"red":{},"blue":{}},"manual":{},"patrols":[]});
        if e.tick == 0 {
            q["commands"] = json!({"red":{},"blue":{},"player_drive":true,"player_field":true,
            "player_pickup_lift":true,"step_base_armor":true,"player_armor":"red"});
        }
        e.command_ai_hangars(&modes, &mut q["commands"]);
        let before = e.tick;
        let result = scheduler.step(&mut e, workers, &q).unwrap();
        std::hint::black_box(&result);
        drop(result);
        times.push(t.elapsed().as_secs_f64() * 1000.);
        assert_eq!(e.tick, before + 1);
        for (i, r) in e.robots.iter().enumerate() {
            assert!(
                [r.x, r.y, r.z, r.vx, r.vy, r.vz, r.mass_kg, r.peak_flex_m]
                    .iter()
                    .chain(r.quaternion.iter())
                    .chain(r.angular_velocity.iter())
                    .all(|v| v.is_finite()),
                "{} tick {}",
                r.id,
                e.tick
            );
            assert_eq!(r.self_contacts, 0);
            assert!(r.mechanical_joints > 0, "{}", r.id);
            for d in &r.drones {
                assert!([d.x, d.y, d.z, d.vx, d.vy, d.vz]
                    .iter()
                    .chain(d.quaternion.iter())
                    .all(|v| v.is_finite()));
            }
            peaks[i] = f64::max(peaks[i], r.peak_flex_m);
            joints[i] = joints[i].max(r.mechanical_joints);
        }
        if e.tick == 1 || e.tick % 400 == 0 {
            println!(
                "PROGRESS tick={} seconds={:.2} wall={:.3}",
                e.tick,
                e.time(),
                started.elapsed().as_secs_f64()
            );
        }
    }
    let elapsed = started.elapsed().as_secs_f64();
    times.sort_by(f64::total_cmp);
    let quantile = |p: usize| times[((times.len() * p).div_ceil(100)) - 1];
    println!("RESULT tick={} status={} winner={:?} seconds={:.3} wall={:.3} factor={:.4} mean_ms={:.4} p50={:.4} p95={:.4} p99={:.4} max={:.4} over_budget={}",e.tick,e.status,e.winner,e.time(),elapsed,e.time()/elapsed,elapsed*1000./times.len() as f64,quantile(50),quantile(95),quantile(99),quantile(100),times.iter().filter(|&&t|t>DT*1000.).count());
    println!("JOINTS {joints:?} FLEX {peaks:?}");
    for team in ["red", "blue"] {
        let s = &e.teams[team];
        println!(
            "TEAM {team} kills={} damage={:.2} score={:.2}",
            s.kills, s.attack_damage, s.score
        );
    }
    if tick_limit == u64::MAX {
        assert_eq!(e.status, "finished");
    }
}
#[test]
#[ignore = "unpaced full roster timing"]
fn mechanical_field_opening() {
    measured_field(200)
}
#[test]
#[ignore = "full RMUC 2027 match with both AI rosters"]
fn mechanical_field_match() {
    measured_field(u64::MAX)
}
