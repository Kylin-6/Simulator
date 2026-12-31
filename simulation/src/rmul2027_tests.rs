use super::*;

fn game() -> Engine {
    Engine::new(42, 300., RMUL_MAP).unwrap()
}

// Exercise the projectile sweep, including the driving hull and field, before
// the referee sees the shot. Coordinates are in the target's chassis frame.
fn target_range(model: u32, slot: u32) -> (Engine, usize) {
    let teams = ["red", "blue"].map(|side| (side.to_owned(), vec![
        Deployment { slot: 1, model: if slot == 1 { model } else { 2711 } },
        Deployment { slot: 3, model: if slot == 3 { model } else { 2733 } },
        Deployment { slot: 7, model: if slot == 7 { model } else { 2771 } },
    ]));
    let mut m = Engine::new_with_terrain(42, 300., RMUL_MAP, Some(teams.into()), None, true).unwrap();
    let i = robot(&m, "blue", slot);
    let r = &mut m.robots[i];
    r.x = 6.;
    r.y = 4.;
    r.z = height_at(&m.court, r.x, r.y);
    r.heading = 0.;
    r.quaternion = [0., 0., 0., 1.];
    r.zone_contacts.clear();
    let mut world = physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs);
    world.enable_player_drive(&mut m.robots);
    m.physics = Some(world);
    m.micro_dt = physics::PHYSICS_DT;
    (m, i)
}

fn shoot_plate(m: &mut Engine, i: usize, point: [f64; 3], face: usize, shooter: u32) -> f64 {
    m.events.clear();
    let source = robot(m, "red", shooter);
    let damage = m.robots[source].damage;
    let total = m.teams["red"].attack_damage;
    let r = &m.robots[i];
    let hp = r.hp;
    let (s,c) = (face as f64 * std::f64::consts::FRAC_PI_2).sin_cos();
    let role = m.robots[source].role.clone();
    m.projectiles.push(Projectile {
        id: 1, source: m.robots[source].id.clone(), team: "red".into(),
        damage: m.specs[&role].damage, role, radius: 0.0084, deployed: false,
        x: r.x + point[0] + c * 0.22, y: r.y + point[1] + s * 0.22,
        z: r.z + point[2], vx: -24.6 * c, vy: -24.6 * s, vz: 0., remaining: 1.,
    });
    for _ in 0..2 {
        m.fly_projectiles(0., 0.);
    }
    let loss = hp - m.robots[i].hp;
    assert_eq!(m.robots[source].damage - damage, loss);
    assert_eq!(m.teams["red"].attack_damage - total, loss);
    assert_eq!(m.events.iter().filter(|e| e["type"] == "hit").count(), usize::from(loss > 0.));
    m.projectiles.clear();
    loss
}

#[test]
fn small_round_reaches_visible_league_plates() {
    // Lower half of the dogleg's rear plate and the recessed front plate.
    let (mut m, i) = target_range(2771, 7);
    assert_eq!(shoot_plate(&mut m, i, [-0.247803, 0., 0.1], 2, 3), 20.);
    assert_eq!(shoot_plate(&mut m, i, [0.222803, 0., 0.16], 0, 3), 20.);
    assert_eq!(shoot_plate(&mut m, i, [0.01, 0.239348, 0.155], 1, 3), 20.);
    assert_eq!(shoot_plate(&mut m, i, [0.01, -0.239348, 0.155], 3, 3), 20.);
    assert_eq!(shoot_plate(&mut m, i, [0.222803, 0., 0.16], 0, 3), 0.);
    m.tick += 1;
    assert_eq!(shoot_plate(&mut m, i, [0.222803, 0.12, 0.16], 0, 3), 0.);
    assert_eq!(shoot_plate(&mut m, i, [0.222803, 0., 0.16], 0, 3), 20.);
    let (mut m, i) = target_range(305, 3);
    assert_eq!(shoot_plate(&mut m, i, [0.248348, 0., 0.22], 0, 7), 20.);
}

#[test]
fn small_round_contacts_the_edge_but_not_empty_space_or_chassis() {
    // The 135 mm face ends at 67.5 mm. A 16.8 mm ball still touches it at 73 mm.
    let (mut m, i) = target_range(2733, 3);
    let (center, _, right, _) = physics::armor_axes(&m.robots[i], 0);
    let edge = |y: f64, z: f64| (center + right * y + rapier3d::na::Vector3::new(0., 0., z)).into();
    assert_eq!(shoot_plate(&mut m, i, edge(0.077, 0.), 0, 3), 0.);
    assert_eq!(shoot_plate(&mut m, i, edge(0.075, 0.067965), 0, 3), 0.);
    assert_eq!(shoot_plate(&mut m, i, edge(0.073, 0.), 0, 3), 20.);
}

