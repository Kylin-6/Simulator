//! RMUC 2027 rules: lineups, inspection, economy, control, structures, aerial system,
//! heavy launcher, sentry postures, crossings and the timeout ranking.
use super::*;

fn match_() -> Engine {
    Engine::new(42, 420.0, "rmuc2027").unwrap()
}
fn robot(m: &Engine, id: &str) -> usize {
    m.robots.iter().position(|r| r.id == id).unwrap()
}
fn place(m: &mut Engine, i: usize, x: f64, y: f64) {
    let r = &mut m.robots[i];
    r.x = x;
    r.y = y;
    r.z = height_at(&m.court, x, y);
}
fn zone_center(m: &Engine, id: &str) -> [f64; 2] {
    let z = m.court.zones.iter().find(|z| z.id == id).unwrap();
    if z.polygon.is_empty() {
        return [z.x, z.y];
    }
    let n = z.polygon.len() as f64;
    [z.polygon.iter().map(|p| p[0]).sum::<f64>() / n, z.polygon.iter().map(|p| p[1]).sum::<f64>() / n]
}
fn lineup(models: &[(u32, u32)]) -> Option<BTreeMap<String, Vec<Deployment>>> {
    let list: Vec<Deployment> = models.iter().map(|(slot, model)| Deployment { slot: *slot, model: *model }).collect();
    Some([("red".into(), list.clone()), ("blue".into(), list)].into())
}
/// One lethal 17 mm hit, so death-time rules can be checked without driving the chassis.
fn slain(m: &mut Engine, id: &str) {
    let i = robot(m, id);
    m.robots[i].hp = 5.0;
    let r = m.robots[i].clone();
    let face = [r.x + r.chassis_size_m[0] / 2.0, r.y, r.z + r.armor_center_z_m];
    let p = Projectile { id: 1, source: "blue-4".into(), team: "blue".into(), role: "infantry".into(),
        x: face[0] + 0.2, y: face[1], z: face[2], vx: -25.0, vy: 0.0, vz: 0.0, remaining: 1.0, damage: 20.0,
        radius: 0.0084, deployed: false };
    m.robot_hit_2027(i, &p, face[0], face[1], face[2]);
}

#[test]
fn an_infantry_chassis_never_drives_faster_than_the_rulebook_cap() {
    let rules = &config().rulebook_2027["speed_limits"]["infantry_mps"].as_f64().unwrap();
    assert_eq!(*rules, 5.0);
    for model in [305, 2733, 2734, 2735, 2736, 2737, 2738] {
        let m = Engine::new_with_lineups(42, 420.0, "rmuc2027", lineup(&[(1, 2711), (3, model), (4, 2733), (6, 2761), (7, 2771)])).unwrap();
        let r = &m.robots[robot(&m, "red-3")];
        assert!(r.speed_reference_mps <= 5.0, "{model}: {} m/s", r.speed_reference_mps);
    }
    let m = match_();
    assert_eq!(m.robots[robot(&m, "red-3")].speed_reference_mps, 5.0);
}

#[test]
fn every_wheel_legged_chassis_holds_its_pitch_through_a_hard_start_and_stop() {
    // 急停急走: full-stick launch straight into full-stick brake. The balance loop used to run out
    // of torque long before the drive ran out of force, so the hull pitched 14-16 degrees; the
    // attitude budget now caps the drive where the loop still has authority, and the legs push
    // back outside the envelope. Measured over the whole manoeuvre, the hull stays inside the
    // envelope the config asks for plus the loop's overshoot.
    for model in [305, 2735] {
        let mut m = Engine::new_with_lineups(
            42, 420.0, "rmuc2027",
            lineup(&[(1, 2711), (3, model), (4, 2733), (6, 2761), (7, 2771)]),
        ).unwrap();
        let i = robot(&m, "red-3");
        // An empty stretch of the blue half: the manoeuvre is limited by the chassis, not by a wall.
        place(&mut m, i, 22.0, 11.5);
        m.robots[i].heading = 0.0;
        m.robots[i].aim = 0.0;
        m.robots[i].quaternion = [0.0, 0.0, 0.0, 1.0];
        m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
        let hold = config().robot_designs[&model.to_string()]["pitch_hold_rad"].as_f64().unwrap();
        let mut worst: f64 = 0.0;
        for tick in 0..60 {
            // One second of full throttle followed by two seconds of braking.
            let move_x = if tick < 20 { 1.0 } else { 0.0 };
            let commands = json!({"red":{"3":{"move":[move_x,0.0],"heading":0.0,"brake":tick>=20}}});
            m.step(&commands);
            let r = &m.robots[i];
            let q = r.quaternion;
            // Body x-axis pitch: asin of its z component, the same measure the balance loop uses.
            let pitch = (2.0 * (q[0] * q[2] - q[1] * q[3])).clamp(-1.0, 1.0).asin();
            worst = worst.max(pitch.abs());

        }
        // The envelope plus the loop's overshoot. Without it the same manoeuvre peaked at 34.8
        // degrees; with it every wheel-legged chassis stays under 7.8.
        let limit = hold + 0.05;
        assert!(worst <= limit, "{model}: peak pitch {:.3} rad ({:.1}°) over a limit of {:.3}", worst, worst.to_degrees(), limit);
    }
}

#[test]
fn every_wheel_legged_infantry_answers_its_throttle_30_percent_slower() {
    // The legged infantry are meant to be deliberate rather than twitchy: their drive response is
    // scaled to 1/1.3, so both the ramp up and the stop take 30 % longer than a wheeled chassis.
    let rules = config();
    for model in [305, 2735] {
        let d = &rules.robot_designs[&model.to_string()];
        let scale = d["drive_response_scale"].as_f64().unwrap_or(1.0);
        assert!((scale - 1.0 / 1.3).abs() < 5e-3, "{model}: response scale {scale}");
        assert!(d["chassis_type"] == "wheel_legged", "{model} must be a legged chassis");
    }
    // A wheeled infantry keeps its own response; nothing else in the field is affected.
    assert!(rules.robot_designs["2733"].get("drive_response_scale").is_none());
    assert!(rules.robot_designs["2711"].get("drive_response_scale").is_none());
}

#[test]
fn default_lineup_fields_heavy_infantry_sentry_and_aerial_system() {
    let m = match_();
    assert_eq!(m.season, 2027);
    let slots: Vec<u32> = m.robots.iter().filter(|r| r.team == "red").map(|r| r.slot).collect();
    assert_eq!(slots, vec![1, 3, 4, 6, 7]);
    let heavy = &m.robots[robot(&m, "red-1")];
    assert_eq!((heavy.role.as_str(), heavy.design_slot(), heavy.hp, heavy.launcher.as_str()), ("heavy", 2711, 400.0, "locked"));
    assert_eq!(heavy.speed_reference_mps, 2.5);
    let sentry = &m.robots[robot(&m, "red-7")];
    assert_eq!((sentry.role.as_str(), sentry.hp, sentry.ammo, sentry.max_heat, sentry.posture.as_str()), ("sentry", 400.0, 300, 260.0, "move"));
    let aerial = &m.robots[robot(&m, "red-6")];
    assert_eq!((aerial.role.as_str(), aerial.drones.len()), ("aerial", 4));
    assert!(aerial.drones.iter().all(|d| d.state == "docked"));
    assert_eq!((m.bases["red"].max_hp, m.outposts["red"].max_hp), (10000.0, 1000.0));
    assert_eq!(m.teams["red"].energy_units_left, Some(6));
    for id in ["red_outpost", "red_base", "blue_outpost", "blue_base"] {
        let p = &m.positions[id];
        assert_eq!((p.control.as_str(), p.controller.as_str()), ("full", p.owner.as_str()));
    }
    assert_eq!(m.snapshot()["rules"], "rmuc-2027-v1.1.0-soul-v1");
}

#[test]
fn every_wheel_legged_infantry_model_supports_step_climbing() {
    let designs = config().robot_designs;
    let infantry: Vec<_> = designs.values()
        .filter(|design| design["role"] == "infantry" && design["chassis_type"] == "wheel_legged")
        .collect();
    let models = [305, 2735];
    assert_eq!(infantry.len(), models.len());
    for design in infantry {
        assert_eq!(design["step_climb_m"], 0.2, "{}", design["slot"]);
        assert_eq!(design["capabilities"]["step_climb_m"], 0.2, "{}", design["slot"]);
    }
    for model in models {
        let mut m = Engine::new_with_lineups(
            42,
            30.0,
            "rmuc2027",
            lineup(&[(1, 2711), (3, model), (4, 2733), (6, 2761), (7, 2771)]),
        ).unwrap();
        assert_eq!(m.robots[robot(&m, "red-3")].step_climb_m, 0.2, "model {model}");
        m.step(&json!({"red":{"3":{"climb":1.0}}}));
        assert!(
            !m.events.iter().any(|event| event["type"] == "invalid_action"),
            "model {model} rejected the X step-climb command"
        );
    }
}

#[test]
fn heavy_translation_keeps_its_speed_while_turning_at_50w() {
    // Speed is sampled while the chassis still has clear ground ahead: the corner of the field is
    // only a few metres away, and a longer run measures the wall, not the turning cost.
    let speed = |yaw_rate: f64| {
        let mut m = match_();
        let i = robot(&m, "red-1");
        place(&mut m, i, 6.0, 1.5);
        for _ in 0..40 {
            m.step(&json!({"red":{"1":{"move":[1.0,0.0],"power":50.0,"yaw_rate":yaw_rate}}}));
        }
        m.robots[i].vx.hypot(m.robots[i].vy)
    };
    let straight = speed(0.0);
    let gentle = speed(0.8);
    let turning = speed(2.0);
    eprintln!("straight {straight:.3} / yaw 0.8 {gentle:.3} / yaw 2.0 {turning:.3} m/s");
    assert!(straight <= 2.5 + 0.02, "straight-line speed was {straight:.3} m/s");
    // A heavy chassis pays for its yaw rate: a hard turn must bleed ground speed, a gentle one less.
    assert!(turning < straight * 0.85, "turning speed {turning:.3} m/s barely lost anything off {straight:.3} m/s");
    assert!(turning > straight * 0.3, "turning speed {turning:.3} m/s collapsed against {straight:.3} m/s");
    assert!(gentle < straight * 0.98, "even a slow turn must cost something: {gentle:.3} vs {straight:.3}");
    assert!(gentle > turning, "a slow turn ({gentle:.3}) must cost less than a fast one ({turning:.3})");
}

#[test]
fn only_the_heavy_robot_pays_for_turning() {
    // The turning cost is a heavy-robot property. Every other design must be untouched by it, so
    // the parameter cannot silently change infantry or sentry handling.
    let designs = config().robot_designs;
    let paying: Vec<u32> = designs.values()
        .filter(|design| design.get("turn_speed_loss_per_rad_s").and_then(Value::as_f64).unwrap_or(0.0) > 0.0)
        .map(|design| design["slot"].as_u64().unwrap() as u32)
        .collect();
    assert_eq!(paying, vec![2711, 2712], "only the 2027 heavy designs pay for turning");
    for slot in paying {
        assert_eq!(designs[&slot.to_string()]["turn_speed_loss_per_rad_s"], 0.6, "{slot}");
    }
}

#[test]
fn a_team_can_only_deploy_one_aerial_system() {
    let twice = Engine::new_with_lineups(42, 10.0, "rmuc2027", lineup(&[(1, 2761), (2, 2761)]));
    assert!(twice.err().unwrap().contains("one aerial system"));
}

#[test]
fn coins_follow_the_2027_schedule() {
    let mut m = match_();
    m.tick = 20;
    m.step(&json!({}));
    assert_eq!(m.teams["red"].resources, 800.0);
    m.tick = 1220;
    m.step(&json!({}));
    assert_eq!(m.teams["red"].resources, 900.0);
    m.tick = 7220;
    m.step(&json!({}));
    assert_eq!(m.teams["red"].resources, 1200.0);
}

