use super::*;

fn game() -> Engine {
    Engine::new(42, 300., RMUL_MAP).unwrap()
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
fn installed_launcher_counts_the_confirmation_shot_and_can_be_removed() {
    let mut m = game();
    let i = robot(&m, "red", 1);
    assert!(m.robots[i].invulnerable);
    let mut actions = vec![Action::default(); m.robots.len()];
    actions[i].rpc = json!({"install_launcher":true});
    for t in 0..6 * SECOND {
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