fn check_detector_edges(r: &Robot, face: usize) {
    let (center, normal, right, up) = physics::armor_axes(r, face);
    let base = rapier3d::na::Vector3::new(r.x, r.y, r.z) + center;
    let hit = |u: f64, v: f64, radius: f64| {
        let origin = base + right * u + up * v + normal * 0.05;
        physics::armor_hit(r, origin.into(), (-normal * 0.10).into(), radius).map(|h| h.1)
    };
    // Independently probe all four limits of the 135 x 125 mm detector.
    // A ball can reach an edge, but cannot fill a square around the corner.
    for sign in [-1., 1.] {
        for radius in [0., 0.0084] {
            assert_eq!(hit(sign * (0.0674 + radius), 0., radius), Some(face));
            assert_eq!(hit(sign * (0.0676 + radius), 0., radius), None);
            assert_eq!(hit(0., sign * (0.0624 + radius), radius), Some(face));
            assert_eq!(hit(0., sign * (0.0626 + radius), radius), None);
        }
        assert_eq!(hit(sign * 0.073, 0.068, 0.0084), Some(face));
        assert_eq!(hit(sign * 0.074, 0.069, 0.0084), None);
    }
}

#[test]
fn origin_detectors_rotate_with_deck_and_side_carriers() {
    let (mut m, i) = target_range(2735, 3);
    let r = &mut m.robots[i];
    r.transform_progress = 1.;
    r.armor_hit_centers_m = Some(physics::folding_infantry::plates(2735, 1.));
    let deck = physics::folding_infantry::pose(2735, 1.)[2];
    let tilt = 15_f64.to_radians();
    assert!((physics::armor_normal(r, 0).z - (tilt + deck).sin()).abs() < 1e-9);
    assert!((physics::armor_normal(r, 1).x + tilt.sin() * (deck - 0.09).sin()).abs() < 1e-9);
    for face in 0..4 {
        check_detector_edges(r, face);
    }
}

#[test]
fn small_round_reaches_each_league_chassis_face() {
    let mut blocked = vec![];
    for (slot, models) in [(1, &[2711,2712][..]), (3, &[305,2733,2734,2735,2736,2737,2738]),
                           (7, &[2771,2773,2774,2775,2776])] {
        for &model in models {
            let (mut m, i) = target_range(model, slot);
            let centers = m.robots[i].armor_hit_centers_m.unwrap();
            for (face, center) in centers.into_iter().enumerate() {
                check_detector_edges(&m.robots[i], face);
                if shoot_plate(&mut m, i, center, face, 3) != 20. {
                    blocked.push((model, face, center));
                }
            }
        }
    }
    assert!(blocked.is_empty(), "{blocked:?}");
}

#[test]
fn damage_is_normal_speed_gated_defended_and_credited_without_levels() {
    let mut m = game();
    let i = robot(&m, "blue", 3);
    let red = robot(&m, "red", 3);
    let r = &m.robots[i];
    let point = [
        r.x + r.chassis_size_m[0] / 2.,
        r.y,
        r.z + r.armor_center_z_m,
    ];
    let normal = physics::armor_normal(r, physics::face_at_point(r, point));
    let source = m.robots[red].id.clone();
    let hit = |m: &mut Engine, speed: f64| {
        let p = Projectile {
            id: 1,
            source: source.clone(),
            team: "red".into(),
            role: "infantry".into(),
            x: point[0],
            y: point[1],
            z: point[2],
            vx: -speed * normal.x,
            vy: -speed * normal.y,
            vz: -speed * normal.z,
            remaining: 1.,
            damage: 20.,
            radius: 0.0084,
            deployed: false,
        };
        m.robot_hit_2027(i, &p, point[0], point[1], point[2]);
    };
    hit(&mut m, 11.99);
    assert_eq!(m.robots[i].hp, 350.);
    m.robots[i].defense_buff = 0.25;
    hit(&mut m, 25.);
    hit(&mut m, 25.);
    assert_eq!(m.teams["red"].attack_damage, 15.);
    m.tick += 1;
    m.robots[i].hp = 5.;
    hit(&mut m, 25.);
    assert_eq!(m.teams["red"].attack_damage, 20.);
    assert_eq!(m.teams["red"].kills, 1);
    assert_eq!(m.robots[red].experience, 0.);
    assert_eq!(m.teams["blue"].control, Some(590));
    assert_eq!(m.robots[i].rmul.as_ref().unwrap().deaths, 1);
}

