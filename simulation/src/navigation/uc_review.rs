//! Offline full-clock regression. No sleep, physics shortcuts or player files.
use super::{routes::*, Scheduler};
use rmuc_sim::{Deployment, Engine};
use serde_json::json;
use std::collections::BTreeMap;

#[derive(Default, serde::Serialize)]
struct Stats {
    home_ticks: u64,
    away_ticks: u64,
    occupied_ticks: [u64; 2],
    handovers: [u64; 2],
    retained_handovers: [u64; 2],
    pincer_ticks: u64,
    hits: usize,
    damage: f64,
    crossfire: usize,
    crossings: BTreeMap<String, usize>,
    steps: usize,
    jumps: usize,
    #[serde(skip)]
    anchor: [Option<(String, u64)>; 2],
    #[serde(skip)]
    last_loss: [u64; 2],
    #[serde(skip)]
    recent: BTreeMap<String, BTreeMap<String, (u64, P)>>,
}
impl Stats {
    fn sample(&mut self, e: &Engine, team: &str, other: &str) {
        for (i, side) in [team, other].into_iter().enumerate() {
            let p = &e.positions[&format!("{side}_outpost")];
            if p.controller != team {
                self.last_loss[i] = e.tick;
            }
            if p.controller == team && p.control == "full" {
                if i == 0 {
                    self.home_ticks += 1;
                } else {
                    self.away_ticks += 1;
                }
            }
            let mut on = e.robots.iter().filter(|r| {
                r.team == team
                    && r.alive
                    && !r.weak
                    && p.zones.iter().any(|z| e.zones[z].occupants.contains(&r.id))
            });
            if let Some(first) = on.next() {
                self.occupied_ticks[i] += 1;
                if let Some((id, tick)) = &mut self.anchor[i] {
                    if *id == first.id || on.any(|r| r.id == *id) {
                        *tick = e.tick;
                        continue;
                    }
                    if e.tick - *tick <= 100 {
                        self.handovers[i] += 1;
                        if self.last_loss[i] < *tick {
                            self.retained_handovers[i] += 1;
                        }
                    }
                }
                self.anchor[i] = Some((first.id.clone(), e.tick));
            }
        }
        for v in &e.events {
            if v["type"] == "hit" && v["team"] == team && n(&v["damage"]) > 0. {
                let Some(target) = e
                    .robots
                    .iter()
                    .find(|r| v["robot"] == r.id && r.team == other)
                else {
                    continue;
                };
                let Some(src) = e
                    .robots
                    .iter()
                    .find(|r| v["source"] == r.id && r.team == team)
                else {
                    continue;
                };
                self.hits += 1;
                self.damage += n(&v["damage"]);
                let d = [src.x - target.x, src.y - target.y];
                let hits = self.recent.entry(target.id.clone()).or_default();
                // Count disjoint pairs within two seconds, >=45 degrees at the victim.
                if hits.iter().any(|(id, (tick, a))| {
                    *id != src.id
                        && e.tick - *tick <= 40
                        && dot(*a, d) <= std::f64::consts::FRAC_1_SQRT_2 * len(*a) * len(d)
                }) {
                    self.crossfire += 1;
                    hits.clear();
                } else {
                    hits.insert(src.id.clone(), (e.tick, d));
                }
            } else if e
                .robots
                .iter()
                .any(|r| r.team == team && v["robot"] == r.id)
            {
                match v["type"].as_str() {
                    Some("jump") => self.jumps += 1,
                    Some("step_climb") => self.steps += 1,
                    Some("terrain_buff") => {
                        *self
                            .crossings
                            .entry(v["kind"].as_str().unwrap().into())
                            .or_default() += 1
                    }
                    _ => {}
                }
            }
        }
    }
}
const A: [u32; 5] = [2711, 2733, 305, 2761, 2771];
const B: [u32; 5] = [2712, 2736, 2737, 2761, 2774];
const C: [u32; 5] = [2711, 2735, 2734, 2761, 2775];
fn play(red: [u32; 5], blue: [u32; 5], seed: i64, script: Option<&str>) {
    let start = std::time::Instant::now();
    let teams = [("red", red), ("blue", blue)].map(|(team, models)| {
        (
            team.into(),
            [1, 3, 4, 6, 7]
                .into_iter()
                .zip(models)
                .map(|(slot, model)| Deployment { slot, model })
                .collect(),
        )
    });
    let mut e =
        Engine::new_with_terrain(seed, 420., "rmuc2027", Some(teams.into()), None, true).unwrap();
    e.configure_sentries_2027(None, None).unwrap();
    let seats:Vec<_>=e.robots.iter().filter(|r|r.role!="aerial").map(|r|
        json!({"team":r.team,"slot":r.slot,"kind":if r.role=="heavy" {"heavy"} else {"ground"}})).collect();
    let mut s = Scheduler::default();
    s.setup(&e, &json!({"interval":2,"seats":seats,"orders":{}}))
        .unwrap();
    let modes = json!({"red":{"6":"ai"},"blue":{"6":"ai"}});
    let mut stats = [Stats::default(), Stats::default()];
    // In the paired command run only the A lineup receives explicit orders.
    // Leave drone and dart automation identical in both runs.
    let mut switches = vec![];
    while e.status != "finished" {
        let mut q = json!({"commands":{"red":{},"blue":{}},"manual":{},"patrols":[]});
        if e.tick == 0 {
            q["commands"] = json!({"red":{},"blue":{},"player_drive":true,"player_field":true,
                "player_pickup_lift":true,"step_base_armor":true,"player_armor":"red"});
        }
        let switch = script.and_then(|team| {
            let mode = match e.tick {
                20 => "guard",
                1820 => "push",
                3620 => "pincer",
                6020 => "auto",
                _ => return None,
            };
            let request = format!("review-{team}-{}", e.tick);
            q["commands"]["commander"] = json!([{
                "team":team,"slot":6,"request_id":request,"action":{"tactic":mode}
            }]);
            Some((team, mode, request))
        });
        e.command_ai_hangars(&modes, &mut q["commands"]);
        s.step(&mut e, 1, &q).unwrap();
        if let Some((team, mode, request)) = switch {
            assert!(e.events.iter().any(|v| v["type"] == "commander_applied"
                && v["team"] == team
                && v["kind"] == "tactic"
                && v["request_id"] == request
                && v["mode"] == mode));
            switches.push(json!({"team":team,"mode":mode,"time":e.time()}));
        }
        if let Some(team) = script.filter(|_| matches!(e.tick, 23 | 1823 | 3623 | 6023)) {
            let jobs: BTreeMap<_, _> = e
                .robots
                .iter()
                .filter(|r| r.team == team && r.role != "aerial")
                .map(|r| (r.id.as_str(), s.commander.orders[&r.id].job))
                .collect();
            switches.last_mut().unwrap()["jobs"] = json!(jobs);
        }
        for (i, team) in ["red", "blue"].into_iter().enumerate() {
            let wings = s
                .commander
                .orders
                .iter()
                .filter(|(id, o)| {
                    matches!(o.job, "pin_low" | "pin_high")
                        && e.robots.iter().any(|r| r.id == **id && r.team == team)
                })
                .map(|(id, _)| id)
                .collect::<Vec<_>>();
            assert!(
                wings.len() <= 1,
                "{team} duplicate flank at tick {}: {wings:?}",
                e.tick
            );
            if e.robots.iter().any(|r| r.alive && wings.contains(&&r.id)) {
                stats[i].pincer_ticks += 1;
            }
        }
        stats[0].sample(&e, "red", "blue");
        stats[1].sample(&e, "blue", "red");
        if e.tick % 1200 == 0 {
            println!(
                "progress {seed} {} {}s {:?}",
                red[1],
                e.time(),
                e.robots
                    .iter()
                    .filter(|r| r.role != "aerial")
                    .map(|r| format!("{} {:.1},{:.1} {:.0}hp {}", r.id, r.x, r.y, r.hp, r.ammo))
                    .collect::<Vec<_>>()
            );
        }
        assert!(e.tick <= 8400);
    }
    let sides = ["red", "blue"].map(
        |t| json!({"kills":e.teams[t].kills,"control":e.teams[t].control,"base":e.bases[t].hp}),
    );
    println!(
        "UC_RESULT {}",
        json!({"red":red,"blue":blue,"seed":seed,"stats":stats,"sides":sides,"switches":switches,
        "winner":e.winner,"reason":e.reason,"ticks":e.tick,"wall_s":start.elapsed().as_secs_f64()})
    );
}
macro_rules! match_test {
    ($name:ident,$red:ident,$blue:ident,$seed:literal) => {
        #[test]
        #[ignore = "420s full RMUC match"]
        fn $name() {
            play($red, $blue, $seed, None);
        }
    };
}
match_test!(ab, A, B, 42);
match_test!(ba, B, A, 42);
match_test!(ac, A, C, 43);
match_test!(ca, C, A, 43);
match_test!(bc, B, C, 44);
match_test!(cb, C, B, 44);

#[test]
#[ignore = "paired 420s RMUC match with tactical orders"]
fn ab_orders() {
    play(A, B, 42, Some("red"));
}
#[test]
#[ignore = "paired 420s RMUC match with tactical orders"]
fn ba_orders() {
    play(B, A, 42, Some("blue"));
}