#[test]
fn occupying_an_outpost_position_takes_temporary_control_and_strips_the_base_defense() {
    let mut m = match_();
    let blue = robot(&m, "blue-3");
    // The polygon centroid is inside the outpost. Park on the highland
    // between the card's straight edge and the octagonal pedestal instead.
    let card = m.court.zones.iter().find(|z| z.id == "red_outpost").unwrap();
    let pedestal = m.court.terrain.iter().find(|t| t.id == "red_outpost_pedestal").unwrap();
    let [a, b] = [card.polygon[0], card.polygon[1]];
    let spot = [(a[0] + b[0]) / 2., (a[1] + pedestal.y) / 2.];
    place(&mut m, blue, spot[0], spot[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    assert_eq!(m.structure_defense("red", false), 1.0);
    for _ in 0..140 {
        m.step(&json!({}));
        assert!(m.raw_zone_2027(blue, "outpost", Some("red")));
        if m.positions["red_outpost"].control == "temporary" {
            break;
        }
    }
    let p = &m.positions["red_outpost"];
    assert_eq!((p.control.as_str(), p.controller.as_str()), ("temporary", "blue"));
    assert_eq!(m.structure_defense("red", false), 0.0);
    assert!(m.fortress_active("red"));
    // An empty point never reverts on its own.
    place(&mut m, blue, 20.0, 7.5);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..200 {
        m.step(&json!({}));
    }
    let p = &m.positions["red_outpost"];
    assert_eq!((p.control.as_str(), p.controller.as_str()), ("temporary", "blue"));
    let red = robot(&m, "red-3");
    place(&mut m, red, spot[0], spot[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..100 { m.step(&json!({})); }
    assert_eq!(m.positions["red_outpost"].control, "full");
    assert_eq!(m.positions["red_outpost"].controller, "red");
}

#[test]
fn a_destroyed_outpost_is_rebuilt_for_the_team_that_takes_full_control() {
    let mut m = match_();
    m.outposts.get_mut("red").unwrap().hp = 0.0;
    m.outposts.get_mut("red").unwrap().ever_destroyed = true;
    m.outpost_destroyed("red");
    assert_eq!(m.positions["red_outpost"].control, "temporary");
    assert_eq!(m.positions["red_outpost"].controller, "red");
    let blue = robot(&m, "blue-3");
    let card = m.court.zones.iter().find(|z| z.id == "red_central").unwrap();
    let (x, y) = (card.x, card.y);
    assert!(point_in_polygon(x, y, &card.polygon));
    place(&mut m, blue, x, y);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..120 {
        m.step(&json!({}));
    }
    let p = &m.positions["red_outpost"];
    assert_eq!((p.control.as_str(), p.controller.as_str()), ("full", "blue"));
    let o = &m.outposts["red"];
    assert_eq!((o.hp, o.owner.as_deref()), (500.0, Some("blue")));
    // Holding both outpost positions builds control degree for blue.
    for _ in 0..40 {
        m.step(&json!({}));
    }
    assert!(m.teams["blue"].control.unwrap() >= 2);
    assert_eq!(m.teams["red"].control.unwrap(), 0);
}

#[test]
fn an_aerial_robot_strike_damages_enemy_outpost_armor_and_wears_its_guard() {
    let mut m = match_();
    m.tick = 3620; // outposts stop rotating after 3 minutes
    let a = robot(&m, "blue-6");
    m.step(&json!({"blue":{"6":{"drones":{"1":{"launch":true}}}}}));
    let plate = Engine::structure_plates_2027(&m.outposts["red"], true)[0];
    let n = plate.normal;
    let start = [plate.center[0] + n[0] * 0.5, plate.center[1] + n[1] * 0.5, plate.center[2]];
    let speed = 3.0;
    m.robots[a].drones[0].ready_at_outpost("red", start);
    m.physics.as_mut().unwrap().place_drone(a, 0, start, [-n[0] * speed, -n[1] * speed, 0.0]);
    let before = m.outposts["red"].hp;
    let guard = m.robots[a].drones[0].integrity;
    let mut struck = false;
    for _ in 0..20 {
        m.step(&json!({"blue":{"6":{"drones":{"1":{"move":[-n[0],-n[1],0.0]}}}}}));
        struck |= m.events.iter().any(|e| e["type"] == "drone_strike" && e["valid"] == true);
        if struck {
            break;
        }
    }
    assert!(struck, "{:?}", m.robots[a].drones[0].z);
    assert_eq!(m.outposts["red"].hp, before - 200.0);
    assert_eq!(m.robots[a].drones[0].integrity, guard - 1.0);
    assert_eq!(m.teams["blue"].attack_damage, 200.0);
}

#[test]
fn the_heavy_launcher_installs_online_before_its_first_shot() {
    let mut m = match_();
    let h = robot(&m, "red-1");
    m.teams.get_mut("red").unwrap().completed_difficulties = vec![1, 2, 3];
    m.step(&json!({}));
    assert_eq!(m.robots[h].launcher, "unlocked");
    let dock = m.court.zones.iter().find(|z| z.id == "red_workbench").map(|z| [z.x, z.y]).unwrap();
    place(&mut m, h, dock[0], dock[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..300 {
        m.step(&json!({"red":{"1":{"install_launcher":true,"brake":true}}}));
        if m.robots[h].launcher == "installed" { break; }
    }
    assert_eq!(m.robots[h].launcher, "installed");
    assert_eq!(m.robots[h].max_hp, 600.);
    assert!(m.events.iter().any(|e| e["type"] == "launcher_installed"));
    m.robots[h].ammo = 3;
    m.step(&json!({"red":{"1":{"fire":true,"aim":0.0,"pitch":0.1,"brake":true}}}));
    assert_eq!(m.robots[h].ammo, 2);
    assert_eq!(m.robots[h].max_hp, 600.0);
    assert_eq!(m.robots[h].max_heat, 300.0);
    assert_eq!(m.robots[h].heat, 100.);
    assert!(m.projectiles.iter().any(|p| p.source == "red-1" && p.damage == 200.));
}

#[test]
fn launcher_unlocks_earlier_for_the_team_that_falls_behind() {
    let mut m = match_();
    m.bases.get_mut("red").unwrap().hp = 7500.0; // blue leads by 2500 HP: 300 - 50 = 250 s
    m.step(&json!({}));
    assert_eq!(m.teams["red"].launcher_unlock_s, Some(250.0));
    assert_eq!(m.teams["blue"].launcher_unlock_s, Some(300.0));
    m.tick = 250 * 20;
    m.step(&json!({}));
    assert_eq!(m.robots[robot(&m, "red-1")].launcher, "unlocked");
    assert_eq!(m.robots[robot(&m, "blue-1")].launcher, "locked");
}

#[test]
fn a_locked_heavy_fits_early_but_cannot_fire_until_the_unlock() {
    let mut m = match_();
    let h = robot(&m, "red-1");
    m.step(&json!({}));
    assert_eq!(m.robots[h].launcher, "locked");
    let dock = m.court.zones.iter().find(|z| z.id == "red_workbench").map(|z| [z.x, z.y]).unwrap();
    place(&mut m, h, dock[0], dock[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    // Installing is allowed at any time in the match, before the rules' unlock.
    for _ in 0..300 {
        m.step(&json!({"red":{"1":{"install_launcher":true,"brake":true}}}));
        if m.robots[h].launcher == "fitted" {
            break;
        }
    }
    assert_eq!(m.robots[h].launcher, "fitted");
    assert!(m.teams["red"].launcher_unlock_s.unwrap() > 200.0);
    // …but the trigger stays dead while the team has not unlocked it: no round leaves the magazine.
    m.robots[h].ammo = 5;
    for _ in 0..40 {
        m.step(&json!({"red":{"1":{"fire":true,"aim":0.0,"pitch":0.1,"brake":true}}}));
    }
    assert_eq!(m.robots[h].ammo, 5);
    assert!(!m.events.iter().any(|e| e["type"] == "shot" && e["robot"] == "red-1"));
    assert_eq!(m.robots[h].launcher, "fitted");
    // The pre-fitted module goes online as soon as difficulty 3 unlocks it.
    m.teams.get_mut("red").unwrap().completed_difficulties = vec![1, 2, 3];
    for _ in 0..20 {
        m.step(&json!({"red":{"1":{"fire":true,"aim":0.0,"pitch":0.1,"brake":true}}}));
        if m.robots[h].ammo < 5 {
            break;
        }
    }
    assert!(m.events.iter().any(|e| e["type"] == "shot" && e["robot"] == "red-1"));
    assert_eq!(m.robots[h].launcher, "installed");
}

#[test]
fn sentry_postures_trade_power_cooling_and_protection() {
    let mut m = match_();
    let s = robot(&m, "red-7");
    m.step(&json!({}));
    assert_eq!(m.robots[s].power_limit, 150.0); // move posture: 100 W x 1.5
    assert_eq!(m.robots[s].vulnerability, 0.25);
    m.tick = 200;
    m.step(&json!({"red":{"7":{"posture":"attack"}}}));
    assert_eq!(m.robots[s].posture, "attack");
    assert_eq!((m.robots[s].power_limit, m.robots[s].cooling_multiplier), (50.0, 3.0));
    m.step(&json!({"red":{"7":{"posture":"defense"}}}));
    assert_eq!(m.robots[s].posture, "attack", "5 s switch cooldown");
    m.tick = 320;
    m.step(&json!({"red":{"7":{"posture":"defense","posture_enhanced":true}}}));
    assert_eq!((m.robots[s].posture.as_str(), m.robots[s].posture_enhanced), ("defense", true));
    assert_eq!(m.robots[s].defense_buff, 1.0);
    for _ in 0..320 {
        m.step(&json!({}));
    }
    assert!(!m.robots[s].posture_enhanced, "15 s enhanced budget");
    assert_eq!(m.robots[s].defense_buff, 0.5);
}

#[test]
fn sentry_collects_one_hundred_rounds_per_minute_at_its_supply_area() {
    let mut m = match_();
    let s = robot(&m, "red-7");
    m.tick = 20 * 125;
    let supply = zone_center(&m, "red_supply");
    place(&mut m, s, supply[0], supply[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    m.step(&json!({}));
    assert_eq!(m.robots[s].ammo, 500);
    m.step(&json!({}));
    assert_eq!(m.robots[s].ammo, 500);
}

// Rulebook p.74: death clears the shot heat and hands the chassis a buffer full to its ceiling.
#[test]
fn a_destroyed_chassis_clears_its_heat_and_refills_the_buffer() {
    let mut m = match_();
    let i = robot(&m, "red-3");
    let capacity = m.rules["power"]["buffer_capacity_j"].as_f64().unwrap();
    m.robots[i].heat = m.robots[i].max_heat;
    m.robots[i].buffer_energy_j = 0.0;
    slain(&mut m, "red-3");
    assert!(!m.robots[i].alive);
    assert_eq!(m.robots[i].heat, 0.0);
    assert_eq!(m.robots[i].buffer_energy_j, capacity);
}

// Rulebook p.74 worked example: 120 s left and two paid revives already taken -> 10 + 30 + 40 = 80.
#[test]
fn the_free_revive_bar_matches_the_published_formula() {
    let mut m = match_();
    let i = robot(&m, "red-3");
    m.robots[i].instant_revives = 2;
    m.tick = 20 * 300;
    slain(&mut m, "red-3");
    assert_eq!(m.robots[i].respawn_required, 80.0);
    // Each paid revive taken earlier adds its own 20 s to the next bar.
    let j = robot(&m, "red-4");
    m.robots[j].instant_revives = 3;
    slain(&mut m, "red-4");
    assert_eq!(m.robots[j].respawn_required, 100.0);
}

// Rulebook p.74: 1 point per second, 4 while on the supply buff card or with the own base below 4000.
#[test]
fn the_revive_bar_runs_four_times_faster_at_supply_or_below_four_thousand_base_hp() {
    let mut m = match_();
    let i = robot(&m, "red-3");
    slain(&mut m, "red-3");
    m.robots[i].respawn_required = 1000.0;
    m.robots[i].zone_contacts.clear();
    m.bases.get_mut("red").unwrap().hp = 4000.0;
    assert!(!m.contacted_zone_2027(i, "supply", Some("red")));
    m.step(&json!({}));
    assert!((m.robots[i].respawn_progress - 0.05).abs() < 1e-9, "4000 is not below the threshold");
    m.bases.get_mut("red").unwrap().hp = 3999.0;
    m.step(&json!({}));
    let fast = m.robots[i].respawn_progress;
    assert!((fast - 0.25).abs() < 1e-9, "below 4000 the bar runs at 4/s: {fast}");
    m.bases.get_mut("red").unwrap().hp = 10000.0;
    let supply = zone_center(&m, "red_supply");
    place(&mut m, i, supply[0], supply[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    m.step(&json!({}));
    assert!(m.contacted_zone_2027(i, "supply", Some("red")), "the supply card is detected");
    let before = m.robots[i].respawn_progress;
    m.step(&json!({}));
    let fast = m.robots[i].respawn_progress - before;
    assert!((fast - 0.2).abs() < 1e-9, "on the supply card the bar runs at 4/s: {fast}");
}

#[test]
fn a_remote_heal_order_lands_on_any_tick_and_says_why_it_was_refused() {
    // The cockpit sends the order once, on its own tick; the rules sample requests at 10 Hz. An
    // unsampled tick used to drop the order outright, which is why the heal "sometimes did
    // nothing" — and a refusal used to be silent, so a lost click looked identical.
    for tick in [10_u64, 11] {
        let mut m = match_();
        let i = robot(&m, "red-3");
        m.tick = tick;
        m.robots[i].last_damage_time = -1000.0;
        m.robots[i].last_shot_time = -1000.0;
        m.robots[i].hp = 60.0;
        m.teams.get_mut("red").unwrap().resources = 500.0;
        m.step(&json!({"red":{"3":{"move":[0.0,0.0],"remote_heal":true}}}));
        let ordered = m.events.iter().any(|e| e["type"] == "remote_heal_ordered");
        assert!(ordered, "a heal ordered on tick {tick} was dropped; events {:?}", m.events);
        assert!(m.robots[i].pending_heal.is_some(), "tick {tick}");
        // Damage after ordering must reduce the delivery to 60% × 0.75.
        m.bases.get_mut("red").unwrap().hp = 5000.0;
        let before = m.robots[i].hp;
        m.robots[i].pending_heal = Some(m.time());
        m.step(&json!({}));
        assert_eq!(m.robots[i].hp, (before + (m.robots[i].max_hp * 0.45).round()).min(m.robots[i].max_hp));
    }
    // In combat the order is refused with a reason instead of vanishing.
    let mut m = match_();
    let i = robot(&m, "red-3");
    m.robots[i].hp = 60.0;
    m.robots[i].last_damage_time = m.time();
    m.teams.get_mut("red").unwrap().resources = 500.0;
    m.step(&json!({"red":{"3":{"move":[0.0,0.0],"remote_heal":true}}}));
    let refusal = m.events.iter().find(|e| e["type"] == "heal_refused").cloned();
    assert!(refusal.is_some(), "a refused heal said nothing: {:?}", m.events);
    assert!(refusal.unwrap()["reason"].as_str().unwrap().contains("6 秒"));
    assert!(m.robots[i].pending_heal.is_none());
    assert_eq!(m.teams["red"].resources, 500.0, "a refused order must not charge the team");
}

#[test]
fn lost_base_hp_slows_respawn_and_remote_healing() {
    let mut m = match_();
    assert_eq!(m.logistics("red"), 1.0);
    m.bases.get_mut("red").unwrap().hp = 6000.0;
    assert!((m.logistics("red") - 0.8).abs() < 1e-12);
    let i = robot(&m, "red-3");
    let p = Projectile { id: 1, source: "blue-4".into(), team: "blue".into(), role: "infantry".into(), x: 0.0, y: 0.0, z: 0.0,
        vx: -25.0, vy: 0.0, vz: 0.0, remaining: 1.0, damage: 20.0, radius: 0.0084, deployed: false };
    m.robots[i].hp = 5.0;
    m.tick = 2000; // 100 s: (10 + 10) / 0.8 = 25
    let r = m.robots[i].clone();
    let (origin, _) = physics::muzzle(&r);
    let face = [r.x + r.chassis_size_m[0] / 2.0, r.y, r.z + r.armor_center_z_m];
    let _ = origin;
    m.robot_hit_2027(i, &Projectile { x: face[0] + 0.2, y: face[1], z: face[2], ..p }, face[0], face[1], face[2]);
    assert!(!m.robots[i].alive);
    assert_eq!(m.robots[i].respawn_required, 25.0);
}

#[test]
fn lost_base_hp_scales_supply_healing_once() {
    let mut m = match_();
    let i = robot(&m, "red-3");
    let spot = zone_center(&m, "red_supply");
    place(&mut m, i, spot[0], spot[1]);
    for _ in 0..4 {
        m.step(&json!({}));
    }
    assert!(m.contacted_zone_2027(i, "supply", Some("red")));
    m.bases.get_mut("red").unwrap().hp = 6000.0;
    m.robots[i].hp = 60.0;
    m.tick = 20;
    m.step(&json!({}));
    assert_eq!(m.robots[i].hp, 60.0 + (m.robots[i].max_hp * 0.08).round());
}

#[test]
fn lost_base_hp_scales_bandwidth_and_fpv_pixels_while_the_ui_stays_sharp() {
    let mut m = match_();
    assert_eq!(m.interaction_bandwidth_bytes("red"), 512);
    assert_eq!(m.fpv_video("red")["width"], 1920);
    assert!((m.fpv_video("red")["pixels_scale"].as_f64().unwrap() - 1.0).abs() < 1e-12);
    // λ = 1 − 4000/20000 = 0.8: 512 B → 409 B, and the picture keeps 0.64 × 1920×1080 pixels.
    m.bases.get_mut("red").unwrap().hp = 6000.0;
    assert_eq!(m.interaction_bandwidth_bytes("red"), 409);
    let video = m.fpv_video("red");
    assert_eq!((video["width"].as_u64(), video["height"].as_u64()), (Some(1536), Some(864)));
    assert!((video["pixels_scale"].as_f64().unwrap() - 0.64).abs() < 1e-12);
    let effects = &m.observation("red", Some(&[3]))["logistics_effects"];
    assert_eq!(effects["interaction_bandwidth_bytes"], 409);
    assert!((effects["respawn_time_scale"].as_f64().unwrap() - 1.25).abs() < 1e-12);
    assert!((effects["supply_heal_scale"].as_f64().unwrap() - 0.8).abs() < 1e-12);
    assert_eq!(effects["fpv_resolution"]["width"], 1536);
    // The other team's intact base is unaffected.
    assert_eq!(m.interaction_bandwidth_bytes("blue"), 512);
}

#[test]
fn a_fully_controlled_outpost_heals_at_half_the_supply_rate_and_clears_weakness() {
    let mut m = match_();
    let i = robot(&m, "red-3");
    // The centre lies inside the pedestal. Use the same accessible
    // card strip as the outpost control test.
    let card=m.court.zones.iter().find(|z|z.id=="red_outpost").unwrap();
    let pedestal=m.court.terrain.iter().find(|t|t.id=="red_outpost_pedestal").unwrap();
    let [a,b]=[card.polygon[0],card.polygon[1]];
    let spot=[(a[0]+b[0])/2.,(a[1]+pedestal.y)/2.];
    place(&mut m, i, spot[0], spot[1]);
    m.robots[i].last_shot_time = -1000.0;
    m.robots[i].last_damage_time = -1000.0;
    for _ in 0..4 {
        m.step(&json!({}));
    }
    assert!(m.contacted_zone_2027(i, "outpost", Some("red")));
    let cap = m.robots[i].max_hp;
    m.tick = 20;
    m.robots[i].hp = (cap * 0.25).round();
    let low = m.robots[i].hp;
    m.step(&json!({}));
    let gained = m.robots[i].hp - low;
    let expected = cap * 0.05;
    assert!((gained - expected).abs() <= 2.0, "outpost healed {gained:+}, expected about {expected:+} (half of the supply rate)");
    // The buff card also lifts weakness and the protection that came with it.
    m.robots[i].weak = true;
    m.robots[i].respawned_at = m.time() - 20.0;
    m.robots[i].invulnerable_until = m.time() + 30.0;
    for _ in 0..4 {
        m.step(&json!({}));
    }
    assert!(!m.robots[i].weak);
    assert!(m.robots[i].invulnerable_until <= m.time() + 1e-6);
}

#[test]
fn supercap_drain_includes_the_forty_percent_conversion_loss() {
    let mut m = match_();
    let i = robot(&m, "red-3");
    place(&mut m, i, 5.0, 7.5);
    m.robots[i].supercap_energy_j = 1500.0;
    let order = json!({"red": {"3": {"move": [1.0, 0.0], "heading": 0.0, "power": 200.0}}});
    for _ in 0..10 {
        m.step(&order);
    }
    let limit = m.robots[i].power_limit;
    let e0 = m.robots[i].supercap_energy_j;
    let before = m.robots[i].motor_power_w;
    m.step(&order);
    let drop = e0 - m.robots[i].supercap_energy_j;
    let motor = (before + m.robots[i].motor_power_w) / 2.0;
    let excess = motor - limit;
    assert!(excess > 10.0, "chassis drew only {motor} W against a {limit} W limit");
    let ideal = excess * DT;
    assert!(drop > ideal * 1.25, "supercap dropped {drop} J, near the loss-free {ideal} J");
    assert!(drop < ideal / 0.5, "supercap dropped {drop} J, beyond the 40% loss model of {ideal}");
}

#[test]
fn tunnel_cards_in_order_give_the_through_or_over_buffs() {
    for (cards, buff) in [(vec![0, 1, 2], "tunnel_through"), (vec![2, 0], "tunnel_over")] {
        let mut m = match_();
        let i = robot(&m, "red-4");
        for card in cards {
            let c = zone_center(&m, &format!("red_far_tunnel_{card}"));
            place(&mut m, i, c[0], c[1]);
            m.update_buffs_2027();
            m.tick += 4;
        }
        assert!(m.robots[i].crossing_buffs.contains_key(buff), "{buff}: {:?}", m.robots[i].crossing_buffs);
    }
}

#[test]
fn a_level_order_always_gets_an_answer_so_the_panel_never_looks_dead() {
    // Off the card: the order must be answered, not swallowed.
    let mut m = match_();
    let h = robot(&m, "red-1");
    place(&mut m, h, 3.0, 7.5);
    let command = json!({"red":{"1":{"assembly":1,"brake":true}}});
    let mut refused = Vec::new();
    for _ in 0..6 {
        m.step(&command);
        refused.extend(m.events.iter().filter(|e| e["type"] == "assembly_refused").map(|e| (e["reason"].as_str().unwrap_or("").to_string(), e["difficulty"].as_u64())));
    }
    assert!(refused.iter().any(|(reason, level)| reason == "outside_zone" && *level == Some(1)),
        "an order given off the card has to come back as outside_zone: {refused:?}");
    // Asking again repeats the order but not the explanation: one event per second, not per tick.
    let repeats = refused.iter().filter(|(reason, _)| reason == "outside_zone").count();
    assert!(repeats <= 3, "the refusal flooded the feed: {repeats} events in 6 ticks");

    // On the card with no unit the answer names what is missing, so a pilot knows what to fix.
    let mut m = match_();
    let h = robot(&m, "red-1");
    let frame = m.court.assembly_frames["red"]["origin"].as_array().unwrap().clone();
    let (ax, ay) = (frame[0].as_f64().unwrap(), frame[1].as_f64().unwrap());
    let z0 = m.court.assembly_frames["red"]["z0_m"].as_f64().unwrap();
    place(&mut m, h, ax, ay);
    m.robots[h].z = z0;
    m.robots[h].carried_units = 0;
    m.robots[h].heading = 0.0;
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    let mut reasons = Vec::new();
    for _ in 0..12 {
        m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
        reasons.extend(m.events.iter().filter(|e| e["type"] == "assembly_refused").map(|e| e["reason"].as_str().unwrap_or("").to_string()));
    }
    assert!(!reasons.is_empty(), "an order with no unit has to be answered, not ignored");
    assert!(reasons.iter().all(|r| ["no_unit", "outside_zone", "busy", "locked"].contains(&r.as_str())),
        "an unexplained refusal code: {reasons:?}");
}

#[test]
fn mining_one_unit_takes_the_deliberate_slow_arm_time() {
    // The arm works a grab at half rate: the sequence is a docking manoeuvre on a dispenser mouth,
    // not a fast flick. Pin the wall-clock cost so a future rate change has to update this test.
    let mut m = Engine::new_with_lineups(42, 420.0, "rmuc2027", lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2771)])).unwrap();
    let h = robot(&m, "red-1");
    let station = m.court.field_geometry["fixtures"].as_array().unwrap().iter()
        .find(|f| f["kind"] == "resource" && f["team"] == "red").unwrap().clone();
    let (point, dir) = (&station["pick_point"], &station["pick_dir"]);
    let (dx, dy) = (dir[0].as_f64().unwrap(), dir[1].as_f64().unwrap());
    place(&mut m, h, point[0].as_f64().unwrap() - dx * 0.60, point[1].as_f64().unwrap() - dy * 0.60);
    let r = &mut m.robots[h];
    r.heading = dy.atan2(dx);
    r.aim = r.heading;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    let command = json!({"red":{"1":{"pick_unit":true,"brake":true,"heading":dy.atan2(dx)}}});
    let mut ticks = 0;
    let mut carried = false;
    for _ in 0..600 {
        m.step(&command);
        ticks += 1;
        if m.robots[h].carried_units > 0 {
            carried = true;
            break;
        }
    }
    assert!(carried, "the grab never completed: {:?}", m.robots[h].unit_pickup.as_ref().map(|p| p.stage.clone()));
    let seconds = ticks as f64 * DT;
    // A full grab is four stages held for 0.4 / 0.7 / 0.6 / 0.8 s plus the joint travel. At half
    // rate it measures about 7 s; the previous rate finished the same grab in roughly half that,
    // so a value under 5 s means the arm is running too fast again.
    assert!(seconds > 5.0, "a grab took only {seconds:.2} s");
    assert!(seconds < 15.0, "a grab took {seconds:.2} s, far beyond the slow arm's budget");
}

#[test]
fn control_pairs_count_independent_uninterrupted_seconds() {
    let mut m = match_();
    m.positions.get_mut("blue_base").unwrap().controller = "red".into();
    m.positions.get_mut("blue_outpost").unwrap().controller = "red".into();
    for _ in 0..19 { m.step(&json!({})); }
    assert_eq!(m.teams["red"].control, Some(0));
    m.positions.get_mut("blue_outpost").unwrap().controller = "blue".into();
    m.step(&json!({}));
    assert_eq!(m.teams["red"].control, Some(3));
    m.positions.get_mut("blue_outpost").unwrap().controller = "red".into();
    for _ in 0..19 { m.step(&json!({})); }
    assert_eq!(m.teams["red"].control, Some(3));
    m.teams.get_mut("blue").unwrap().attack_damage = 100.0;
    m.duration = 2.0;
    m.step(&json!({}));
    assert_eq!(m.teams["red"].control, Some(7));
    assert_eq!(m.winner.as_deref(), Some("red"));
}

#[test]
fn winner_2027_follows_rule_5_8() {
    let mut m = match_();
    m.tick = (m.duration / DT) as u64;
    for r in &mut m.robots { r.hp = 100.0; r.alive = true; }
    m.bases.get_mut("red").unwrap().hp = 1.0;
    m.check_winner_2027();
    assert_eq!(m.winner, None);
    let i = robot(&m, "red-6");
    m.robots[i].hp += 1.0;
    m.check_winner_2027();
    assert_eq!(m.winner.as_deref(), Some("red"));
    m.robots[i].alive = false;
    m.check_winner_2027();
    assert_eq!(m.winner.as_deref(), Some("blue"));
    m.teams.get_mut("red").unwrap().attack_damage = 0.1;
    m.check_winner_2027();
    assert_eq!(m.winner.as_deref(), Some("red"));
    m.teams.get_mut("red").unwrap().control = Some(1);
    m.bases.get_mut("red").unwrap().hp = 0.0;
    m.check_winner_2027();
    assert_eq!(m.winner.as_deref(), Some("blue"));
    m.bases.get_mut("blue").unwrap().hp = 0.0;
    m.check_winner_2027();
    assert_eq!((m.winner, m.reason.as_deref()), (None, Some("base_destroyed")));
}

#[test]
fn timeout_ranks_control_degree_before_damage() {
    let mut m = Engine::new(42, 2.0, "rmuc2027").unwrap();
    m.teams.get_mut("red").unwrap().control = Some(3);
    m.teams.get_mut("blue").unwrap().attack_damage = 900.0;
    for _ in 0..40 {
        m.step(&json!({}));
    }
    assert_eq!((m.winner.as_deref(), m.reason.as_deref()), (Some("red"), Some("timeout")));
}

#[test]
fn the_2027_heavy_completes_a_level_one_assembly_physically() {
    let mut m = match_();
    let h = robot(&m, "red-1");
    let zone = m.court.zones.iter().find(|z| z.id == "red_assembly").unwrap().clone();
    place(&mut m, h, zone.x + 0.14, zone.y + 0.14);
    let r = &mut m.robots[h];
    r.heading = std::f64::consts::FRAC_PI_4;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    r.carried_units = 1;
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..500 {
        m.step(&json!({"red":{"1":{"assembly":1,"assembly_insert":true,"assembly_confirm":true,"brake":true}}}));
        if ["complete", "failed"].contains(&m.assemblies["red"].stage.as_str()) {
            break;
        }
    }
    assert_eq!(m.assemblies["red"].stage, "complete", "{}", m.assembly_snapshots()["red"]);
    assert_eq!(m.robots[h].level, 5);
    assert_eq!(m.robots[h].max_hp, 450.0);
    assert_eq!(m.teams["red"].tech_income, 40.0);
}

#[test]
fn every_heavy_picks_two_energy_units_at_the_resource_hub() {
    // The arm masts stand at the front corners beside the central gimbal; from the SDK's hub
    // approach (resource_pickup_point) each heavy still reaches the 0.70 m units.
    for model in [2711, 2712] {
        let mut m = Engine::new_with_lineups(42, 420.0, "rmuc2027", lineup(&[(1, model), (3, 2733), (4, 2734), (6, 2761), (7, 2771)])).unwrap();
        let h = robot(&m, "red-1");
        let station = m.court.field_geometry["fixtures"].as_array().unwrap().iter()
            .find(|f| f["kind"] == "resource" && f["team"] == "red").unwrap().clone();
        let (point, dir) = (&station["pick_point"], &station["pick_dir"]);
        let (dx, dy) = (dir[0].as_f64().unwrap(), dir[1].as_f64().unwrap());
        let reach = if model == 2712 { 0.48 } else { 0.60 };
        place(&mut m, h, point[0].as_f64().unwrap() - dx * reach, point[1].as_f64().unwrap() - dy * reach);
        let r = &mut m.robots[h];
        r.heading = dy.atan2(dx);
        r.aim = r.heading;
        r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
        m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
        for _ in 0..600 {
            m.step(&json!({"red":{"1":{"pick_unit":true,"brake":true,"heading":dy.atan2(dx)}}}));
            if m.robots[h].carried_units == 2 {
                break;
            }
        }
        assert_eq!(m.robots[h].carried_units, 2, "{model}: {:?}", m.robots[h].unit_pickup.as_ref().map(|p| p.stage.clone()));
        assert_eq!(m.teams["red"].energy_units_left, Some(4), "{model}");
    }
}

#[test]
fn a_heavy_carries_a_third_unit_in_its_gripper() {
    // Two bays fill first; the third unit the rules allow rides clamped in the gripper until a core
    // takes it, so the heavy can shuttle three cores back to back.
    let model = 2711;
    let mut m = Engine::new_with_lineups(42, 420.0, "rmuc2027", lineup(&[(1, model), (3, 2733), (4, 2734), (6, 2761), (7, 2771)])).unwrap();
    let h = robot(&m, "red-1");
    let station = m.court.field_geometry["fixtures"].as_array().unwrap().iter()
        .find(|f| f["kind"] == "resource" && f["team"] == "red").unwrap().clone();
    let (point, dir) = (&station["pick_point"], &station["pick_dir"]);
    let (dx, dy) = (dir[0].as_f64().unwrap(), dir[1].as_f64().unwrap());
    let reach = if model == 2712 { 0.48 } else { 0.60 };
    place(&mut m, h, point[0].as_f64().unwrap() - dx * reach, point[1].as_f64().unwrap() - dy * reach);
    let r = &mut m.robots[h];
    r.heading = dy.atan2(dx);
    r.aim = r.heading;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    let command = json!({"red":{"1":{"pick_unit":true,"brake":true,"heading":dy.atan2(dx)}}});
    for _ in 0..900 {
        m.step(&command);
        if m.robots[h].units_on_board() == 3 {
            break;
        }
    }
    assert_eq!(m.robots[h].carried_units, 2, "the bays fill before the gripper: {:?}", m.robots[h].unit_pickup.as_ref().map(|p| p.stage.clone()));
    assert!(m.robots[h].gripper_unit(), "the third unit has to stay in the gripper");
    assert_eq!(m.robots[h].unit_pickup.as_ref().map(|p| p.stage.as_str()), Some("carrying"));
    assert!(m.robots[h].unit_pickup.as_ref().unwrap().held);
    assert_eq!(m.robots[h].units_on_board(), 3);
    assert_eq!(m.teams["red"].energy_units_left, Some(3), "the third unit comes out of the team's stock");
    // Carrying across the field must not cancel the third unit, and asking again must not restart it.
    m.robots[h].x += 3.0;
    for _ in 0..20 {
        m.step(&json!({"red":{"1":{"brake":true}}}));
    }
    assert_eq!(m.robots[h].units_on_board(), 3, "a carried unit survives leaving the resource zone");
    m.step(&command);
    assert_eq!(m.robots[h].units_on_board(), 3, "a full robot cannot grab a fourth unit");
}

#[test]
fn a_grab_out_of_the_arms_reach_is_cancelled_instead_of_hanging_at_zero() {
    // The resource zone is 0.55 m around the hub, but the wrist can only arrive from the park
    // point one arm-length out. Standing at the zone edge used to start a grab whose tip never
    // reached the unit: the stage stayed "approaching" at 0 % for as long as the key was held.
    let mut m = Engine::new_with_lineups(42, 420.0, "rmuc2027", lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2771)])).unwrap();
    let h = robot(&m, "red-1");
    let station = m.court.field_geometry["fixtures"].as_array().unwrap().iter()
        .find(|f| f["kind"] == "resource" && f["team"] == "red").unwrap().clone();
    let (point, dir) = (&station["pick_point"], &station["pick_dir"]);
    let (dx, dy) = (dir[0].as_f64().unwrap(), dir[1].as_f64().unwrap());
    place(&mut m, h, point[0].as_f64().unwrap() - dx * 1.10, point[1].as_f64().unwrap() - dy * 1.10);
    let r = &mut m.robots[h];
    r.heading = dy.atan2(dx);
    r.aim = r.heading;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    let command = json!({"red":{"1":{"pick_unit":true,"brake":true,"heading":dy.atan2(dx)}}});
    m.step(&command);
    assert!(m.robots[h].unit_pickup.is_some(), "the grab starts inside the zone");
    // The arm now works at half rate, so the unreachable-grab window is twice as long: sample past
    // it instead of stopping at the old four-second mark.
    let mut cancelled = false;
    for _ in 0..240 {
        m.step(&command);
        if m.events.iter().any(|e| e["type"] == "unit_pickup_cancelled" && e["reason"] == "unreachable") {
            cancelled = true;
            break;
        }
    }
    assert!(cancelled, "an unreachable grab has to fail, not sit at {:?}", m.robots[h].unit_pickup.as_ref().map(|p| p.stage.clone()));
    assert!(m.robots[h].unit_pickup.is_none());
    assert_eq!(m.robots[h].carried_units, 0);
    assert_eq!(m.teams["red"].energy_units_left, Some(6), "a failed grab must not consume stock");
}

#[test]
fn launcher_fitting_restarts_when_the_heavy_robot_stops_asking_or_leaves_the_workbench() {
    let mut m = match_();
    let h = robot(&m, "red-1");
    m.teams.get_mut("red").unwrap().completed_difficulties = vec![1, 2, 3];
    m.step(&json!({}));
    let dock = m.court.zones.iter().find(|z| z.id == "red_workbench").map(|z| [z.x, z.y]).unwrap();
    place(&mut m, h, dock[0], dock[1]);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..6 {
        m.step(&json!({"red":{"1":{"install_launcher":true,"brake":true}}}));
    }
    assert_eq!(m.robots[h].launcher, "installing");
    assert!(m.robots[h].launcher_progress > 0.0);
    for _ in 0..4 {
        m.step(&json!({"red":{"1":{"brake":true}}}));
    }
    assert_eq!((m.robots[h].launcher.as_str(), m.robots[h].launcher_progress), ("unlocked", 0.0));
}

#[test]
fn launcher_single_arm_keeps_release_across_interruptions() {
    let mut m = match_();
    let h = robot(&m, "red-1");
    assert_eq!(m.robots[h].design_slot(), 2711);
    let [x, y] = zone_center(&m, "red_workbench");
    place(&mut m, h, x, y);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    let hold = json!({"red":{"1":{"install_launcher":true,"brake":true}}});
    let release = json!({"red":{"1":{"brake":true}}});
    for _ in 0..100 { m.step(&hold); }
    assert_eq!(m.robots[h].launcher_progress, 1.0 / 3.0);
    for _ in 0..4 { m.step(&release); }
    assert_eq!(m.robots[h].launcher_progress, 1.0 / 3.0);
    assert_eq!(m.robots[h].launcher, "locked");
    for _ in 0..24 { m.step(&hold); }
    assert!(m.robots[h].launcher_progress > 1.0 / 3.0);
    place(&mut m, h, x + 3.0, y);
    m.install_launcher(h);
    assert_eq!(m.robots[h].launcher_progress, 1.0 / 3.0);
    place(&mut m, h, x, y);
    for _ in 0..100 { m.step(&hold); }
    assert!(m.robots[h].initializing_launcher());
    place(&mut m, h, x + 3.0, y);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..98 { m.step(&release); }
    assert!(m.robots[h].initializing_launcher());
    for _ in 0..2 { m.step(&release); }
    assert_eq!(m.robots[h].launcher, "fitted");
    assert_eq!(m.robots[h].launcher_progress, 1.0);
}

#[test]
fn tunnel_passages_match_the_road_area_plan() {
    // Figure 4-35: the near-highland tunnel's 800 mm passage lies between its rail on the
    // central highland's edge and the far tunnel's north rail, which the tunnels share; the
    // road tunnel has only its portal posts, 800 mm apart, over the top of its ramp.
    let m = match_();
    let walls = |id: &str| m.court.obstacles.iter().filter(|w| w.id == id).cloned().collect::<Vec<_>>();
    let (near, far) = (walls("red_near_tunnel_side"), walls("red_far_tunnel_side"));
    assert_eq!((near.len(), far.len()), (1, 2));
    assert!((far[0].y - (near[0].y + near[0].h) - 0.8).abs() < 0.005, "near passage {}", far[0].y - near[0].y - near[0].h);
    assert!((far[1].y - (far[0].y + far[0].h) - 0.8).abs() < 0.005);
    assert!(walls("red_road_tunnel_side").is_empty());
    let posts = walls("red_road_tunnel_post");
    assert_eq!(posts.len(), 2);
    // Measure the clear opening. The two STEP posts have different widths.
    let (left,right) = if posts[0].x < posts[1].x { (&posts[0],&posts[1]) } else { (&posts[1],&posts[0]) };
    assert_eq!((left.rotation,right.rotation),(0.,0.));
    assert!((right.x - left.x - left.w - 0.8).abs() < 1e-6);
    let ramp = m.court.terrain.iter().find(|t| t.id == "red_road_tunnel_ramp").unwrap();
    // Heights above the tilted floor (1.5 degrees toward the long sides).
    let above = |y: f64| height_at(&m.court, 9.32, y) - (15.0 - y) * m.court.floor_slope_deg.to_radians().tan();
    let (foot, top) = (above(ramp.y + 0.01), above(12.9));
    assert!(foot < 0.01 && (top - 0.2).abs() < 0.01, "ramp {foot} .. {top}");
}

#[test]
fn a_folded_infantry_drives_up_the_road_tunnel_ramp_under_its_portal() {
    let mut m = Engine::new_with_lineups(42, 60.0, "rmuc2027", lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2771)])).unwrap();
    let i = robot(&m, "red-4");
    let x = 9.32;
    place(&mut m, i, x, 11.7);
    let r = &mut m.robots[i];
    r.heading = std::f64::consts::FRAC_PI_2;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..60 {
        m.step(&json!({"red":{"4":{"transform":true,"heading":std::f64::consts::FRAC_PI_2}}}));
    }
    for _ in 0..400 {
        let r = &m.robots[i];
        m.step(&json!({"red":{"4":{"move":[(x - r.x) * 1.5, 0.6],"heading":std::f64::consts::FRAC_PI_2,"transform":true,"power":120}}}));
        if m.robots[i].y > 13.5 {
            break;
        }
    }
    let r = &m.robots[i];
    assert!(r.y > 13.4 && r.z > 0.15 && r.upright > 0.8 && !r.tipped, "stopped at y {} z {} up {}", r.y, r.z, r.upright);
    assert!(r.crossing_buffs.contains_key("tunnel_through"), "{:?}", r.crossing_buffs);
}

#[test]
fn drones_pushed_into_a_spinning_outpost_stay_outside_its_armor_and_tower() {
    // A drone steered at the outpost's axis, slower than a strike at first and then at full
    // speed, never ends a tick inside an armor module, the collar or the tower.
    let mut m = match_();
    m.tick = 600;
    let a = robot(&m, "blue-6");
    m.step(&json!({"blue":{"6":{"drones":{"1":{"launch":true}}}}}));
    let radius = m.drone_radius[a];
    let plate = Engine::structure_plates_2027(&m.outposts["red"], true)[1];
    let n = plate.normal;
    let start = [plate.center[0] + n[0] * 0.4, plate.center[1] + n[1] * 0.4, plate.center[2]];
    m.robots[a].drones[0].ready_at_outpost("red", start);
    m.physics.as_mut().unwrap().place_drone(a, 0, start, [-n[0] * 0.8, -n[1] * 0.8, 0.0]);
    let mut contacts = 0;
    for tick in 0..150 {
        let (o, d) = (&m.outposts["red"], &m.robots[a].drones[0]);
        let to = [o.x - d.x, o.y - d.y, plate.center[2] - d.z];
        let length = (to[0] * to[0] + to[1] * to[1]).sqrt().max(1e-9);
        let gain = if tick < 60 { 0.2 } else { 1.0 };
        m.step(&json!({"blue":{"6":{"drones":{"1":{"move":[gain * to[0] / length, gain * to[1] / length, to[2]]}}}}}));
        let (o, d) = (&m.outposts["red"], &m.robots[a].drones[0]);
        let p = [d.x, d.y, d.z];
        assert!(structures::outpost_overlap(o, p, radius * 0.98, radius * 0.39).is_none(), "tick {tick}: drone inside the outpost at {p:?}");
        contacts += structures::outpost_overlap(o, p, radius * 1.3, radius * 0.6).is_some() as u32;
    }
    assert!(contacts > 20, "the drone should rest against the outpost, contacts {contacts}");
}

#[test]
fn enemy_fortress_hold_opens_the_base_after_ten_seconds() {
    let mut m = match_();
    // Past the three-minute activation window, red controls blue's outpost position and blue's
    // outpost itself lies destroyed.
    m.tick = 4000;
    m.outposts.get_mut("blue").unwrap().hp = 0.0;
    m.outposts.get_mut("blue").unwrap().ever_destroyed = true;
    {
        let p = m.positions.get_mut("blue_outpost").unwrap();
        p.control = "temporary".into();
        p.controller = "red".into();
    }
    let i = robot(&m, "red-3");
    let [x, y] = zone_center(&m, "blue_fortress");
    place(&mut m, i, x, y);
    // Activation needs control of the owner's outpost position; after that the count only needs the
    // pilot to stay on the card. Let one tick elapse so the count has started, then simulate the
    // position lapsing back to blue: the base armor must still open at ten seconds on the card.
    m.update_buffs_2027();
    m.tick += 1;
    m.update_buffs_2027();
    assert!(m.robots[i].fortress_hold > 0.0, "the count did not start");
    m.positions.get_mut("blue_outpost").unwrap().controller = "blue".into();
    for _ in 0..210 {
        m.tick += 1;
        m.update_buffs_2027();
    }
    assert!(m.bases["blue"].armor_open, "hold={}", m.robots[i].fortress_hold);
}

#[test]
fn enemy_fortress_cannot_activate_without_the_owner_outpost_position() {
    let mut m = match_();
    m.tick = 4000;
    m.outposts.get_mut("blue").unwrap().hp = 0.0;
    m.outposts.get_mut("blue").unwrap().ever_destroyed = true;
    let i = robot(&m, "red-3");
    let [x, y] = zone_center(&m, "blue_fortress");
    place(&mut m, i, x, y);
    for _ in 0..400 {
        m.tick += 1;
        m.update_buffs_2027();
    }
    assert!(!m.bases["blue"].armor_open);
    assert_eq!(m.robots[i].fortress_hold, 0.0);
}

/// A heavy parked on the plinth with `units` cores, ready for an assembly order.
fn docked_heavy(m: &mut Engine, units: u32) -> usize {
    let h = robot(m, "red-1");
    let zone = m.court.zones.iter().find(|z| z.id == "red_assembly").unwrap().clone();
    place(m, h, zone.x + 0.14, zone.y + 0.14);
    let r = &mut m.robots[h];
    r.heading = std::f64::consts::FRAC_PI_4;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    r.carried_units = units;
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    h
}
/// Steps until the first unit sits in the core (or the attempt ends).
fn push_first_unit(m: &mut Engine, h: usize) {
    for _ in 0..600 {
        m.step(&json!({"red":{"1":{"assembly_insert":true,"brake":true}}}));
        if m.assemblies["red"].core_units > 0 || m.assemblies["red"].stage == "failed" { break; }
    }
    assert_eq!(m.assemblies["red"].core_units, 1, "{}", m.assembly_snapshots()["red"]);
    assert_eq!(m.robots[h].carried_units, 1, "the unit leaves the bays for the core");
}

#[test]
fn an_assembly_attempt_first_takes_the_ore_out_of_the_robot_into_the_gripper() {
    // "取矿反过来": the ore leaves the robot's magazine before the core starts moving, so the
    // operator sees the arm clamp a unit and bring it out, instead of the core pulling one straight
    // out of the chassis.
    let mut m = match_();
    let h = docked_heavy(&mut m, 2);
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    assert_eq!(m.assemblies["red"].stage, "unloading", "an attempt opens with the unload pre-stage");
    assert_eq!(m.robots[h].units_on_board(), 2, "the ore is still in the magazine when the stage opens");
    assert!(m.robots[h].unit_pickup.is_none(), "nothing is in the gripper yet");
    assert_eq!(m.assemblies["red"].core_units, 0, "the core has not taken a unit");
    // The cockpit reads the pre-stage from the published frame, so it can say "取矿" instead of
    // showing an idle panel between the order and the core moving.
    let snap = m.assembly_snapshots();
    assert_eq!(snap["red"]["operation"], "unloading", "{}", snap["red"]);
    assert_eq!(snap["red"]["unloading"], true);
    assert_eq!(snap["red"]["cores"][0]["operation"], "inserting", "the core itself has not moved");
    // Reach (1.0 s) then clamp (0.8 s): the jaws close on the unit and it leaves the magazine, while
    // the core is still parked.
    let mut clamped_at = None;
    for tick in 0..40 {
        m.step(&json!({"red":{"1":{"brake":true}}}));
        if clamped_at.is_none() && m.robots[h].gripper_unit() {
            clamped_at = Some(tick);
        }
        assert_eq!(m.assemblies["red"].core_units, 0, "the core never takes a unit during the unload");
    }
    let clamped_at = clamped_at.expect("the clamp has to put a unit in the gripper");
    assert!(clamped_at as f64 * DT > 0.9, "the arm clamped after only {:.2} s", clamped_at as f64 * DT);
    assert_eq!(m.robots[h].carried_units, 2, "the bay keeps counting the clamped unit instead of looking empty");
    assert!(m.robots[h].gripper_borrowed(), "the jaws borrowed a bay unit for the approach");
    assert_eq!(m.robots[h].units_on_board(), 2, "the robot still owns both units");
    // Extract (1.2 s) finishes the pre-stage, then the core starts moving with the ore in the jaws.
    let mut moving = None;
    for tick in 0..60 {
        m.step(&json!({"red":{"1":{"brake":true}}}));
        if m.assemblies["red"].stage == "moving" {
            moving = Some(tick);
            break;
        }
    }
    assert!(moving.is_some(), "the attempt has to leave the unload stage: {:?}", m.assemblies["red"].stage);
    assert_eq!(m.assembly_snapshots()["red"]["operation"], "positioning", "the core takes over once the ore is out");
    assert!(m.robots[h].gripper_unit(), "the ore rides in the gripper into the assembly");
    assert_eq!(m.assemblies["red"].core_units, 0);
    // Only when the arm pushes it in does the core take it, and it takes the gripper unit first.
    push_first_unit(&mut m, h);
    assert!(m.robots[h].unit_pickup.is_none(), "the pushed unit left the gripper");
}

#[test]
fn a_gripper_already_holding_a_unit_skips_the_unload_stage() {
    // The third unit a heavy may carry is clamped in the jaws at the resource hub; an attempt that
    // arrives with it already there must not unload a second one first.
    let mut m = match_();
    let h = docked_heavy(&mut m, 2);
    m.robots[h].unit_pickup = Some(super::pickup::PickupState {
        instance:None,withdrawn:false,
        stage: "carrying".into(),
        elapsed: 0.0,
        phase_elapsed: 0.0,
        progress: 1.0,
        point: [0.0, 0.0, 0.7],
        direction: [1.0, 0.0, 0.0],
        held: true,
        arm: 0,
        stall: 0.0,
        from_bay: false,
    });
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    assert_eq!(m.assemblies["red"].stage, "moving", "a unit already in the jaws goes straight to the core");
    assert_eq!(m.robots[h].carried_units, 2, "the magazine is untouched");
    assert_eq!(m.robots[h].units_on_board(), 3, "the jaws carry the third unit");
}

#[test]
fn a_second_attempt_keeps_the_unit_count_so_a_strategy_does_not_drive_home() {
    // Reported bug: after a finished grade the heavy ordered the next one, the jaws clamped its last
    // bay unit, `carried_units` dropped to 0 and a strategy that only reads that field believed the
    // robot was out of ore. It turned around to the dispenser in the middle of the attempt and then
    // stood there for a long time, because the engine never starts a grab while the jaws hold a unit.
    let mut m = match_();
    let h = docked_heavy(&mut m, 1);
    let units = m.robots[h].units_on_board();
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    assert_eq!(m.assemblies["red"].stage, "unloading");
    for _ in 0..(3.4 / DT) as usize {
        m.step(&json!({"red":{"1":{"brake":true}}}));
    }
    assert_eq!(m.assemblies["red"].stage, "moving", "the pre-stage has to hand over to the core");
    assert!(m.robots[h].gripper_unit(), "the ore rides in the jaws");
    assert_eq!(m.robots[h].carried_units, 1, "the bay keeps counting its unit while it rides in the jaws");
    assert_eq!(m.robots[h].units_on_board(), units, "a strategy must not see the robot run empty");
    // The bay is settled only when the core actually takes the unit.
    for _ in 0..600 {
        m.step(&json!({"red":{"1":{"assembly_insert":true,"brake":true}}}));
        if m.assemblies["red"].core_units > 0 || m.assemblies["red"].stage == "failed" { break; }
    }
    assert_eq!(m.assemblies["red"].core_units, 1);
    assert_eq!(m.robots[h].carried_units, 0, "the bay empties when the core takes the unit");
    assert_eq!(m.robots[h].units_on_board(), 0);
    assert!(m.robots[h].unit_pickup.is_none());
}

#[test]
fn a_borrowed_jaw_unit_goes_back_to_its_bay_so_the_robot_can_keep_mining() {
    // A failed attempt can leave the borrowed unit in the jaws. Driving back to the dispenser and
    // holding I then has to work: the unit returns to the bay it came from and the grab restarts,
    // instead of a key that is silently ignored at the pickup point.
    let mut m = Engine::new_with_lineups(42, 420.0, "rmuc2027", lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2771)])).unwrap();
    let h = robot(&m, "red-1");
    let station = m.court.field_geometry["fixtures"].as_array().unwrap().iter()
        .find(|f| f["kind"] == "resource" && f["team"] == "red").unwrap().clone();
    let (point, dir) = (&station["pick_point"], &station["pick_dir"]);
    let (dx, dy) = (dir[0].as_f64().unwrap(), dir[1].as_f64().unwrap());
    place(&mut m, h, point[0].as_f64().unwrap() - dx * 0.60, point[1].as_f64().unwrap() - dy * 0.60);
    let r = &mut m.robots[h];
    r.heading = dy.atan2(dx);
    r.aim = r.heading;
    r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
    r.carried_units = 1;
    r.unit_pickup = Some(super::pickup::PickupState {
        instance:None,withdrawn:false,
        stage: "carrying".into(),
        elapsed: 0.0,
        phase_elapsed: 0.0,
        progress: 1.0,
        point: [r.x, r.y, r.z + 0.7],
        direction: [1.0, 0.0, 0.0],
        held: true,
        arm: 0,
        stall: 0.0,
        from_bay: true,
    });
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    assert_eq!(m.robots[h].units_on_board(), 1);
    m.step(&json!({"red":{"1":{"pick_unit":true,"brake":true,"heading":dy.atan2(dx)}}}));
    assert!(m.events.iter().any(|e| e["type"] == "unit_pickup_restowed"),
        "the borrowed unit has to go back into its bay: {:?}", m.events);
    let pickup = m.robots[h].unit_pickup.as_ref().map(|p| (p.stage.clone(), p.from_bay));
    assert_eq!(pickup, Some(("approaching".into(), false)), "the grab restarts from the dispenser");
    assert_eq!(m.robots[h].units_on_board(), 1, "the robot owns the same single unit");
}