#[test]
fn muzzle_speed_penalty_heat_cooldown_and_power_are_independent() {
    let mut m = game();
    let i = robot(&m, "red", 1);
    let key = m.robots[i].design_slot().to_string();
    let mut actions = vec![Action::default(); m.robots.len()];
    actions[i].fire = true;
    m.robots[i].ammo = 10;
    m.robots[i].launcher = "installed".into();
    m.apply_performance_2027(i, true);
    m.robot_models.get_mut(&key).unwrap()["muzzle_speed_mps"] = json!(18.0);
    m.fire_2027(&actions);
    assert_eq!(m.robots[i].overspeed_lock_until, 15.);
    m.tick = 15 * SECOND;
    m.robots[i].cooldown = 0.;
    m.robot_models.get_mut(&key).unwrap()["muzzle_speed_mps"] = json!(18.5);
    m.fire_2027(&actions);
    assert_eq!(m.robots[i].overspeed_lock_until, 35.);
    m.tick = 35 * SECOND;
    m.robots[i].cooldown = 0.;
    m.robot_models.get_mut(&key).unwrap()["muzzle_speed_mps"] = json!(19.9);
    m.fire_2027(&actions);
    assert!(m.robots[i].overspeed_permanent_lock && m.robots[i].overheated);
    m.robots[i].power_w = 100.;
    m.robots[i].buffer_energy_j = 1.;
    m.settle_heat_power_2027(i);
    assert_eq!(m.robots[i].power_cutoff_until, 40.);
    assert!((m.robots[i].heat - 293.4).abs() < 1e-6);
    for _ in 0..45 {
        m.settle_heat_power_2027(i);
    }
    assert!(!m.robots[i].overheated && m.robots[i].overspeed_permanent_lock);
}

#[test]
fn invalid_roster_and_unavailable_remote_features() {
    assert!(Engine::new(42, 420., RMUL_MAP).is_err());
    let mut m = game();
    assert!(m
        .configure_sentries_2027(Some(&json!({"red":"semi_automatic"})), None)
        .is_err());
    let one = vec![Deployment {
        slot: 1,
        model: m.robots[robot(&m, "red", 1)].design_slot(),
    }];
    let short = [("red".to_string(), one.clone()), ("blue".to_string(), one)].into();
    assert!(Engine::new_with_lineups(42, 300., RMUL_MAP, Some(short)).is_err());
    let red = robot(&m, "red", 3);
    m.teams.get_mut("red").unwrap().resources = 1000.;
    m.robots[red].hp = 250.;
    m.advance(&json!({"red":{"3":{"remote_heal":true,"buy_ammo":{"remote":true,"amount":10}},
        "7":{"posture":"attack","posture_enhanced":true}},"player_field":true,"player_armor":"red"}));
    assert_eq!(m.teams["red"].resources, 1000.);
    assert!(m.robots[red].pending_heal.is_none());
    assert_eq!(m.robots[red].ammo, 0);
    assert!(m.robots[robot(&m, "red", 7)].posture.is_empty());
    assert!(m.armor.is_none());
}

fn place(m: &mut Engine, i: usize, id: &str) {
    let zone = m.court.zones.iter().find(|z| z.id == id).unwrap();
    let r = &mut m.robots[i];
    r.x = zone.x;
    r.y = zone.y;
    r.z = zone.card_z_m.unwrap();
    r.quaternion = [0., 0., 0., 1.];
}

#[test]
fn per_team_progress_neutral_partial_hold_contest_and_release() {
    let mut c = Capture::default();
    let mut owner = None;
    for _ in 0..4 {
        c.second(&mut owner, true, false);
    }
    c.second(&mut owner, false, false);
    assert_eq!(c.red, 4);
    assert!(owner.is_none());
    c.second(&mut owner, true, false);
    assert_eq!(owner.as_deref(), Some("red"));
    c.second(&mut owner, true, true);
    assert_eq!(c.red, 5);
    c.second(&mut owner, false, false);
    assert_eq!(c.red, 4);
    for _ in 0..3 {
        c.second(&mut owner, false, true);
    }
    assert_eq!(owner.as_deref(), Some("red"));
    c.second(&mut owner, false, true);
    assert_eq!((c.red, c.blue), (0, 0));
    assert!(owner.is_none());
    for _ in 0..8 {
        c.second(&mut owner, false, true);
    }
    assert_eq!((c.red, c.blue), (0, 5));
    assert_eq!(owner.as_deref(), Some("blue"));
}

#[test]
fn rfid_highland_contest_two_second_grace_and_control_debit() {
    let mut m = game();
    let red = robot(&m, "red", 3);
    let blue = robot(&m, "blue", 3);
    place(&mut m, red, "red_highland");
    for t in 1..=5 {
        m.tick = t * SECOND;
        m.update_rmul_zones();
        m.drain_rmul();
    }
    assert_eq!(m.teams["blue"].control, Some(599));
    assert_eq!(m.robots[red].defense_buff, 0.25);
    place(&mut m, blue, "red_highland");
    m.tick += SECOND;
    m.update_rmul_zones();
    assert!(m.zones["red_highland"].contested);
    place(&mut m, red, "central");
    m.tick += SECOND;
    m.update_rmul_zones();
    assert!(m.zones["red_highland"].contested);
    m.tick += SECOND;
    m.update_rmul_zones();
    assert_eq!(m.robots[red].defense_buff, 0.);
    assert_eq!(m.zones["red_highland"].capture.as_ref().unwrap().red, 4);
    assert_eq!(m.zones["central"].capture.as_ref().unwrap().red, 2);
}

