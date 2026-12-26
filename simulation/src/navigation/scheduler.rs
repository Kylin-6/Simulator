//! Match-local scheduling. Observations and routes never cross match boundaries.
use super::{ground::Ground, routes::*};
use rmuc_sim::Engine;
use serde_json::{json, Value as V};
use std::collections::HashMap;

struct Seat {
    team: String,
    slot: u32,
    ground: Option<Ground>,
}
#[derive(Default)]
pub(crate) struct Scheduler {
    arena: V,
    rules: V,
    speeds: HashMap<String, f64>,
    seats: Vec<Seat>,
    patrols: HashMap<String, Patrol>,
    fields: HashMap<(String, u64, u64, bool, bool), Field>,
    routes: HashMap<(String, bool), Nav>,
    interval: u64,
    last: Option<u64>,
    held: V,
    orders: V,
}
fn key(r: &V) -> (String, u64, u64, bool, bool) {
    (
        r["team"].as_str().unwrap().into(),
        r["model_slot"].as_u64().unwrap(),
        n(&r["radius"]).to_bits(),
        n(&r["step_climb_m"]) >= 0.2,
        yes(&r["transform_allowed"]),
    )
}
impl Scheduler {
    pub fn setup(&mut self, e: &Engine, q: &V) -> Result<V, String> {
        let interval = q["interval"]
            .as_u64()
            .filter(|&v| v > 0)
            .ok_or("invalid policy interval")?;
        let arena = json!(e.arena);
        if e.season != 2027 || !yes(&arena["field_geometry"]["player_terrain"]) {
            return Err("built-in controllers require 2027 player terrain".into());
        }
        let mut seats = vec![];
        for s in list(&q["seats"]) {
            let robot = e
                .robots
                .iter()
                .find(|r| s["team"] == r.team && s["slot"] == r.slot)
                .ok_or("unknown seat")?;
            let ground = match robot.role.as_str() {
                "sentry" | "infantry" if s["kind"] == "ground" => Some(Ground::default()),
                "heavy" if s["kind"] == "heavy" => None,
                _ => return Err("unsupported seat".into()),
            };
            seats.push(Seat {
                team: robot.team.clone(),
                slot: robot.slot,
                ground,
            });
        }
        let config = rmuc_sim::config();
        let speeds = config
            .robot_designs
            .into_iter()
            .map(|(id, d)| (id, d["muzzle_speed_mps"].as_f64().unwrap_or(25.)))
            .collect();
        *self = Self {
            interval,
            arena,
            rules: config.rulebook_2027,
            speeds,
            seats,
            orders: q["orders"].clone(),
            held: json!({"red":{},"blue":{}}),
            ..Self::default()
        };
        Ok(json!({"ready":true}))
    }
    pub fn plan(&mut self, e: &Engine, workers: usize) -> Result<V, String> {
        if self.interval == 0 {
            return Err("built-in scheduler not initialized".into());
        }
        let due = e.tick % self.interval == 0 && self.last != Some(e.tick);
        let mut vision = json!({});
        let mut heavy = vec![];
        if due {
            // Sample independent cameras from a single immutable tick. Retain
            // ordering so each state transition uses its own observation.
            let observe = |group: &[Seat]| {
                group
                    .iter()
                    .map(|s| e.observation_without_arena(&s.team, Some(&[s.slot])))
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
            for (seat, mut o) in self.seats.iter_mut().zip(views) {
                let team = seat.team.as_str();
                let slot = seat.slot.to_string();

                vision[team][&slot] = o["vision"][&slot]["enemies"].clone();
                if let Some(g) = &mut seat.ground {
                    let r = list(&o["robots"])
                        .iter()
                        .find(|r| r["slot"] == seat.slot)
                        .ok_or("missing controlled robot")?;
                    let field = self
                        .fields
                        .entry(key(r))
                        .or_insert_with(|| Field::new(&self.arena, r));
                    let speed = self
                        .speeds
                        .get(&r["model_slot"].to_string())
                        .copied()
                        .unwrap_or(25.);
                    self.held[team][&slot] =
                        g.decide(field, &o, r, &self.arena, &self.rules, speed);
                } else {
                    // Only forward the carrier inputs. Exclude static rule/model data,
                    // telemetry and the other seats' camera results from the host pipe.
                    o.as_object_mut().unwrap().retain(|k, _| {
                        matches!(
                            k.as_str(),
                            "team"
                                | "time"
                                | "controlled_ids"
                                | "robots"
                                | "teams"
                                | "positions"
                                | "bases"
                                | "outposts"
                                | "enemies"
                                | "assemblies"
                        )
                    });
                    heavy.push(o);
                }
            }
            self.last = Some(e.tick);
        }
        let mut result = json!({"due":due,"actions":self.held,"orders":self.orders});
        result["vision"] = vision;
        result["heavy"] = V::Array(heavy);
        Ok(result)
    }
    pub fn hold(&mut self, q: &V) -> Result<V, String> {
        for s in self.seats.iter().filter(|s| s.ground.is_none()) {
            let team = s.team.as_str();
            let slot = s.slot.to_string();
            let action = &q["actions"][team][&slot];
            if !action.is_object() {
                return Err("missing heavy command".into());
            }
            self.held[team][&slot] = action.clone();
        }
        Ok(json!({"actions":self.held}))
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
            .or_insert_with(|| Field::new(&self.arena, &r));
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
                return Ok(json!({"patrol":true,"motion":p.movement(field,&r,e.tick)}));
            }
        }
        let allies: Vec<_> = e
            .robots
            .iter()
            .filter(|m| m.team == robot.team)
            .map(|m| json!(m))
            .collect();
        let motion = nav.drive(
            field,
            &r,
            goal,
            e.time(),
            &allies.iter().collect::<Vec<_>>(),
        );
        Ok(json!({"motion":motion,"cross":nav.crossing.is_some()}))
    }
}