#[test]
fn leaving_the_card_during_the_unload_ends_the_attempt() {
    let mut m = match_();
    let h = docked_heavy(&mut m, 2);
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    assert_eq!(m.assemblies["red"].stage, "unloading");
    // Off the card and past the absence window: the unload is part of the attempt, so it fails.
    place(&mut m, h, 3.0, 7.5);
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    let mut failed = false;
    for _ in 0..((config().rulebook_2027["assembly"]["card_absence_fail_s"].as_f64().unwrap_or(15.0) + 1.0) / DT) as usize {
        m.step(&json!({"red":{"1":{"brake":true}}}));
        if m.assemblies["red"].stage == "failed" {
            failed = true;
            break;
        }
    }
    assert!(failed, "the attempt has to end when the heavy leaves during the unload: {}", m.assemblies["red"].stage);
}

#[test]
fn an_inserted_unit_locks_the_2027_assembly_grade_and_pose() {
    // Rule 88: with a unit already in the core the operator may not change the grade, and the core
    // keeps the same pose for that grade until a unit is actually assembled.
    let mut m = match_();
    let h = docked_heavy(&mut m, 2);
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    let (pose, rotation, attempt) = (m.assemblies["red"].pose, m.assemblies["red"].target_rotation, m.assemblies["red"].attempt);
    push_first_unit(&mut m, h);
    for grade in [1, 2] {
        for _ in 0..5 {
            m.step(&json!({"red":{"1":{"assembly":grade,"brake":true}}}));
        }
        assert_eq!(m.assemblies["red"].attempt, attempt, "grade {grade} restarted with a unit in the core");
        assert_eq!(m.assemblies["red"].pose, pose, "the core re-rolled its pose under grade {grade}");
        assert_eq!(m.assemblies["red"].target_rotation, rotation);
        assert_eq!(m.assembly_snapshots()["red"]["difficulty_locked"], true);
        assert_eq!(m.assemblies["red"].stage, "inserting");
    }
}

