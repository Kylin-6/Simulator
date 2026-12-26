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
    m.robots[i].launcher = "fitted".into();
    m.robots[i].ammo = 4;
    (m, i)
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
            assert!(axis[2] > 0.95 && sight[2] < 0.4);
        }
        if tick == 35 {
            assert!(gun.rise > 0.5 && gun.rise < 1.);
        }
    }
    assert!(m.projectiles.is_empty());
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
        assert!(tick >= 31 && gun.ready && gun.trigger);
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
