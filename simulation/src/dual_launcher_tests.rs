use super::*;

fn rig(model: u32) -> (Engine, usize) {
    let list = vec![Deployment { slot: 1, model }];
    let mut m = Engine::new_with_lineups(
        42,
        420.,
        "rmuc2027",
        Some([("red".into(), list.clone()), ("blue".into(), list)].into()),
    )
    .unwrap();
    let i = m.robots.iter().position(|r| r.id == "red-1").unwrap();
    m.teams.get_mut("red").unwrap().completed_difficulties = vec![1, 2, 3];
    m.robots[i].launcher = "installed".into();
    m.apply_performance_2027(i, true);
    m.robots[i].ammo = 4;
    (m, i)
}

#[test]
fn heavy_detector_follows_the_actual_muzzle() {
    for slot in [2711, 2712] {
        let (mut m, i) = rig(slot);
        let r = &mut m.robots[i];
        r.aim = r.heading + 0.63;
        r.pitch = 0.32;
        if let Some(gun) = &mut r.dual_launcher {
            gun.rise = 1.;
            gun.pitch = -0.12;
            gun.yaw = 0.07;
        }
        let (eye, rotation) = physics::assist_lens(r).unwrap();
        let (exit, axis) = physics::muzzle(r);
        let local = rotation.inverse() * (rapier3d::na::Vector3::from(exit) - eye);
        assert!((local - rapier3d::na::Vector3::new(0.022, 0., 0.055)).norm() < 1e-9);
        assert!((rotation * rapier3d::na::Vector3::x() - rapier3d::na::Vector3::from(axis)).norm() < 1e-9);
        r.launcher = "installing".into();
        assert!(physics::assist_lens(r).is_none());
    }
}

fn step(m: &mut Engine, fire: bool, aim: f64, pitch: f64) -> bool {
    m.step(&json!({"red":{"1":{"fire":fire,"aim":aim,"pitch":pitch,"brake":true}}}));
    m.events
        .iter()
        .any(|e| e["type"] == "shot" && e["robot"] == "red-1")
}

#[test]
fn free_look_and_short_release_stay_safe() {
    let (mut m, i) = rig(2712);
    let last = m.robots[i].last_shot_time;
    let yaw = m.robots[i].heading + 1.;
    for tick in 0..80 {
        let held = (20..36).contains(&tick);
        assert!(!step(&mut m, held, yaw, 0.15));
        let r = &m.robots[i];
        let gun = r.dual_launcher.unwrap();
        assert_eq!(gun.trigger, held);
        assert_eq!(
            (r.ammo, r.heat, r.cooldown, r.last_shot_time),
            (4, 0., 0., last)
        );
        assert_eq!((gun.yaw, gun.pitch, gun.ready), (0., 0., false));
        if tick == 19 || tick == 79 {
            assert_eq!(gun.rise, 0.);
            let sight = physics::sight_direction(r);
            let (_, axis) = physics::muzzle(r);
            assert!(axis[2] < -0.15 && sight[2] < 0.4);
        }
        if tick == 35 {
            assert!(gun.rise > 0.5 && gun.rise < 1.);
        }
    }
    assert!(m.projectiles.is_empty());
}

#[test]
fn folded_head_points_down_and_raised_launcher_can_fire_at_minus_25_degrees() {
    let (mut m, i) = rig(2712);
    let aim = m.robots[i].heading;
    let pitch = -25_f64.to_radians();
    let (exit, axis) = physics::muzzle(&m.robots[i]);
    assert!((axis[2] + 10_f64.to_radians().sin()).abs() < 1e-6);
    assert!(exit[2] - m.robots[i].z < 0.55);
    for _ in 0..45 {
        m.step(&json!({"red":{"1":{"track_launcher":true,"aim":aim,"pitch":pitch,"brake":true}}}));
    }
    let gun = m.robots[i].dual_launcher.unwrap();
    assert!(gun.ready && (physics::muzzle(&m.robots[i]).1[2] - pitch.sin()).abs() < 0.002);
    assert_eq!(m.robots[i].ammo, 4);
    m.step(&json!({"red":{"1":{"track_launcher":true,"fire":true,"aim":aim,"pitch":pitch,"brake":true}}}));
    assert_eq!(m.robots[i].ammo, 3);
    assert!((physics::muzzle(&m.robots[i]).1[2] - pitch.sin()).abs() < 0.002);
}