#[test]
fn pulling_the_unit_back_out_fails_the_attempt_and_returns_it_to_the_robot() {
    // P.88: pulling the unit out (a 10 N axial pull at most) makes the core report the loss and
    // the attempt fails on the spot; the unit goes back to the robot.
    let mut m = match_();
    let h = docked_heavy(&mut m, 2);
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    push_first_unit(&mut m, h);
    let mut aligned = false;
    for _ in 0..300 {
        m.step(&json!({"red":{"1":{"assembly_insert":true,"brake":true}}}));
        if m.assembly_snapshots()["red"]["blocked_reason"].is_null() { aligned = true; break; }
    }
    assert!(aligned, "the arm has to reach the unit before it can pull it: {}", m.assembly_snapshots()["red"]["blocked_reason"]);
    m.step(&json!({"red":{"1":{"assembly_extract":true,"brake":true}}}));
    assert_eq!(m.assemblies["red"].stage, "failed");
    assert_eq!(m.assemblies["red"].fail_reason.as_deref(), Some("unit_extracted"));
    assert_eq!(m.assemblies["red"].core_units, 0, "the unit left the core with the robot");
    assert_eq!(m.robots[h].carried_units, 2, "the pulled unit goes back into the empty bay");
    assert!(m.events.iter().any(|e| e["type"] == "assembly_unit_extracted"), "the pull has to be reported");
}