#[test]
fn tunnel_crossing_is_direction_independent_and_other_cards_interrupt() {
    let mut m = game();
    let i = robot(&m, "red", 3);
    m.tick = 3 * SECOND;
    place(&mut m, i, "red_tunnel");
    m.update_rmul_zones();
    assert_eq!(m.robots[i].cooling_multiplier, 1.5);
    m.tick += 60 * SECOND;
    m.update_rmul_zones();
    assert_eq!(m.robots[i].cooling_multiplier, 1.);
    m.tick += 1;
    place(&mut m, i, "central");
    m.update_rmul_zones();
    m.tick += 1;
    place(&mut m, i, "red_supply");
    m.update_rmul_zones();
    assert_eq!(m.robots[i].cooling_multiplier, 1.);
    m.tick += 3 * SECOND + 1;
    place(&mut m, i, "red_tunnel");
    m.update_rmul_zones();
    assert_eq!(m.robots[i].cooling_multiplier, 1.);
    m.tick += SECOND;
    place(&mut m, i, "red_supply");
    m.update_rmul_zones();
    assert_eq!(m.robots[i].cooling_multiplier, 1.5);
}

#[test]
fn income_shop_and_comeback_only_apply_in_league_cases() {
    let mut m = game();
    let heavy = robot(&m, "red", 1);
    let infantry = robot(&m, "red", 3);
    let sentry = robot(&m, "red", 7);
    for t in 1..=300 {
        m.tick = t * SECOND;
        m.income_rmul();
    }
    assert_eq!(m.teams["red"].resources, 1200.);
    assert!(m.buy_rmul(sentry, &json!({"amount":10})).is_err());
    assert!(m.buy_rmul(infantry, &json!({"amount":11})).is_err());
    assert!(m
        .buy_rmul(heavy, &json!({"amount":1,"remote":true}))
        .is_err());
    assert!(m.buy_rmul(infantry, &json!({"amount":100})).is_ok());
    assert!(m.buy_rmul(heavy, &json!({"amount":10})).is_ok());
    assert_eq!(m.teams["red"].resources, 1000.);
    assert_eq!(m.robots[heavy].ammo, 10);
    place(&mut m, infantry, "central");
    assert!(m.buy_rmul(infantry, &json!({"amount":10})).is_err());
    for control in [405, 395, 450, 400, 200, 100] {
        m.teams.get_mut("red").unwrap().control = Some(control);
        m.income_rmul();
    }
    assert_eq!(m.teams["red"].resources, 1400.);
    assert_eq!(m.teams["blue"].resources, 1200.);
    assert_eq!(m.comeback_rmul("red"), (0.5, 0.5));
    m.teams.get_mut("red").unwrap().control = Some(400);
    assert_eq!(m.comeback_rmul("red"), (0.67, 0.33));
    m.robots[heavy].hp = 10.;
    m.heal_rmul();
    assert_eq!(m.robots[heavy].hp, 43.);
}

#[test]
fn death_revive_weak_return_and_repeated_bar() {
    let mut m = game();
    let i = robot(&m, "red", 3);
    place(&mut m, i, "central");
    m.robots[i].heat = 60.;
    m.robots[i].buffer_energy_j = 8.;
    m.death_rmul(i);
    assert_eq!(m.teams["red"].control, Some(590));
    assert_eq!((m.robots[i].heat, m.robots[i].buffer_energy_j), (0., 60.));
    for t in 1..5 * SECOND {
        m.tick = t;
        m.recover_rmul();
    }
    assert!(!m.robots[i].alive);
    m.tick += 1;
    m.recover_rmul();
    m.update_rmul_zones();
    assert!(m.robots[i].alive && m.robots[i].weak && m.robots[i].invulnerable);
    assert_eq!(m.robots[i].hp, 70.);
    assert!(!m.zones["central"].occupants.contains(&m.robots[i].id));
    m.tick += 30 * SECOND;
    m.update_rmul_zones();
    assert!(m.robots[i].weak && !m.robots[i].invulnerable);
    place(&mut m, i, "red_supply");
    m.update_rmul_zones();
    assert!(!m.robots[i].weak);
    m.death_rmul(i);
    assert_eq!(m.robots[i].respawn_required, 10.);
    assert_eq!(m.teams["red"].control, Some(580));
}