#[test]
fn stand_toggle_prepares_without_firing_and_holds_between_shots() {
    let (mut m, i) = rig(2712);
    let aim = m.robots[i].heading;
    let last = m.robots[i].last_shot_time;
    let command = |fire: bool| json!({"red":{"1":{
        "track_launcher":true,"fire":fire,"aim":aim,"pitch":0.1,"brake":true
    }}});
    for _ in 0..40 {
        m.step(&command(false));
        let r = &m.robots[i];
        assert_eq!((r.ammo, r.last_shot_time, r.launcher.as_str()), (4, last, "installed"));
    }
    assert!(m.robots[i].dual_launcher.unwrap().ready);
    m.step(&command(true));
    assert_eq!(m.robots[i].ammo, 3);
    for _ in 0..40 {
        m.step(&command(false));
        let r = &m.robots[i];
        assert_eq!((r.dual_launcher.unwrap().rise, r.ammo), (1., 3));
    }
    m.robots[i].ammo = 0;
    let last = m.robots[i].last_shot_time;
    for tick in 0..40 {
        m.step(&command(tick < 20));
        let r = &m.robots[i];
        assert_eq!((r.dual_launcher.unwrap().rise, r.ammo, r.last_shot_time), (1., 0, last));
    }
    for _ in 0..40 {
        assert!(!step(&mut m, false, aim, 0.1));
    }
    assert_eq!(m.robots[i].dual_launcher.unwrap().rise, 0.);
}

#[test]
fn held_fire_waits_for_pose_and_releases_without_tracking() {
    let (mut m, i) = rig(2712);
    let yaw = m.robots[i].heading - 1.35;
    let mut fired = false;
    for tick in 1..=42 {
        let shot = step(&mut m, true, yaw, 0.22);
        let r = &m.robots[i];
        let gun = r.dual_launcher.unwrap();
        if tick < 26 {
            assert_eq!(gun.yaw, 0.);
        }
        if !shot {
            assert!(!gun.ready);
            assert_eq!(r.ammo, 4);
            continue;
        }
        // The chassis now turns during deployment. Only pitch and fine yaw
        // remain after the rise, not the old full 1.35 rad waist rotation.
        let rate = m.robot_models["2712"]["turret_pitch_rate_rad_s"].as_f64().unwrap();
        let earliest = dual_launcher::DEPLOY_SECONDS + gun.pitch.abs() / rate - physics::PHYSICS_DT;
        assert!(tick as f64 * DT + 1e-9 >= earliest && gun.ready && gun.trigger);
        assert!((r.heading - yaw).abs() <= dual_launcher::YAW_TRIM);
        assert_eq!(
            (gun.rise, r.ammo, r.launcher.as_str()),
            (1., 3, "installed")
        );
        let e = m.events.iter().find(|e| e["type"] == "shot").unwrap();
        let (exit, axis) = physics::muzzle(r);
        for (k, d) in ["x", "y", "z"].iter().zip(exit) {
            assert!((e[*k].as_f64().unwrap() - d).abs() < 1e-8);
        }
        assert!((axis[2] - 0.22_f64.sin()).abs() < 0.002);
        assert!((axis[0] - yaw.cos() * 0.22_f64.cos()).abs() < 0.002);
        assert!((axis[1] - yaw.sin() * 0.22_f64.cos()).abs() < 0.002);
        fired = true;
        break;
    }
    assert!(fired);
    let mut previous = m.robots[i].dual_launcher.unwrap();
    for _ in 0..48 {
        assert!(!step(&mut m, false, yaw + 2., -0.1));
        let gun = m.robots[i].dual_launcher.unwrap();
        assert!(!gun.ready && !gun.trigger);
        assert!(gun.yaw.abs() <= previous.yaw.abs() && gun.pitch.abs() <= previous.pitch.abs());
        if gun.rise < 1. {
            assert_eq!((gun.yaw, gun.pitch), (0., 0.));
        }
        previous = gun;
    }
    assert_eq!(previous.rise, 0.);
    assert_eq!(m.robots[i].ammo, 3);
}