#[test]
fn a_destroyed_heavy_fails_the_attempt_and_the_core_keeps_the_unit_for_fifteen_seconds() {
    // P.88: dying during an assembly fails it at once. The operator gets 15 s to clear the core
    // before it salvages the unit, and acknowledging the failure salvages immediately.
    let mut m = match_();
    m.tick = (60.0 / DT) as u64;
    let h = docked_heavy(&mut m, 2);
    let stock = m.teams["red"].energy_units_left.unwrap();
    // The two cores on board came out of the team's stock.
    *m.teams.get_mut("red").unwrap().energy_units_left.as_mut().unwrap() -= 2;
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    push_first_unit(&mut m, h);
    // The attempt still has protection time left. Move to open ground so the hit lands.
    let mut spot = None;
    for gx in 1..8 {
        for gy in 1..8 {
            let x = m.court.width * gx as f64 / 8.0 - m.court.width * 0.5;
            let y = m.court.height * gy as f64 / 8.0 - m.court.height * 0.5;
            place(&mut m, h, x, y);
            let free = ["assembly", "supply", "base", "high_point", "central", "fortress"]
                .iter().all(|kind| !m.raw_zone(h, kind, Some("red")));
            if free { spot = Some([x, y]); break; }
        }
        if spot.is_some() { break; }
    }
    let spot = spot.expect("the field has open ground outside every zone");
    place(&mut m, h, spot[0], spot[1]);
    // The assembly bay keeps protecting the heavy for a moment after it is off the card, so drop the
    // stale zone contact, step once for the position-driven buffs, and square the chassis up so the
    // shot lands on its front plate instead of a corner.
    m.robots[h].zone_contacts.clear();
    m.step(&json!({"red":{"1":{"brake":true}}}));
    m.robots[h].heading = 0.0;
    m.robots[h].quaternion = [0.0, 0.0, 0.0, 1.0];
    slain(&mut m, "red-1");
    assert!(!m.robots[h].alive, "the heavy has to die off the assembly card");
    m.step(&json!({"red":{"1":{"brake":true}}}));
    assert_eq!(m.assemblies["red"].stage, "failed");
    assert_eq!(m.assemblies["red"].fail_reason.as_deref(), Some("heavy_destroyed"));
    assert_eq!(m.assemblies["red"].core_units, 1, "the core still holds the unit");
    let deadline = m.assemblies["red"].recover_at.unwrap();
    assert!((deadline - m.robots[h].death_time - 15.0).abs() < 1e-8);
    assert_eq!(m.robots[h].assembly_clear_until, m.assemblies["red"].recover_at);
    assert!(m.robots[h].powered, "the driver can clear the core while the heavy is down");
    // Inspect the exact salvage frame, before the free revival powers the robot again.
    let mut recovered = false;
    for _ in 0..(15.0 / DT) as usize {
        if m.time() + 1e-8 >= deadline { break; }
        m.step(&json!({"red":{"1":{"brake":true}}}));
        recovered |= m.events.iter().any(|e| e["type"] == "assembly_units_recovered");
    }
    assert!((m.time() - deadline).abs() < 1e-8);
    assert_eq!(m.robots[h].assembly_clear_until, None);
    assert!(!m.robots[h].alive);
    assert!(!m.robots[h].powered);
    assert_eq!(m.assemblies["red"].core_units, 0, "a failed attempt never destroys the unit");
    assert_eq!(m.teams["red"].energy_units_left, Some(stock - 1), "the salvaged unit returns to the team's stock");
    assert!(recovered, "the core has to report the salvage");
}