#[test]
fn r45_forbidden_and_cards_include_referee_damage_but_not_xp() {
    let mut m = game();
    let i = robot(&m, "red", 7);
    place(&mut m, i, "blue_supply");
    for t in 1..=3 * SECOND {
        m.tick = t;
        m.forbidden_rmul();
    }
    assert_eq!(m.robots[i].yellow_cards, 0);
    m.tick += 1;
    m.forbidden_rmul();
    assert_eq!(m.robots[i].yellow_cards, 1);
    assert_eq!(m.robots[i].hp, 340.);
    assert_eq!(m.robots[i].power_cutoff_until, m.time() + 2.);
    for _ in 0..10 * SECOND {
        m.tick += 1;
        m.forbidden_rmul();
    }
    assert_eq!(m.robots[i].hp, 220.);
    assert!(!m.robots[i].red_card);
    for _ in 0..10 * SECOND {
        m.tick += 1;
        m.forbidden_rmul();
    }
    assert!(m.robots[i].red_card);
    assert_eq!(m.teams["red"].control, Some(590));
    assert!(m.teams["blue"].attack_damage >= 400.);
    assert!(m.robots.iter().all(|r| r.experience == 0.));
    m.recover_rmul();
    assert!(!m.robots[i].alive);
}

#[test]
fn modules_locks_losses_cannot_be_sent_by_players() {
    let mut m = game();
    let i = robot(&m, "blue", 3);
    let id = m.robots[i].id.clone();
    m.advance(&json!({"blue":{"3":{"rmul_modules":{"main_offline":true}}}}));
    assert!(!m.robots[i].rmul_offline());
    m.process_referee_commands(Some(&json!([{"kind":"rmul_modules","robot":id,"values":{"armor_offline":2,"supercap_offline":true,"speed_offline":true}}])));
    m.tick = SECOND / 2;
    m.modules_rmul();
    m.update_referee_locks();
    assert!(m.robots[i].launcher_fault);
    assert_eq!(m.robots[i].hp, 338.);
    m.process_referee_commands(Some(&json!([{"kind":"rmul_modules","robot":id,"values":{"main_offline":true,"armor_offline":4}}])));
    m.tick = 2 * SECOND;
    m.modules_rmul();
    m.update_rmul_zones();
    assert_eq!(m.robots[i].hp, 320.);
    assert_eq!(m.teams["red"].attack_damage, 0.);
    assert!(m.robots[i].zone_contacts.is_empty());
    m.death_rmul(i);
    for _ in 0..5 * SECOND {
        m.tick += 1;
        m.recover_rmul();
    }
    assert_eq!(m.robots[i].respawn_progress, 0.);
}

#[test]
fn dual_launcher_six_seconds_then_five_automatic() {
    let (mut m, _) = target_range(2712, 1);
    let i = robot(&m, "red", 1);
    let mut actions = vec![Action::default(); m.robots.len()];
    actions[i].rpc = json!({"install_launcher":true});
    for t in 0..11 * SECOND {
        if t == 6 * SECOND {
            assert!(m.robots[i].initializing_launcher());
            actions[i].rpc = json!({});
            m.robots[i].vx = 2.;
        }
        assert_ne!(m.robots[i].launcher, "fitted");
        m.tick = t;
        m.before_step_rmul(&mut actions);
    }
    assert_eq!(m.robots[i].launcher, "fitted");
}

#[test]
fn installed_launcher_counts_the_confirmation_shot_and_can_be_removed() {
    let mut m = game();
    let i = robot(&m, "red", 1);
    assert!(m.robots[i].invulnerable);
    let mut actions = vec![Action::default(); m.robots.len()];
    actions[i].rpc = json!({"install_launcher":true});
    for t in 0..15 * SECOND {
        if t == 5 * SECOND { assert_eq!(m.robots[i].launcher_progress, 1.0 / 3.0); }
        if t == 10 * SECOND {
            assert!(m.robots[i].initializing_launcher());
            actions[i].rpc = json!({});
        }
        assert_ne!(m.robots[i].launcher, "fitted");
        m.tick = t;
        m.before_step_rmul(&mut actions);
    }
    assert_eq!(m.robots[i].launcher, "fitted");
    m.robots[i].ammo = 2;
    actions[i].fire = true;
    m.fire_2027(&actions);
    assert_eq!(m.robots[i].launcher, "installed");
    assert_eq!(m.robots[i].max_hp, 450.);
    assert_eq!(m.robots[i].heat, 100.);
    assert_eq!(m.robots[i].ammo, 1);
    assert_eq!(m.projectiles[0].damage, 200.);
    m.update_rmul_zones();
    assert!(!m.robots[i].invulnerable);
    assert!(m.heavy_enabled_rmul("red"));
    m.tick += 4 * SECOND;
    assert!(!m.heavy_enabled_rmul("red"));
    actions[i].rpc = json!({"remove_launcher":true});
    m.before_step_rmul(&mut actions);
    assert_eq!(m.robots[i].launcher, "unlocked");
    assert_eq!(m.robots[i].max_hp, 100.);
}

