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
                    ),
                    Controller::Heavy(h) => h.decide(
                        r,
                        &o,
                        &self.court,
                        design,
                        &self.rules,
                        field,
                        self.approaches.get_mut(team).unwrap(),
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