#[test]
fn losing_the_interaction_card_for_fifteen_seconds_ends_the_attempt_and_salvages_at_once() {
    // Rule 88: 15 s without the assembly card ends the attempt and the core salvages the unit right
    // away, so the operator finds the unit back in the team's stock instead of lost in the core.
    let mut m = match_();
    let h = docked_heavy(&mut m, 2);
    let stock = m.teams["red"].energy_units_left.unwrap();
    *m.teams.get_mut("red").unwrap().energy_units_left.as_mut().unwrap() -= 2;
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    push_first_unit(&mut m, h);
    let away = m.court.zones.iter().find(|z| z.id == "red_resource").map(|z| [z.x, z.y]).unwrap();
    place(&mut m, h, away[0], away[1]);
    for _ in 0..(16.0 / DT) as usize {
        m.step(&json!({"red":{"1":{"brake":true}}}));
        if m.assemblies["red"].stage == "failed" { break; }
    }
    assert_eq!(m.assemblies["red"].stage, "failed");
    assert_eq!(m.assemblies["red"].fail_reason.as_deref(), Some("left_assembly_area"));
    for _ in 0..4 {
        m.step(&json!({"red":{"1":{"brake":true}}}));
    }
    assert_eq!(m.assemblies["red"].core_units, 0);
    assert_eq!(m.teams["red"].energy_units_left, Some(stock - 1));
}

#[test]
fn a_robot_parking_in_the_cores_path_stalls_it_under_an_overload_alarm() {
    // P.88: the core has no obstacle sensing. A robot on its path trips an overload alarm, the
    // motion holds, and it resumes once the way is clear.
    let mut m = match_();
    let h = docked_heavy(&mut m, 1);
    let zone = m.court.zones.iter().find(|z| z.id == "red_assembly").map(|z| [z.x, z.y]).unwrap();
    let walker = robot(&m, "red-3");
    // Park the blocker on the core's own entry point, which is where the core would sweep through.
    let (entry, _, _) = m.core_entry("red").unwrap();
    place(&mut m, walker, entry[0], entry[1]);
    m.robots[walker].alive = true;
    m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
    let start = m.assemblies["red"].current_pose;
    let mut alarm = false;
    // The first ten seconds cover the unload pre-stage and the core's own travel window.
    for _ in 0..(10.0 / DT) as usize {
        m.step(&json!({"red":{"1":{"brake":true}},"red-3":{"brake":true}}));
        alarm |= m.events.iter().any(|e| e["type"] == "core_overload");
    }
    assert!(alarm, "the blocked core has to alarm");
    assert_eq!(m.assemblies["red"].current_pose, start, "a blocked core holds its pose");
    place(&mut m, walker, zone[0] + 4.0, zone[1] + 4.0);
    for _ in 0..(3.0 / DT) as usize {
        m.step(&json!({"red":{"1":{"brake":true}}}));
    }
    assert_ne!(m.assemblies["red"].current_pose, start, "the core resumes once the path clears");
    let _ = h;
}

#[test]
fn a_finished_assembly_leaves_the_core_re_initialising_for_five_seconds() {
    // Rule 88: the core has to re-initialise after a successful assembly, so the next order is
    // refused until the countdown runs out and the frame reports how long is left.
    let mut m = match_();
    docked_heavy(&mut m, 2);
    m.step(&json!({"red":{"1":{"assembly":1,"assembly_insert":true,"assembly_confirm":true,"brake":true}}}));
    let mut done = false;
    for _ in 0..1200 {
        m.step(&json!({"red":{"1":{"assembly_insert":true,"assembly_confirm":true,"brake":true}}}));
        if m.assemblies["red"].stage == "complete" { done = true; break; }
    }
    assert!(done, "{}", m.assembly_snapshots()["red"]);
    let finished = m.assemblies["red"].clone();
    let cooldown = m.assembly_snapshots()["red"]["repeat_cooldown_s"].as_f64().unwrap();
    assert!((cooldown - 5.0).abs() < 0.5, "re-initialisation is 5 s, got {cooldown}");
    // Ordering again right away is refused, so the attempt does not restart.
    let mut refused = false;
    for _ in 0..8 {
        m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
        refused |= m.events.iter().any(|e| e["type"] == "assembly_refused");
    }
    assert!(refused, "the core has to answer the order while it re-initialises");
    assert_eq!((m.assemblies["red"].stage.clone(), m.assemblies["red"].attempt), ("complete".into(), finished.attempt));
    assert!(m.assemblies["red"].repeat_ready_at - m.time() > 3.0, "still re-initialising");
    // Once the countdown is spent the core takes the next unit again.
    let mut started = false;
    for _ in 0..(7.0 / DT) as usize {
        m.step(&json!({"red":{"1":{"assembly":1,"brake":true}}}));
        if m.assemblies["red"].stage != "complete" { started = true; break; }
    }
    assert!(started, "cooldown={} snap={}", m.assemblies["red"].repeat_ready_at - m.time(), m.assembly_snapshots()["red"]);
    // The new attempt opens with the unload pre-stage before the core moves.
    assert!(m.assemblies["red"].stage == "unloading", "{}", m.assemblies["red"].stage);
    assert!(m.assemblies["red"].attempt > finished.attempt);
    assert_eq!(m.assembly_snapshots()["red"]["repeat_cooldown_s"].as_f64().unwrap(), 0.0);
}

// RMUC 2027 §§5.6.4.7–9. Use the player chassis and the actual field cards.
fn solo_lineup_2027() -> Engine {
    let mut m = Engine::new_with_lineups(
        42,
        420.0,
        "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 305), (6, 2761), (7, 2771)]),
    )
    .unwrap();
    m.player_field = true;
    m
}

#[test]
fn solo_2027_fortress_card_requires_the_time_and_position_not_a_particular_infantry() {
    for (team, other) in [("red", "blue"), ("blue", "red")] {
        let mut m = solo_lineup_2027();
        let id = format!("{team}-3");
        let i = robot(&m, &id);
        let enemy = format!("{other}_fortress");
        let post = format!("{other}_outpost");
        let [x, y] = zone_center(&m, &enemy);
        place(&mut m, i, x, y);
        m.tick = (180.0 / DT) as u64 - 1;
        m.positions.get_mut(&post).unwrap().controller = team.into();
        m.update_buffs_2027();
        assert!(m.robots[i].last_raw_zones.contains(&enemy));
        assert!(!m.zones[&enemy].occupants.contains(&id));
        m.tick += 1;
        m.positions.get_mut(&post).unwrap().controller = other.into();
        m.update_buffs_2027();
        assert!(!m.zones[&enemy].occupants.contains(&id));
        m.tick += 1;
        m.positions.get_mut(&post).unwrap().controller = team.into();
        m.update_buffs_2027();
        assert!(m.zones[&enemy].occupants.contains(&id));
        assert_eq!(m.robots[i].vulnerability, 1.0);
        let defender = robot(&m, &format!("{other}-4"));
        place(&mut m, defender, x, y);
        m.tick += 1;
        m.update_buffs_2027();
        assert!(m.zones[&enemy].occupants.contains(&m.robots[defender].id));
        assert!(m.robots[defender].defense_buff >= 0.5);
        let later = robot(&m, &format!("{other}-3"));
        place(&mut m, later, x, y);
        m.tick += 1;
        m.update_buffs_2027();
        assert!(!m.zones[&enemy].occupants.contains(&m.robots[later].id));
        assert_eq!(m.zones[&enemy].occupants.len(), 2);
        let held = m.robots[i].fortress_hold;
        m.robots[i].alive = false;
        for _ in 0..60 {
            m.tick += 1;
            m.update_buffs_2027();
        }
        assert!((m.robots[i].fortress_hold - held).abs() < 1e-8 && held > 0.);
        m.tick += 1;
        m.update_buffs_2027();
        assert_eq!(m.robots[i].fortress_hold, 0.);
        m.robots[i].alive = true;
        m.tick += 1;
        m.update_buffs_2027();
        for _ in 0..199 {
            m.tick += 1;
            m.update_buffs_2027();
        }
        assert!(!m.bases[other].armor_open);
        m.tick += 1;
        m.update_buffs_2027();
        assert!(m.bases[other].armor_open);
        assert_eq!(m.robots[i].vulnerability, 0.0);
    }
}

#[test]
fn solo_2027_heavy_assembly_budget_and_launcher_are_distinct_from_supply() {
    for (team, other) in [("red", "blue"), ("blue", "red")] {
        let mut m = solo_lineup_2027();
        let h = robot(&m, &format!("{team}-1"));
        let j = robot(&m, &format!("{team}-3"));
        let k = robot(&m, &format!("{other}-1"));
        let [x, y] = zone_center(&m, &format!("{team}_assembly"));
        for i in [h, j, k] {
            place(&mut m, i, x, y);
        }
        m.tick = (310.0 / DT) as u64;
        m.robots[h].launcher = "installed".into();
        m.apply_performance_2027(h, true);
        m.robots[h].ammo = 3;
        m.update_buffs_2027();
        assert!(!m.robots[h].invulnerable);
        m.assembly_rpc_2027(h, &json!({"assembly":1}));
        assert!(!m.assembly_active_for(team));
        m.robots[h].carried_units = 1;
        m.assembly_rpc_2027(h, &json!({"assembly":1}));
        assert!(m.assembly_active_for(team));
        m.tick += 1;
        m.update_buffs_2027();
        assert!(m.robots[h].invulnerable);
        assert!(!m.robots[k].invulnerable && !m.robots[j].invulnerable);
        assert_eq!(m.robots[h].assembly_invulnerable_spent, DT);
        let mut actions = vec![Action::default(); m.robots.len()];
        actions[h].fire = true;
        m.fire_2027(&actions);
        assert_eq!(m.robots[h].ammo, 3);
        if team == "red" {
            slain(&mut m, "red-1");
            assert!(m.robots[h].alive);
        }
        let [bx, by] = zone_center(&m, &format!("{team}_base"));
        place(&mut m, h, bx, by);
        // §5.6.4 has a two-second card release delay, independent of the attempt timeout.
        for _ in 0..40 {
            m.tick += 1;
            m.update_buffs_2027();
        }
        assert!(m.robots[h].invulnerable);
        let spent = m.robots[h].assembly_invulnerable_spent;
        m.tick += 1;
        m.update_buffs_2027();
        assert!(!m.robots[h].invulnerable);
        assert_eq!(m.robots[h].assembly_invulnerable_spent, spent);
        place(&mut m, h, x, y);
        m.tick += 1;
        m.update_buffs_2027();
        assert!((m.robots[h].assembly_invulnerable_spent - spent - DT).abs() < 1e-8);
        for _ in 42..899 {
            m.tick += 1;
            m.update_buffs_2027();
        }
        assert!(m.robots[h].invulnerable);
        m.tick += 1;
        m.update_buffs_2027();
        assert!((m.robots[h].assembly_invulnerable_spent - 45.).abs() < 1e-8);
        assert!(!m.robots[h].invulnerable);
        m.fire_2027(&actions);
        assert_eq!(m.robots[h].ammo, 3);
        if team == "red" {
            slain(&mut m, "red-1");
            assert!(!m.robots[h].alive);
        } else {
            m.assemblies.get_mut(team).unwrap().stage = "failed".into();
            m.tick += 1;
            m.update_buffs_2027();
            assert!((m.robots[h].assembly_invulnerable_spent - 45.).abs() < 1e-8);
            m.fire_2027(&actions);
            assert_eq!(m.robots[h].ammo, 2);
            let [sx, sy] = zone_center(&m, &format!("{team}_supply"));
            place(&mut m, h, sx, sy);
            m.tick += 1;
            m.update_buffs_2027();
            assert!(m.robots[h].invulnerable);
            assert!((m.robots[h].assembly_invulnerable_spent - 45.).abs() < 1e-8);
        }
    }
}

#[test]
fn solo_2027_pairing_recovery_and_new_record_only_budget_reset() {
    // Park between the measured sockets, as in the two-pin player test.
    for (grade, previous) in [(3, 2), (4, 3), (3, 3), (3, 4)] {
        let mut m = match_();
        let h = docked_heavy(&mut m, 2);
        let angle = 90.0_f64;
        let z = m.court.zones.iter().find(|z| z.id == "red_assembly").unwrap();
        let (x, y) = (z.x, z.y);
        place(&mut m, h, x, y);
        let r = &mut m.robots[h];
        r.heading = angle.to_radians();
        r.quaternion = [0.0, 0.0, (r.heading / 2.0).sin(), (r.heading / 2.0).cos()];
        r.assembly_invulnerable_spent = 6.;
        m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
        m.player_field = true;
        m.tick = 3620;
        m.teams.get_mut("red").unwrap().completed_difficulties = (1..=previous).collect();
        for i in 0..600 {
            let a = &m.assemblies["red"];
            let (one, two) = (a.core(0), a.core(1));
            let second = grade == 4
                && one.inserted >= 0.1
                && (two.inserted < 0.1
                    || two.lifted < 0.1
                    || one.lifted >= 0.1 && one.flipped >= 90.0 && !two.confirmed);
            let target = if second { &two } else { &one };
            let mut cmd = json!({"assembly_insert":true,"assembly_lift":true,"assembly_flip":true,"assembly_rotate":target.target_rotation,
                "assembly_core":usize::from(second),"assembly_confirm":target.step_times[3].is_some(),"heading":angle.to_radians(),"brake":true});
            if i == 0 {
                cmd["assembly"] = json!(grade);
            }
            m.advance(&json!({"red":{"1":cmd}}));
            if ["complete", "failed"].contains(&m.assemblies["red"].stage.as_str()) {
                break;
            }
        }
        assert_eq!(
            m.assemblies["red"].stage, "complete",
            "grade {grade}: {} joints {:?}",
            m.assembly_snapshots()["red"], m.robots[h].arm_joints
        );
        let spent = m.robots[h].assembly_invulnerable_spent;
        if grade > previous {
            assert_eq!(spent, 0.);
        } else {
            assert!(spent > 6.);
        }
        if grade == 4 {
            let c = &m.assembly_snapshots()["red"];
            for k in [0usize, 1, 3, 4] {
                let dt = (c["cores"][0]["step_times"][k].as_f64().unwrap()
                    - c["cores"][1]["step_times"][k].as_f64().unwrap())
                .abs();
                assert!(dt <= 5.);
            }
            let (a, na, _) = m.core_entry_2027("red", 0).unwrap();
            let (b, nb, _) = m.core_entry_2027("red", 1).unwrap();
            let dot = |u: [f64; 3], v: [f64; 3], n: [f64; 3]| (v[0] - u[0]) * n[0] + (v[1] - u[1]) * n[1];
            assert!(dot(a, b, na) > 0. && dot(b, a, nb) > 0.);
        }
        if grade <= previous {
            continue;
        }
        let at = m.time();
        let score = m.teams["red"].tech_income;
        for _ in 0..105 {
            m.advance(&json!({"red":{"1":{"assembly":1,"assembly_confirm":true,"assembly_insert":true,"brake":true}}}));
            if m.time() - at < 5. - 1e-8 {
                assert_eq!(m.assemblies["red"].stage, "complete");
            }
            assert_eq!(score, m.teams["red"].tech_income);
        }
        assert_eq!(m.assembly_snapshots()["red"]["repeat_cooldown_s"].as_f64(), Some(0.));
        if grade == 3 {
            assert_eq!(m.assemblies["red"].stage, "unloading");
        } else {
            assert_eq!(m.robots[h].carried_units, 0);
            assert_eq!(m.assemblies["red"].current_pose, [-0.2, 0.2, 0.8, 0.0, 90.0, 0.0]);
        }
    }
}