#[test]
fn result_priority_control_damage_alive_hp_draw_and_forfeit() {
    let mut m = game();
    m.tick = 300 * SECOND;
    assert!(m.winner_rmul());
    assert!(m.winner.is_none());
    let i = robot(&m, "red", 7);
    m.robots[i].hp = 1.;
    m.winner_rmul();
    assert_eq!(m.winner.as_deref(), Some("blue"));
    m.teams.get_mut("red").unwrap().attack_damage = 50.;
    m.winner_rmul();
    assert_eq!(m.winner.as_deref(), Some("red"));
    m.lose_control_rmul("red", 1);
    m.winner_rmul();
    assert_eq!(m.winner.as_deref(), Some("blue"));
    m.tick = SECOND;
    m.lose_control_rmul("blue", 600);
    m.winner_rmul();
    assert_eq!(m.winner.as_deref(), Some("red"));
    assert_eq!(m.reason.as_deref(), Some("control_zero"));
    let mut n = game();
    n.process_referee_commands(Some(&json!([{"kind":"forfeit","team":"red"}])));
    assert_eq!(n.teams["red"].control, Some(0));
    assert_eq!(n.winner.as_deref(), Some("blue"));
    assert_eq!(n.time(), 300.);
}

fn robot(m: &Engine, team: &str, slot: u32) -> usize {
    m.robots
        .iter()
        .position(|r| r.team == team && r.slot == slot)
        .unwrap()
}

#[test]
fn league_kickoff_and_commands() {
    let mut m = game();
    assert_eq!(m.robots.len(), 6);
    let i = robot(&m, "red", 3);
    assert_eq!(m.robots[i].hp, 350.);
    assert_eq!(m.robots[robot(&m, "red", 7)].ammo, 750);
    assert_eq!(m.robots[robot(&m, "red", 1)].hp, 100.);
    assert_eq!(m.countdown_drive(&json!({"red":{"3":{"move":[1,0]}}})), 0.);
    assert_eq!(m.countdown_ticks, 0);
    m.advance(&json!({"red":{"3":{"profile":{"chassis":"power","weapon":"burst"}}}}));
    let r = &m.robots[i];
    assert_eq!(
        (r.hp, r.power_limit, r.max_heat, r.cooling_rate),
        (300., 90., 230., 14.)
    );
    assert_eq!(m.teams["red"].control, Some(600));
    assert_eq!(m.teams["red"].resources, 0.);
    assert_eq!(m.snapshot()["zones"]["central"]["capture"]["red"], 0);
    assert_eq!(
        m.observation("red", None)["rulebook_rules"]["match"]["duration_s"],
        300
    );
}

#[test]
fn sentries_realign_after_being_pushed_against_the_highland_riser() {
    let mut m = Engine::new_with_terrain(42, 300., RMUL_MAP, None, None, true).unwrap();
    // Both 2771s against the lip, offset along it as on the return from supply.
    for (team, x, y, yaw) in [
        ("red", 2.215, 3.603, std::f64::consts::FRAC_PI_2),
        ("blue", 9.785, 4.397, -std::f64::consts::FRAC_PI_2),
    ] {
        let i = robot(&m, team, 7);
        let r = &mut m.robots[i];
        r.x = x;
        r.y = y;
        r.z = height_at(&m.court, x, y);
        r.heading = yaw;
        r.quaternion = [0., 0., (yaw / 2.).sin(), (yaw / 2.).cos()];
    }
    m.physics = Some(physics::PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs));
    m.advance(&json!({"player_drive":true,"player_field":true}));
    // Check the capture while both sentries are still on their cards.
    // Low HP can legitimately send them back to supply afterwards.
    for _ in 0..100 {
        let orders = json!({"red":{"7":m.league_action("red",7)},"blue":{"7":m.league_action("blue",7)}});
        m.advance(&orders);
        m.advance(&orders);
        if m.zones["red_highland"].owner.is_some() && m.zones["blue_highland"].owner.is_some() {
            break;
        }
    }
    for team in ["red", "blue"] {
        let id = format!("{team}_highland");
        let zone = &m.zones[&id];
        assert_eq!(zone.owner.as_deref(), Some(team));
        assert!(zone.occupants.contains(&format!("{team}-7")));
        assert!(m.robots[robot(&m, team, 7)].last_raw_zones.contains(&id));
    }
}

#[test]
fn league_six_driver_opening() {
    league_drivers(600);
}

#[test]
#[ignore = "full five-minute physics simulation"]
fn league_full_match() {
    league_drivers(6000);
}