#[test]
fn heat_guard_and_target_switch_keep_the_launcher_up_but_never_queue_a_shot() {
    let (mut m, i) = rig(2712);
    m.robots[i].ammo = 12;
    let initial = m.robots[i].heading;
    let interval = m.robot_models["2712"]["trigger_interval_s"].as_f64().unwrap();
    let mut shots = Vec::new();
    let mut cooling = 0;
    let mut turning = 0;
    for _ in 0..400 {
        let r = &m.robots[i];
        let first = shots.len() < 6;
        let aim = initial + if first { -1. } else { 1. };
        let fire = r.heat + m.specs["heavy"].heat_per_shot <= r.max_heat;
        // A chassis route is asking to face forward. The tracking command
        // must win while the driver keeps the trigger down.
        m.advance(&json!({"red":{"1":{"aim":aim,"heading":initial,"pitch":0.1,
            "fire":fire,"track_launcher":true,"brake":true}}}));
        let r = &m.robots[i];
        let gun = r.dual_launcher.unwrap();
        let shot = m.events.iter().any(|e| e["type"]=="shot" && e["robot"]=="red-1");
        if !shots.is_empty() {
            assert!(gun.trigger);
            assert_eq!(gun.rise, 1.);
        }
        if !fire {
            cooling += 1;
            assert!(!shot);
        }
        if !first && (aim - r.heading).abs() > dual_launcher::YAW_TRIM {
            turning += 1;
            assert!(!gun.ready && !shot);
        }
        if shot {
            assert!(gun.ready && (aim - r.heading).abs() <= dual_launcher::YAW_TRIM);
            assert!((physics::muzzle(r).1[1] - aim.sin() * 0.1_f64.cos()).abs() < 0.002);
            shots.push(m.time());
            if shots.len() == 9 { break; }
        }
        assert!(!r.overheated);
    }
    assert_eq!(shots.len(), 9);
    assert!(cooling > 0 && turning > 0);
    assert!((shots[1] - shots[0] - interval).abs() < 1e-8);
    assert!(shots.windows(2).all(|w| w[1] - w[0] >= interval - 1e-8));
    for _ in 0..48 {
        assert!(!step(&mut m, false, initial, 0.));
    }
    assert_eq!(m.robots[i].dual_launcher.unwrap().rise, 0.);
    assert_eq!(m.robots[i].ammo, 3);
}

#[test]
fn busy_unpowered_unreachable_or_empty_never_spend() {
    let (mut m, i) = rig(2712);
    let mut cmd = vec![Action::default(); m.robots.len()];
    cmd[i].fire = true;
    cmd[i].aim = Some(0.);
    for reason in 0..5 {
        let r = &mut m.robots[i];
        r.powered = reason != 0;
        r.arm2_mode = if reason == 1 { "pick" } else { "stow" }.into();
        r.ammo = if reason == 2 { 0 } else { 4 };
        r.dual_cargo.as_mut().unwrap().extension = if reason == 3 { 0.5 } else { 0. };
        cmd[i].pitch = if reason == 4 { 1.3 } else { 0. };
        for _ in 0..300 {
            m.fire_2027(&cmd);
        }
        let gun = m.robots[i].dual_launcher.unwrap();
        assert_eq!(gun.rise, if reason == 4 { 1. } else { 0. });
        assert!(!gun.ready);
        assert!(m.projectiles.is_empty());
    }
}

#[test]
fn single_arm_keeps_its_original_first_shot() {
    let (mut m, i) = rig(2711);
    assert!(m.robots[i].dual_launcher.is_none());
    assert!(step(&mut m, true, 0., 0.1));
}