#[test]
fn tcr_four_leg_supply_rfid_clears_weakness_throughout_folding() {
    let mut m = Engine::new_with_terrain(42,60.0,"rmuc2027",lineup(&[
        (1,2711),(3,2738),(4,305),(6,2761),(7,2771),
    ]),None,true).unwrap();
    for team in ["red", "blue"] {
        let i = robot(&m, &format!("{team}-3"));
        let [x,y] = zone_center(&m, &format!("{team}_supply"));
        place(&mut m, i, x, y);
        for step in 0..=60 {
            let r = &mut m.robots[i];
            r.transform_progress = step as f64 / 60.0;
            r.zone_contacts.clear();
            r.weak = true;
            m.update_buffs_2027();
            assert!(m.contacted_zone_2027(i, "supply", Some(team)), "{team} step {step}");
            assert!(!m.robots[i].weak);
        }
        m.robots[i].z += 0.1;
        assert!(!m.raw_zone_2027(i, "supply", Some(team)));
    }
}

#[test]
fn taurus_versions_share_the_infantry_slot_but_not_the_pitch_frame() {
    let mut m = Engine::new_with_terrain(42,60.0,"rmuc2027",lineup(&[
        (1,2711),(3,2736),(4,305),(6,2761),(7,2775),
    ]),None,true).unwrap();
    let i = robot(&m, "red-3");
    let j = robot(&m, "red-7");
    let sentry = m.robots[j].model_asset.clone();
    let regional = m.robots[i].model_asset.clone();
    for (skins,stage,reach) in [
        (json!({"red":{"2736":{"id":"taurus-national"}}}),2775,0.164),
        (json!({}),2736,0.20683),
    ] {
        m.configure_gimbals(&skins);
        let r = &m.robots[i];
        assert_eq!(r.design_slot(),2736);
        assert_eq!(physics::folding_infantry::geometry_slot(r),stage);
        assert_eq!(r.muzzle_reach_m,reach);
        assert_eq!(r.muzzle_height_m,physics::folding_infantry::pose(stage,0.)[3]);
        assert_eq!(r.model_asset==regional,stage==2736);
        assert_eq!(m.robots[j].model_asset,sentry);
    }
}

#[test]
fn rm26_folded_vehicles_clear_tunnel_and_recover() {
    for model in [2736,2737,2738,2775,2776] {
        let sentry = model == 2775 || model == 2776;
        let slot = if sentry { "7" } else { "3" };
        let mut m = Engine::new_with_terrain(42,60.0,"rmuc2027",lineup(&[
            (1,2711),(3,if sentry {2733} else {model}),(4,305),(6,2761),
            (7,if sentry {model} else {2771}),
        ]),None,true).unwrap();
        let i = robot(&m, &format!("red-{slot}"));
        let x = 9.32;
        let yaw = std::f64::consts::FRAC_PI_2;
        place(&mut m, i, x, 11.7);
        let r = &mut m.robots[i];
        r.heading = yaw;
        r.quaternion = [0.,0.,(yaw/2.).sin(),(yaw/2.).cos()];
        let upright_plates = r.armor_hit_centers_m.unwrap();
        let design = &config().robot_designs[&model.to_string()];
        m.physics = Some(physics::PhysicsWorld::new(&m.court,&m.robots,&config().robot_designs));
        let fold = json!({"player_drive":true,"red":{(slot):{"transform":true,"heading":yaw}}});
        let unfold = json!({"player_drive":true,"red":{(slot):{"transform":false,"heading":yaw}}});
        for _ in 0..60 {m.step(&fold);}
        let r = &m.robots[i];
        assert!(r.crouched && r.transform_progress>0.999, "{model} fold {}",r.transform_progress);
        let sample=physics::folding_infantry::pose(model,r.transform_progress);
        assert!((r.muzzle_height_m-sample[3]).abs()<1e-7);
        assert!(sample[0]<=0.25 && (sample[0]-design["folded_height_m"].as_f64().unwrap()).abs()<1e-7);
        assert_eq!(r.armor_hit_centers_m.unwrap(),physics::folding_infantry::plates(model,r.transform_progress));
        assert_eq!(r.armor_hit_centers_m.unwrap()[0][2]<upright_plates[0][2],model==2738);
        let mut under_roof = false;
        for _ in 0..400 {
            let r = &m.robots[i];
            let steer = (x-r.x)*1.5;
            if !under_roof && r.y>=12.84 {
                for _ in 0..18 {m.step(&unfold);}
                let r = &m.robots[i];
                let free = (1.0-18.0*DT/design["transform_time_s"].as_f64().unwrap()).max(0.0);
                let top = r.z+physics::folding_infantry::pose(model,r.transform_progress)[0];
                println!("{model} under roof y={} progress={} top={top}",r.y,r.transform_progress);
                assert!(top<0.522616,"{model} clearance");
                let open = physics::folding_infantry::pose(model,free)[0]+r.z;
                if open>=0.522616 {assert!(r.transform_progress>free+1e-6,"{model} roof stop");}
                under_roof=true;
            }
            m.step(&json!({"player_drive":true,"red":{(slot):{"move":[steer,0.6],"heading":yaw,"transform":true,"power":120}}}));
            if m.robots[i].y>13.62 {break;}
        }
        let r = &m.robots[i];
        println!("{model} exit x={} y={} z={} up={} buffs={:?}",r.x,r.y,r.z,r.upright,r.crossing_buffs);
        assert!(under_roof && r.y>13.4 && r.z>0.15 && r.upright>0.8 && !r.tipped,"{model} exit");
        assert!(r.crossing_buffs.contains_key("tunnel_through"),"{model} buff");
        for _ in 0..60 {m.step(&unfold);}
        let r = &m.robots[i];
        assert!(r.transform_progress<1e-7 && !r.crouched,"{model} restore");
        assert_eq!(r.armor_hit_centers_m.unwrap(),upright_plates);
    }
}

#[test]
fn private_armor_geometry_and_hits() {
    let mut m=Engine::new_with_lineups(42,60.0,"rmuc2027",lineup(&[(3,2733)])).unwrap();
    let idx=robot(&m,"red-3");
    let (s,c)=15_f64.to_radians().sin_cos();
    let plates=[[0.245,0.,0.30,c,0.,s,0.],[0.,0.25,0.30,0.,c,s,0.],
        [-0.255,0.,0.30,-c,0.,s,0.],[0.,-0.25,0.30,0.,-c,s,0.]];
    assert!(Engine::inspect_private_armor(&json!(&plates[..3])).is_err());
    for (column,value,rule) in [(1,0.051,"S125"),(1,0.01,"S125"),(2,0.46,"S128"),
        (2,0.47,"S129"),(2,0.05,"S129"),(3,-c,"S124"),(6,5_f64.to_radians(),"S124")] {
        let mut bad=plates;
        bad[0][column]=value;
        assert!(Engine::inspect_private_armor(&json!(bad)).unwrap_err().contains(rule));
    }
    let old=physics::armor_axes(&m.robots[idx],0).0;
    m.configure_private_armor(&json!({"red-3":plates})).unwrap();
    let mut r=m.robots[idx].clone();
    r.quaternion=[0.,0.,0.,1.];
    for i in 0..4 {
        let (p,n,u,v)=physics::armor_axes(&r,i);
        let hit=|x:f64,y:f64,radius:f64|{
            let a=p+n*0.12+u*x+v*y;
            physics::armor_hit(&r,[r.x+a.x,r.y+a.y,r.z+a.z],(-n*0.24).into(),radius).map(|(_,f)|f)
        };
        assert_eq!(hit(0.,0.,0.0085),Some(i));
        assert_eq!(hit(0.055,0.042,0.),Some(i));
        assert_eq!(hit(0.055,0.047,0.),None);
        assert_eq!(hit(0.,0.049,0.),None);
        assert_eq!(hit(0.056,0.,0.),None);
        assert_eq!(hit(0.061,0.,0.0085),Some(i));
        assert_eq!(hit(0.066,0.,0.0085),None);
    }
    assert_eq!(physics::armor_hit(&r,[r.x+old.x+0.1,r.y+old.y,r.z+old.z],[-0.2,0.,0.],0.),None);
    let snapshot=m.dynamic_snapshot();
    let row=snapshot["robots"].as_array().unwrap().iter().find(|row|row["id"]=="red-3").unwrap();
    assert_eq!(row["armor_hit_centers_m"][0],json!([0.245,0.,0.30]));
    assert_eq!(row["armor_hit_normals"][0],json!([c,0.,s]));
}

#[test]
fn private_2733_pose_crosses_road_tunnel_and_restores() {
    let mut m = Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2773)]), None, true).unwrap();
    let i = robot(&m, "red-3");
    let (x, yaw) = (9.32, std::f64::consts::FRAC_PI_2);
    place(&mut m, i, x, 11.7);
    let r = &mut m.robots[i];
    r.heading = yaw;
    r.quaternion = [0.,0.,(yaw/2.).sin(),(yaw/2.).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court,&m.robots,&config().robot_designs));
    // Exercise the two driver targets on the normal player terrain. No
    // position writes after spawn and no direct changes to joint progress.
    let step = |m: &mut Engine, low: bool, speed: f64| {
        let steer = (x-m.robots[i].x)*1.5;
        m.step(&json!({"player_drive":true,"red":{"3":{"heading":yaw,"transform":low,"move":[steer,speed],"power":120}}}));
    };
    for _ in 0..60 { step(&mut m,true,0.); }
    assert!(m.robots[i].transform_progress > 0.999);
    let mut roof=false;
    for _ in 0..400 {
        step(&mut m,true,0.6);
        let r=&m.robots[i];
        if (12.8..13.1).contains(&r.y) {
            roof=true;
            assert!(r.transform_progress>0.999 && r.upright>0.8);
        }
        if r.y>13.75 {break;}
    }
    let r=&m.robots[i];
    println!("2733 exit x={} y={} z={} upright={} buffs={:?}",r.x,r.y,r.z,r.upright,r.crossing_buffs);
    assert!(roof && r.y>13.7 && !r.tipped && r.crossing_buffs.contains_key("tunnel_through"));
    for _ in 0..60 {step(&mut m,false,0.);}
    assert!(m.robots[i].transform_progress<1e-7);
}

#[test]
fn a234_folded_sentry_passes_the_player_road_tunnel_and_unfolds() {
    let mut m = Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2773)]), None, true).unwrap();
    let i = robot(&m, "red-7");
    let x = 9.32;
    let yaw = std::f64::consts::FRAC_PI_2;
    place(&mut m, i, x, 11.7);
    let r = &mut m.robots[i];
    r.heading = yaw;
    r.quaternion = [0.0, 0.0, (yaw/2.).sin(), (yaw/2.).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..60 {
        m.step(&json!({"player_drive":true,"red":{"7":{"transform":true,"heading":yaw}}}));
    }
    let r = &m.robots[i];
    assert!(r.transform_progress > 0.999 && r.pitch.abs()<1e-7);
    assert!((r.muzzle_height_m - (0.1762 + 0.113 * 78_f64.to_radians().cos())).abs()<1e-7);
    let mut under_roof = false;
    for _ in 0..400 {
        let r = &m.robots[i];
        let steer = (x-r.x)*1.5;
        if !under_roof && r.y >= 12.84 {
            for _ in 0..10 {
                m.step(&json!({"player_drive":true,"red":{"7":{"heading":yaw,"transform":false}}}));
            }
            let r = &m.robots[i];
            println!("A234 roof progress {} at y {} z {}", r.transform_progress,r.y,r.z);
            // Compare with the same command over ten ticks in free space.
            let free = 1.0 - 10.0 * DT / config().robot_designs["2773"]["transform_time_s"].as_f64().unwrap();
            assert!(r.transform_progress > free + 1e-6);
            assert!(r.muzzle_height_m + 0.0299 + r.z < 0.522616);
            under_roof=true;
        }
        m.step(&json!({"player_drive":true,"red":{"7":{"move":[steer,0.6],"heading":yaw,"transform":true,"power":120}}}));
        if m.robots[i].y > 13.62 {break;}
    }
    let r = &m.robots[i];
    println!("A234 exit {} {} {} up {} buffs {:?}", r.x,r.y,r.z,r.upright,r.crossing_buffs);
    assert!(under_roof && r.y > 13.4 && r.z > 0.15 && r.upright > 0.8 && !r.tipped);
    assert!(r.crossing_buffs.contains_key("tunnel_through"));
    for _ in 0..60 {
        m.step(&json!({"player_drive":true,"red":{"7":{"transform":false,"heading":yaw}}}));
    }
    assert!(m.robots[i].transform_progress<1e-7);
}

#[test]
fn tdt_friction_scales_real_launch_cone_and_ten_metre_pattern_once() {
    for (key, design) in config().robot_designs {
        if design["role"] != "engineer" && design["launcher"] != "none" {
            assert_eq!(design["friction_wheels"], if matches!(key.as_str(), "2711" | "2712" | "2774") { 3 } else { 2 });
        }
    }
    compare_gimbal_spread(2774);
}

#[test]
fn dogleg_friction_is_per_team_and_replayable() {
    compare_gimbal_spread(2771);
}

#[test]
fn balance_head_is_team_local_and_does_not_change_origin() {
    let mut engine = Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2735), (4, 305), (6, 2761), (7, 2771)]), None, true).unwrap();
    let catalog: Value = serde_json::from_str(include_str!("../../player/catalog.json")).unwrap();
    let head = catalog["drive/models"]["builtin_skins"].as_array().unwrap().iter()
        .find(|s| s["id"] == "balance-three").unwrap();
    engine.configure_gimbals(&json!({"red":{"305":head,"2735":head,"2771":head}}));
    for unit in &engine.robots {
        assert_eq!(unit.friction_wheels, (unit.id == "red-4").then_some(3));
    }
    assert_eq!(engine.robot_models["305"]["friction_wheels"], 2);
    engine.configure_gimbals(&json!({}));
    assert!(engine.robots.iter().all(|unit| unit.friction_wheels.is_none()));
}