fn league_drivers(ticks: u64) {
    let mut m = Engine::new_with_terrain(42, 300., RMUL_MAP, None, None, true).unwrap();
    m.advance(&json!({"player_drive":true,"player_field":true}));
    let mut tunnel = [false; 2];
    let mut center = [false; 2];
    let mut high = [false; 2];
    let mut controlled = [0; 2];
    let mut contested = 0;
    for _ in 1..ticks {
        let mut orders = json!({"red":{},"blue":{}});
        for (i, team) in ["red", "blue"].iter().copied().enumerate() {
            for slot in [1, 3, 7] {
                orders[team][slot.to_string()] = m.league_action(team, slot);
                let r = &m.robots[robot(&m, team, slot)];
                tunnel[i] |= r.crossing_buffs.contains_key("tunnel");
                center[i] |= r.last_raw_zones.iter().any(|z| z == "central");
            }
            if m.zones["central"].owner.as_deref() == Some(team) {
                controlled[i] += 1;
            }
            high[i] |= m.zones[&format!("{team}_highland")].owner.as_deref() == Some(team);
        }
        m.advance(&orders);
        if m.zones["central"].contested {
            contested += 1;
        }
        if m.status == "finished" {
            break;
        }
    }
    assert_eq!(tunnel, [true; 2]);
    assert_eq!(center, [true; 2]);
    if ticks == 6000 {
        assert_eq!(m.status, "finished");
        assert_eq!(high, [true; 2]);
        assert!(contested > 0 && controlled.iter().sum::<i32>() > 0);
        eprintln!("central red/blue {controlled:?}, contested {contested} ticks");
        for (side, t) in &m.teams {
            eprintln!(
                "{side} control {:?} held {} kills {} damage {}",
                t.control, t.captured_seconds, t.kills, t.attack_damage
            );
            assert!(t.captured_seconds > 0. && t.attack_damage > 0.);
        }
    }
}

#[test]
fn league_climber_switches_between_relief_center_and_flank() {
    let mut m = game();
    let i = robot(&m, "red", 3);
    let j = robot(&m, "red", 7);
    let k = robot(&m, "red", 1);
    // Exercise the policy using the deployed 305's step capability.
    m.robots[i].step_climb_m = config().robot_designs["305"]["step_climb_m"]
        .as_f64()
        .unwrap();
    place(&mut m, i, "central");
    m.robots[i].y = 3.2;
    m.robots[i].ammo = 50;
    m.robots[j].weak = true;
    let relief = m.league_action("red", 3);
    assert_eq!(relief["climb"], 1.);
    assert!(relief["move"][0].as_f64().unwrap() < 0.);
    m.robots[j].weak = false;
    place(&mut m, j, "red_highland");
    m.robots[j].last_raw_zones = vec!["red_highland".into()];
    m.robots[i].y = 4.8;
    m.zones.get_mut("red_highland").unwrap().owner = Some("red".into());
    m.zones.get_mut("central").unwrap().owner = Some("red".into());
    assert!(m.league_action("red", 3)["climb"].is_null());
    place(&mut m, k, "central");
    m.robots[k].last_raw_zones = vec!["central".into()];
    let raid = m.league_action("red", 3);
    assert_eq!(raid["climb"], 1.);
    assert!(raid["move"][0].as_f64().unwrap() > 0.);
    m.zones.get_mut("central").unwrap().contested = true;
    assert!(m.league_action("red", 3)["climb"].is_null());
    m.teams.get_mut("red").unwrap().control = Some(300);
    assert_eq!(m.league_action("red", 3)["climb"], 1.);
}

#[test]
fn league_low_hp_defends_at_buzzer_but_weak_must_recover() {
    let mut m = game();
    let i = robot(&m, "red", 3);
    place(&mut m, i, "central");
    m.robots[i].last_raw_zones = vec!["central".into()];
    m.robots[i].hp = 40.;
    m.robots[i].ammo = 40;
    let lateral = |m: &Engine| m.league_action("red", 3)["move"][1].as_f64().unwrap();
    assert!(lateral(&m) > 0.);
    m.tick = 5980;
    assert!(lateral(&m) < 0.);
    m.robots[i].weak = true;
    assert!(lateral(&m) > 0.);
}

#[test]
fn dual_riser_and_highland_spin() {
    let teams = ["red", "blue"].map(|side| (side.to_owned(), vec![
        Deployment { slot: 1, model: 2712 },
        Deployment { slot: 3, model: 2733 },
        Deployment { slot: 7, model: 2771 },
    ]));
    let mut m = Engine::new_with_terrain(42, 300., RMUL_MAP, Some(teams.into()), None, true).unwrap();
    m.advance(&json!({"player_drive":true,"player_field":true}));
    // Force both heavies to take over the highlands after fitting.
    for r in &mut m.robots {
        if r.slot != 1 {
            r.red_card = true;
        }
    }
    let mut lifted = [false; 2];
    let mut captured = [false; 2];
    let mut spun = [false; 2];
    for _ in 0..500 {
        let mut orders = json!({"red":{},"blue":{}});
        for (i, team) in ["red", "blue"].into_iter().enumerate() {
            let r = &m.robots[robot(&m, team, 1)];
            let a = m.league_action(team, 1);
            if a["climb"] == 1. {
                assert!(a["yaw_rate"].is_null());
            }
            let id = format!("{team}_highland");
            lifted[i] |= r.rear_slide_m.unwrap() > 0.15;
            if r.last_raw_zones.contains(&id) && r.z > 0.15 {
                captured[i] |= m.zones[&id].owner.as_deref() == Some(team);
                spun[i] |= a["yaw_rate"].is_number() && r.angular_velocity[2].abs() > 0.5
                    && r.launcher == "installed";
            }
            orders[team]["1"] = a;
        }
        m.advance(&orders);
    }
    assert_eq!(lifted, [true; 2]);
    assert_eq!(captured, [true; 2]);
    assert_eq!(spun, [true; 2]);
}

