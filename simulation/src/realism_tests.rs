use super::*;

fn stopping_rig_2027(model: u32, level: bool) -> Engine {
    let line = vec![Deployment { slot: 3, model }];
    let lineups = Some([("red".into(), line.clone()), ("blue".into(), line)].into());
    let mut m = Engine::new_with_lineups(42, 30.0, "rmuc2027", lineups).unwrap();
    if level {
        m.court.floor_slope_deg = 0.0;
        // The test vehicle sits on the blue trapezoid. Its surveyed plane
        // includes the floor pitch independently of floor_slope_deg.
        let platform = m.court.terrain.iter_mut().find(|t| t.id == "blue_trapezoid").unwrap();
        platform.plane_m = Some([0., 0., platform.elevation]);
    }
    m.apply_training_scenario(&json!({"robots":{"red-3":{"x":22.0,"y":11.5,"heading":0.0}}}))
        .unwrap();
    assert_eq!(m.robots[0].id, "red-3");
    m
}

#[test]
fn chassis_brake_preserves_momentum_then_stops_without_driving_in_reverse() {
    // Drive along the contour of the blue half. A short tap catches leftover
    // throttle. A full run catches brake force lingering past zero speed.
    for model in [2733, 305, 2735, 2771] {
        for (stick, ticks, explicit) in [(1.0_f64, 20, false), (-1.0, 3, true), (0.03, 20, false)] {
            let mut m = stopping_rig_2027(model, false);
            let launch = json!({"red":{"3":{"move":[stick,0.0],"heading":0.0}}});
            for _ in 0..ticks {
                m.advance(&launch);
            }
            let mut stop = json!({"red":{"3":{"move":[0.0,0.0],"heading":0.0}}});
            if explicit {
                stop["red"]["3"]["brake"] = json!(true);
            }
            let mut previous = m.robots[0].vx * stick.signum();
            assert!(previous > 0.0, "{model} failed to launch");
            for tick in 0..40 {
                m.advance(&stop);
                let r = &m.robots[0];
                let speed = r.vx * stick.signum();
                assert!(!r.tipped);
                if tick == 0 && stick.abs() == 1.0 {
                    assert!(speed > 0.0, "{model} lost all momentum in a tick");
                }
                assert!(
                    speed >= -1e-4 && speed <= previous + 1e-4,
                    "{model} stick {stick}, brake tick {tick}: {previous} -> {speed} m/s"
                );
                previous = speed;
            }
            assert!(previous.abs() < 1e-4, "{model} still moving at {previous} m/s");
        }
    }
}

#[test]
fn chassis_power_cut_slides_farther_than_active_braking_but_less_than_freewheeling() {
    let launch = json!({"red":{"3":{"move":[0.3,0.0],"heading":0.0}}});
    for model in [2733, 2734, 2738, 2712] {
        let travel = |power_cut: bool, brake: bool| {
            let mut m = stopping_rig_2027(model, false);
            for _ in 0..20 {
                m.advance(&launch);
            }
            let x = m.robots[0].x;
            if power_cut {
                m.robots[0].power_cutoff_until = 20.0;
            }
            let stop = json!({"red":{"3":{"brake":brake,"heading":0.0}}});
            for _ in 0..10 {
                m.advance(&stop);
                assert_eq!(m.robots[0].powered, !power_cut);
                assert!(m.robots[0].vx >= -1e-4, "{model} rolled backwards");
            }
            m.robots[0].x - x
        };
        let active = travel(false, true);
        let unpowered = travel(true, true);
        let coast = travel(false, false);
        assert!(
            0.0 < active && active < unpowered && unpowered < coast,
            "{model} brake {active}, power cut {unpowered}, coast {coast} m"
        );
    }
}

#[test]
fn chassis_rolling_resistance_stops_a_slow_freewheel_on_level_ground() {
    let coast = json!({"red":{"3":{"brake":false,"heading":0.0}}});
    for model in [2733, 2738] {
        let mut m = stopping_rig_2027(model, true);
        for _ in 0..20 {
            m.advance(&coast);
        }
        // Moving the fixture resets the rigid body to this prescribed initial velocity.
        m.robots[0].x += 0.01;
        m.robots[0].vx = 0.009;
        for _ in 0..4 {
            m.advance(&coast);
            assert!(m.robots[0].vx >= -1e-5);
        }
        assert!(
            m.robots[0].vx.abs() < 1e-5,
            "{model} creeping at {} m/s",
            m.robots[0].vx
        );
    }
}

#[test]
fn chassis_assembly_clearance_gives_the_destroyed_heavy_only_temporary_drive_and_aim() {
    let action = json!({"red":{"3":{"move":[1.0,0.0],"heading":0.0,"aim":1.0,"pitch":0.5}}});
    let mut m = stopping_rig_2027(2712, true);
    let r = &mut m.robots[0];
    r.alive = false;
    r.hp = 0.0;
    r.respawn_required = 1e9;
    // The first substep of the second game tick is exactly the cutoff.
    r.assembly_clear_until = Some(DT + physics::PHYSICS_DT);
    m.advance(&action);
    let r = &m.robots[0];
    assert!(r.powered && r.vx > 0.0 && r.aim > 0.0 && r.pitch > 0.0 && !r.alive);
    let (yaw, pitch) = (r.aim - r.heading, r.pitch);
    m.advance(&action);
    let r = &m.robots[0];
    assert!(!r.powered);
    assert!((r.aim - r.heading - yaw).abs() < 1e-9 && r.pitch == pitch);

    // The deadline never overrides a card, a power cut or a depleted battery.
    for (card, cut, flat) in [(true, false, false), (false, true, false), (false, false, true)] {
        let r = &mut m.robots[0];
        r.assembly_clear_until = Some(15.0);
        r.red_card = card;
        r.power_cutoff_until = if cut { 15.0 } else { 0.0 };
        if flat {
            r.battery_remaining_wh = 0.0;
        }
        m.advance(&action);
        let r = &m.robots[0];
        assert!(!r.powered);
        assert!((r.aim - r.heading - yaw).abs() < 1e-9 && r.pitch == pitch);
    }
}