fn compare_gimbal_spread(model: u32) {
    let make = || Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, model)]), None, true).unwrap();
    let mut three = make();
    let mut two = make();
    if model == 2771 {
        let catalog: Value = serde_json::from_str(include_str!("../../player/catalog.json")).unwrap();
        let head = catalog["drive/models"]["builtin_skins"].as_array().unwrap().iter()
            .find(|h| h["id"] == "dogleg-three").unwrap();
        three.configure_gimbals(&json!({"red":{"2771":head}}));
        assert_eq!(three.robots[robot(&three,"red-7")].friction_wheels, Some(3));
        assert_eq!(three.robots[robot(&three,"blue-7")].friction_wheels, None);
        assert_eq!(three.robot_models["2771"]["friction_wheels"], 2);
    } else {
        two.robot_models.get_mut("2774").unwrap()["friction_wheels"] = json!(2);
    }
    let i = robot(&three, "red-7");
    let mut actions = vec![Action::default(); three.robots.len()];
    actions[i].fire = true;
    let mut sums = [0.0_f64; 2];
    for _ in 0..2048 {
        let mut radii = [0.0; 2];
        for (k, m) in [&mut two, &mut three].into_iter().enumerate() {
            let r = &mut m.robots[i];
            r.ammo = 1;
            r.cooldown = 0.;
            r.heat = 0.;
            r.vx = 1.;
            r.vy = -0.5;
            let (origin, axis) = physics::muzzle(r);
            m.fire_2027(&actions);
            let p = m.projectiles.pop().unwrap();
            assert_eq!(origin, [p.x, p.y, p.z]);
            let v = rapier3d::na::Vector3::new(p.vx - 1., p.vy + 0.5, p.vz - m.robots[i].vz);
            assert!((v.norm() - m.robot_models[&model.to_string()]["muzzle_speed_mps"].as_f64().unwrap()).abs() < 1e-9);
            let theta = v.normalize().dot(&rapier3d::na::Vector3::from(axis)).clamp(-1., 1.).acos();
            assert!(theta.to_degrees() <= [0.3, 0.2][k]);
            radii[k] = 10. * theta.tan();
            sums[k] += radii[k].powi(2);
        }
        assert!((radii[0] - radii[1] * 1.5).abs() < 0.000001);
    }
    eprintln!("10 m RMS (mm) {:?}", sums.map(|s| (s/2048.).sqrt()*1000.));
    assert!(((sums[0]/sums[1]).sqrt()-1.5).abs() < 0.00002);
}

#[test]
fn tdt_upright_elevation_reaches_and_stops_at_35_degrees() {
    let mut m = Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2774)]), None, true).unwrap();
    let i = robot(&m, "red-7");
    for _ in 0..20 {
        m.step(&json!({"player_drive":true,"red":{"7":{"aim":0.0,"pitch":0.78}}}));
    }
    let mut r = m.robots[i].clone();
    assert_eq!(r.transform_progress, 0.);
    assert!((r.pitch.to_degrees()-35.).abs()<1e-8, "pitch {}",r.pitch.to_degrees());
    for _ in 0..20 {
        m.step(&json!({"player_drive":true,"red":{"7":{"aim":0.0,"pitch":-0.78}}}));
    }
    assert!((m.robots[i].pitch.to_degrees()+10.).abs()<1e-8);
    // Compare the local mechanical stop independently of any terrain roll.
    r.quaternion = [0.,0.,0.,1.];
    let (_,axis) = physics::muzzle(&r);
    assert!((axis[2].asin().to_degrees()-35.).abs()<1e-8);
    r.heading = 0.;
    r.aim = 0.;
    r.tdt_major_yaw = Some(std::f64::consts::FRAC_PI_2);
    let eye = Engine::eye(&r);
    assert!((eye[0]-r.x-0.220).abs()<1e-9);
    assert!((eye[1]-r.y-0.0565).abs()<1e-9);
    assert!((eye[2]-r.z-0.207).abs()<1e-9);
    for side in [1,3] {
        let center=physics::armor_axes(&r,side).0;
        assert!((center.z-0.108-0.009*15_f64.to_radians().sin()).abs()<1e-9);
    }
    for degrees in [-10_f64, 0., 35.] {
        r.pitch = degrees.to_radians();
        assert_eq!(Engine::eye(&r),eye);
        assert_eq!(physics::sight_direction(&r),[1.,0.,0.]);
        assert!((physics::muzzle(&r).1[2].asin().to_degrees()-degrees).abs()<1e-8);
    }
}

#[test]
fn tdt_folded_axis_follows_the_left_side_of_the_rig() {
    let m = Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2774)]), None, true).unwrap();
    let mut r = m.robots[robot(&m, "red-7")].clone();
    r.quaternion = [0.,0.,0.,1.];
    r.transform_progress = 1.;
    let (origin, axis) = physics::muzzle(&r);
    // GLB rolls the 176 mm yoke towards Three -Z, beside the left armour.
    let tilt = (-10_f64).to_radians();
    assert!((origin[1]-r.y+0.176 + r.muzzle_reach_m*tilt.sin() + 0.010*tilt.cos()).abs() < 1e-9);
    assert!((axis[1]+tilt.sin()).abs()<1e-9);
    assert!((axis[2]-13_f64.to_radians().sin()*tilt.cos()).abs()<1e-9);
}

#[test]
fn tdt_folded_sentry_passes_the_player_road_tunnel_and_unfolds() {
    let mut m = Engine::new_with_terrain(42, 60.0, "rmuc2027",
        lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, 2774)]), None, true).unwrap();
    let i = robot(&m, "red-7");
    let x = 9.32;
    let yaw = std::f64::consts::FRAC_PI_2;
    place(&mut m, i, x, 11.7);
    let r = &mut m.robots[i];
    r.heading = yaw;
    r.quaternion = [0.0, 0.0, (yaw/2.).sin(), (yaw/2.).cos()];
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    for _ in 0..60 {
        m.step(&json!({"player_drive":true,"red":{"7":{"transform":true,"heading":yaw}}}));
    }
    let r = &m.robots[i];
    assert!(r.transform_progress > 0.999 && (r.pitch.to_degrees()+10.).abs()<1e-7);
    assert!((r.muzzle_height_m - 0.186).abs()<1e-7);
    let mut under_roof = false;
    for _ in 0..400 {
        let r = &m.robots[i];
        let steer = (x-r.x)*1.5;
        if !under_roof && r.y >= 12.84 {
            for _ in 0..10 {
                m.step(&json!({"player_drive":true,"red":{"7":{"heading":yaw,"transform":false}}}));
            }
            let r = &m.robots[i];
            println!("TDT roof progress {} at y {} z {}", r.transform_progress,r.y,r.z);
            // Compare with the same command over ten ticks in free space.
            let free = 1.0 - 10.0 * DT / config().robot_designs["2774"]["transform_time_s"].as_f64().unwrap();
            assert!(r.transform_progress > free + 1e-6);
            assert!({let heights:[f64;49]=include!("tdt_envelope.in"); heights[(r.transform_progress*48.).round() as usize]} + r.z < 0.522616);
            under_roof=true;
        }
        m.step(&json!({"player_drive":true,"red":{"7":{"move":[steer,0.6],"heading":yaw,"transform":true,"power":120}}}));
        if m.robots[i].y > 13.62 {break;}
    }
    let r = &m.robots[i];
    println!("TDT exit {} {} {} up {} buffs {:?}", r.x,r.y,r.z,r.upright,r.crossing_buffs);
    assert!(under_roof && r.y > 13.4 && r.z > 0.15 && r.upright > 0.8 && !r.tipped);
    assert!(r.crossing_buffs.contains_key("tunnel_through"));
    for _ in 0..60 {
        m.step(&json!({"player_drive":true,"red":{"7":{"transform":false,"heading":yaw}}}));
    }
    assert!(m.robots[i].transform_progress<1e-7);
}

#[test]
fn sentry_yaw_leads_reverses_and_recentres_without_moving_the_bore() {
    for slot in [2773, 2774] {
        let mut m = Engine::new_with_terrain(42, 60.0, "rmuc2027",
            lineup(&[(1, 2711), (3, 2733), (4, 2734), (6, 2761), (7, slot)]), None, true).unwrap();
        let i = robot(&m, "red-7");
        let limit = if slot == 2773 { 10_f64.to_radians() } else { 0.16 };
        let wrap = |v:f64| v.sin().atan2(v.cos());
        let mut command = |yaw:f64| {
            let before = m.robots[i].aim;
            m.step(&json!({"player_drive":true,"red":{"7":{"aim":yaw,"pitch":0.0}}}));
            let r = &m.robots[i];
            let trim = if slot == 2773 { r.a234_trim_yaw.unwrap() }
                else { wrap(r.aim - r.tdt_major_yaw.unwrap()) };
            assert!(trim.abs() <= limit + 1e-9);
            assert!(wrap(r.aim-before).abs() <= 8.*DT+1e-6);
            let mut flat = r.clone();
            flat.quaternion = [0.,0.,0.,1.];
            flat.heading = 0.;
            let (o,axis) = physics::muzzle(&flat);
            assert!(wrap(axis[1].atan2(axis[0])-r.aim).abs()<1e-8);
            let mut centred=flat.clone();
            centred.a234_trim_yaw=Some(0.);
            centred.tdt_major_yaw=Some(r.aim);
            let base = physics::muzzle(&centred).0;
            let radius = if slot==2773 {0.030} else {0.136};
            assert!(((o[0]-base[0]).hypot(o[1]-base[1])-2.*radius*(trim/2.).sin().abs()).abs()<1e-8);
            trim
        };
        for _ in 0..30 { command(-0.04); }
        let lead=command(0.06);
        assert!(lead>0.065 && lead<0.1, "{slot} lead {lead}");
        let follow=command(0.06);
        assert!(follow>0. && follow<lead);
        for _ in 0..21 { command(0.06); }
        assert!(command(0.06).abs()<0.001);
        assert!((command(1.8)-limit).abs()<1e-8);
        assert!((command(-1.8)+limit).abs()<1e-8);
    }
}

#[test]
fn a234_muzzle_uses_offset_yaw_and_compensated_arm() {
    let m = Engine::new_with_lineups(42, 60.0, "rmuc2027", lineup(&[(7, 2773)])).unwrap();
    let mut r=m.robots[robot(&m,"red-7")].clone();
    r.quaternion=[0.,0.,0.,1.];
    r.aim=r.heading;
    r.pitch=0.;
    for p in [0.,0.2,0.6,1.] {
        r.transform_progress=p;
        let arm=78_f64.to_radians()*((p-0.2)/0.8).max(0.);
        let big=-10_f64.to_radians()*(5.*p).min(1.);
        r.muzzle_height_m=0.1762 + 0.113*arm.cos();
        let (o,d)=physics::muzzle(&r);
        assert!((o[0]-r.x-0.0001-0.03*big.cos()-0.113*arm.sin()-0.21933).abs()<1e-8);
        assert!((o[1]-r.y-0.03*big.sin()-0.0139).abs()<1e-8);
        assert!((o[2]-r.z-r.muzzle_height_m+0.00005).abs()<1e-8);
        assert_eq!(d,[1.,0.,0.]);
    }
}

#[test]
fn private_module_poses_and_speed_exit() {
    use rapier3d::na::Vector3;
    let mut m=Engine::new_with_lineups(42,60.0,"rmuc2027",lineup(&[(7,2774)])).unwrap();
    let i=robot(&m,"red-7");
    let mut r=m.robots[i].clone();
    r.quaternion=[0.,0.,0.,1.];
    r.heading=0.;
    let step=|source:&str,xyz:[f64;3],axis:[f64;3]|json!({
        "xyz":xyz,"axis":axis,"rotation":[0,0,0,1],"source":source,"min":-100,"max":100,
        "slide":false,"gain":1,"bias":0
    });
    let x=[1.,0.,0.];let y=[0.,1.,0.];let z=[0.,0.,1.];
    let mut adapter=step("fixed",[0.;3],x);
    let h=std::f64::consts::FRAC_1_SQRT_2;
    adapter["rotation"]=json!([h,0,0,h]);
    let pan=step("Turret",[0.,0.134,0.],y);
    let head=json!([adapter,pan,step("Roll",[-0.04,0.052,0.],x),step("TrimYaw",[0.176,0.076,0.],y),step("GunPitch",[0.,0.1,0.],z)]);
    let layout=json!({"scale":1,"lift":0,"exit_offset":0.009,
        "vt03":{"xyz":[0.0565,0.073,-0.22],"normal":x,"up":y,"path":[adapter,pan]},
        "aim":{"xyz":[0.155,-0.029,0],"normal":x,"up":y,"path":head},
        "speed":{"xyz":[0.150,0.010,0],"normal":x,"up":y,"path":head}});
    let mut bad=layout.clone();
    bad["speed"]["normal"]=json!([0,1,0]);
    assert!(Engine::inspect_private_mounts(&bad).is_err());
    m.robots[i].private_armor=Some([[0.;7];4]);
    m.configure_private_mounts(&json!({"red-7":layout})).unwrap();
    let close=|a:[f64;3],b:[f64;3]|assert!((Vector3::from(a)-Vector3::from(b)).norm()<1e-9,"{a:?} {b:?}");
    for yaw in [-2.8,0.,1.3] {
        r.aim=yaw;
        r.tdt_major_yaw=Some(yaw-0.12);
        for pitch in [-10_f64,0.,35.] {
            r.pitch=pitch.to_radians();
            for t in [0.,0.1,0.5,0.8,1.] {
                r.transform_progress=t;
                let mut custom=r.clone();
                custom.private_mounts=m.robots[i].private_mounts.clone();
                close(Engine::eye(&custom),Engine::eye(&r));
                let (a,aq)=physics::assist_lens(&custom).unwrap();
                let (b,bq)=physics::assist_lens(&r).unwrap();
                close(a.into(),b.into());
                assert!(aq.angle_to(&bq)<1e-9);
                let (p,d)=physics::muzzle(&custom);
                let (p0,d0)=physics::muzzle(&r);
                close(p,p0);close(d,d0);
            }
        }
    }
    let mut shifted=layout;
    shifted["speed"]["xyz"][0]=json!(0.152);
    m.configure_private_mounts(&json!({"red-7":shifted})).unwrap();
    let (p,d)=physics::muzzle(&r);
    r.private_mounts=m.robots[i].private_mounts.clone();
    close(physics::muzzle(&r).0,(Vector3::from(p)+Vector3::from(d)*0.002).into());
}