#[test]
fn heavy_rail_entry() {
    for model in [2711, 2712] {
        for raid in [false, true] {
            let teams = ["red", "blue"].map(|side| (side.to_owned(), vec![
                Deployment { slot: 1, model },
                Deployment { slot: 3, model: 2733 },
                Deployment { slot: 7, model: 2771 },
            ]));
            let mut m = Engine::new_with_terrain(42, 300., RMUL_MAP, Some(teams.into()), None, true).unwrap();
            for team in ["red", "blue"] {
                let i = robot(&m, team, 1);
                let r = &mut m.robots[i];
                let (x,y,yaw) = if (team == "red") != raid {
                    (4.86, 3.2, std::f64::consts::PI)
                } else {
                    (7.14, 4.8, 0.)
                };
                (r.x,r.y,r.heading,r.aim) = (x,y,yaw,yaw);
                r.z = height_at(&m.court,x,y);
                r.quaternion = [0.,0.,(yaw/2.).sin(),(yaw/2.).cos()];
                r.launcher = "installed".into();
                r.ammo = 9;
            }
            m.physics = Some(physics::PhysicsWorld::new(&m.court,&m.robots,&config().robot_designs));
            m.advance(&json!({"player_drive":true,"player_field":true}));
            // Even a sustained forward command must not lift against the rail.
            for _ in 0..20 {
                let dx = if raid { 1. } else { -1. };
                m.advance(&json!({"red":{"1":{"move":[dx,0.],"climb":1.}},
                                  "blue":{"1":{"move":[-dx,0.],"climb":1.}}}));
                assert!(!m.events.iter().any(|e| e["type"] == "step_climb"));
            }
            let mut reached = [false; 2];
            for t in 0..220 {
                let mut orders = json!({"red":{},"blue":{}});
                for (j,team) in ["red","blue"].into_iter().enumerate() {
                    let s = robot(&m,team,7);
                    let b = robot(&m,team,3);
                    m.robots[s].red_card = !raid;
                    m.robots[b].red_card = !raid;
                    if raid {
                        m.robots[b].last_raw_zones = vec!["central".into()];
                        m.zones.get_mut("central").unwrap().owner = Some(team.into());
                        m.zones.get_mut("central").unwrap().contested = false;
                        m.zones.get_mut(&format!("{team}_highland")).unwrap().contested = false;
                        m.zones.get_mut(&format!("{team}_highland")).unwrap().owner = Some(team.into());
                    }
                    let a = m.league_action(team,1);
                    let r = &m.robots[robot(&m,team,1)];
                    let home = (team == "red") != raid;
                    let id = if home { "red_highland" } else { "blue_highland" };
                    if t == 0 { assert!(a["climb"].is_null()); }
                    reached[j] |= r.z > 0.15 && r.last_raw_zones.iter().any(|z| z == id);
                    orders[team]["1"] = a;
                }
                if reached == [true;2] { break; }
                m.advance(&orders);
            }
            assert_eq!(reached,[true;2],"{model} raid={raid}");
        }
    }
}

#[test]
fn dual_holds_spine_up_while_spinning_without_a_shot() {
    let (mut m, i) = target_range(2712, 1);
    for r in &mut m.robots {
        if r.team == "red" { r.red_card = true; }
    }
    m.robots[i].launcher = "installed".into();
    m.robots[i].ammo = 9;
    m.advance(&json!({"player_drive":true,"player_field":true}));
    let mut spinning = false;
    for tick in 0..120 {
        let a = m.league_action("blue", 1);
        assert_eq!(a["fire"], false);
        assert_eq!(a["track_launcher"], true);
        m.advance(&json!({"blue":{"1":a}}));
        let r = &m.robots[i];
        spinning |= r.angular_velocity[2].abs() > 0.5;
        if tick >= 30 {
            assert_eq!(r.dual_launcher.unwrap().rise, 1., "tick {tick}");
            assert!(r.upright > 0.98);
        }
        assert_eq!(r.ammo, 9);
    }
    assert!(spinning);
}
