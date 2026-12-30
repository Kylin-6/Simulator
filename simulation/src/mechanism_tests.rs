use super::*;

#[test]
fn player_mechanisms_are_optional_but_field_contacts_and_mass_are_not() {
    for enabled in [false, true] {
        let mut e = Engine::new_with_terrain(42, 30., "rmuc2027", None, None, true)
            .unwrap().with_player_mechanisms(enabled);
        e.advance(&json!({"player_drive":true,"player_field":true,"red":{},"blue":{}}));
        let i = e.robots.iter().position(|r| r.id=="red-4").unwrap();
        let r = &e.robots[i];
        assert_eq!(r.mechanical_joints > 0, enabled);
        assert_eq!(r.self_contacts, 0);
        let w = e.physics.as_ref().unwrap();
        assert_eq!(w.rigs[i].telemetry().is_some(), enabled);
        assert_eq!((r.chassis_mass_kg,r.gimbal_mass_kg), mechanisms::mass(r,&w.designs[i]));
        assert!(w.colliders[w.hulls[i]].is_enabled());
        assert!(w.rigs[i].wheels.iter().flatten().any(|h| {
            let c = &w.colliders[*h];
            c.is_enabled() && !c.is_sensor() && c.parent()==Some(w.handles[i])
        }));
    }
}

#[cfg(all(not(target_arch = "wasm32"), not(feature = "serial-mechanisms")))]
#[test]
fn parallel_mechanisms_match_serial_drive() {
    // The outer rollout pool selects the serial inner loop. Run past the
    // first chassis contacts and compare both the field and local joint state.
    let serial = rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap();
    let start = || Engine::new_with_terrain(42, 30., "rmuc2027", None, None, true).unwrap();
    let (mut a, mut b) = (start(), start());
    let setup = json!({"player_drive":true,"player_field":true,"player_pickup_lift":true,
        "step_base_armor":true,"player_armor":"red","red":{},"blue":{}});
    let mut drive = json!({"red":{},"blue":{}});
    for r in &a.robots {
        if r.role == "aerial" { continue; }
        let yaw = if r.team == "red" { 0. } else { std::f64::consts::PI };
        drive[&r.team][r.slot.to_string()] =
            json!({"move":[yaw.cos(),0],"aim":yaw,"heading":yaw,"fire":true});
    }
    for tick in 0..=100 {
        let action = if tick == 0 { &setup } else { &drive };
        a.advance(action);
        let reference = serial.install(|| {
            b.advance(action);
            b.dynamic_snapshot()
        });
        assert!(a.dynamic_snapshot() == reference, "field diverged at {tick}");
        for team in ["red", "blue"] {
            assert!(a.mechanism_observation(team, None) == b.mechanism_observation(team, None),
                "{team} joints diverged at {tick}");
        }
    }
}

#[test]
fn ground_assemblies() {
    for model in [
        305, 2735, 2711, 2712, 2733, 2734, 2736, 2737, 2738, 2771, 2773, 2774, 2775, 2776,
    ] {
        for alt in 0..=usize::from(matches!(model, 305 | 2736 | 2771)) {
            let slot = match model {
                2711 | 2712 => 1,
                2771..=2776 => 7,
                _ => 4,
            };
            let teams = ["red", "blue"]
                .map(|team| (team.to_string(), vec![Deployment { slot, model }]))
                .into();
            let mut m =
                Engine::new_with_terrain(42, 30., "rmuc2027", Some(teams), None, true).unwrap();
            m.court.floor_slope_deg = 0.;
            m.court.obstacles.clear();
            m.court.terrain.clear();
            let r = &mut m.robots[0];
            if matches!(model, 305 | 2771) {
                r.friction_wheels = Some(2 + alt as u64);
            }
            if model == 2736 && alt == 1 {
                r.model_asset="/assets/rm27/Taurus3National.glb".into();
            }
            if slot == 1 {
                r.launcher = "installed".into();
            }
            (r.x, r.y, r.z, r.heading, r.aim) = (3., 4., 0., 0., 0.);
            r.quaternion = [0., 0., 0., 1.];
            let mut w = PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs);
            w.enable_player_drive(&mut m.robots);
            let count = w.rigs[0].count();
            assert!(count >= 5);
            let mut peak = 0f64;
            let mut closure = 0f64;
            let mut contacts = 0;
            let mut flex = 0f64;
            let mut amps = 0_f64;
            let mut both = 0;
            let mut speed = 0_f64;
            let mut loaded = [false; 4];
            for tick in 0..300 {
                let drive = (60..240).contains(&tick);
                let a = Action {
                    mv: if drive { [1., 0.] } else { [0.; 2] },
                    aim: Some(0.4),
                    pitch: 0.1,
                    yaw_rate: Some(if (120..240).contains(&tick) { 3. } else { 0. }),
                    ..Action::default()
                };
                w.step(
                    &m.court,
                    &mut m.robots,
                    &[a, Action::default()],
                    &[ArmGoal::default(), ArmGoal::default()],
                    tick as f64 * PHYSICS_DT,
                    &m.sim,
                );
                peak = peak.max(w.rigs[0].verify().1);
                let observation=w.rigs[0].telemetry().unwrap();
                closure=closure.max(observation["carrier"]["closure_error_m"].as_f64().unwrap());
                contacts = contacts.max(m.robots[0].self_contacts);
                flex = flex.max(m.robots[0].peak_flex_m);
                let r = &m.robots[0];
                assert!(
                    r.z.is_finite() && r.upright.is_finite() && !r.tipped,
                    "{model} tick={tick}"
                );
                for k in 0..4 {
                    loaded[k] |= r.wheel_loads_n[k] > 0.;
                    assert!(r.wheel_angular_velocity[k].is_finite());
                    amps = amps.max(r.wheel_current_a[k].abs());
                }
                speed = speed.max(r.vx.hypot(r.vy));
                let [l, h, _, _] = r.wheel_angular_velocity;
                if drive
                    && r.angular_velocity[2].abs() > 0.5
                    && r.vx.hypot(r.vy) > 0.1
                    && (l + h).abs() > 0.1
                    && (l - h).abs() > 0.1
                {
                    both += 1;
                }
            }
            let r = &m.robots[0];
            let (mass, _) = w.rigs[0].verify();
            for kg in [r.chassis_mass_kg,r.gimbal_mass_kg,r.mass_kg] {
                assert_eq!(kg,vehicle_kg(kg),"{model}: {kg}");
            }
            assert!(
                (mass - r.chassis_mass_kg - r.gimbal_mass_kg).abs() < 1e-6,
                "{model} {mass} {:?}",
                (r.chassis_mass_kg, r.gimbal_mass_kg)
            );
            assert!(r.mechanical_joints >= 10 && flex > 0. && peak > 0.);
            println!("CLOSURE {model} {alt} {closure:.8}");
            assert!(closure<0.0005,"{model}: closure {closure} m");
            assert_eq!(contacts, 0, "{model} should have no self-contact impulses");
            println!(
                "JOINT {model} {alt} {} {:.2} {:.2} {peak:.3} {contacts} {flex:.7}",
                r.mechanical_joints, r.chassis_mass_kg, r.gimbal_mass_kg
            );
            let hot = r.winding_c.into_iter().fold(25., f64::max);
            println!("MECH {model} {alt} {count} {speed:.3} {amps:.3} {hot:.5} {both}");
            assert!(speed > 0.1 && amps > 0. && amps <= 20.00001 && hot > 25.,
                "{model} speed={speed} z={} loads={:?} stroke={:?}",r.z,r.wheel_loads_n,r.suspension);
            let two = matches!(model, 305 | 2735);
            assert!(loaded[..if two { 2 } else { 4 }].iter().all(|&v| v));
            if two {
                assert!(both > 0);
                assert!(r.leg_current_a.iter().any(|a| a.abs() > 0.));
                assert!(r.leg_current_a.iter().all(|a| a.abs() <= 40.));
            }
            // Block the outside edge of a rotated head with a real fixed
            // obstacle. Probe the physics geometry, independent of the renderer.
            let id = w.rigs[0].moving[1].unwrap();
            let head = &w.colliders[id];
            assert!(head.is_enabled() && !head.is_sensor());
            let root = *w.bodies[w.handles[0]].position();
            let before = *head.position_wrt_parent().unwrap();
            let mut rotated = r.clone();
            rotated.aim += 1.;
            if slot != 1 {
                let target = w.rigs[0].head_pose(&rotated);
                let point = head
                    .shape()
                    .as_compound()
                    .unwrap()
                    .shapes()
                    .iter()
                    .map(|(local, _)| target * Point::from(local.translation.vector))
                    .find(|p| head.shape().distance_to_point(&before, p, true) > 0.012)
                    .unwrap();
                let stop = w.colliders.insert(
                    ColliderBuilder::ball(0.004)
                        .translation((root * point).coords)
                        .build(),
                );
                w.queries.update(&w.colliders);
                assert!(
                    !w.rigs[0].clear(&w, 0, &rotated, rotated.transform_progress),
                    "{model}"
                );
                w.colliders[stop].set_enabled(false);
                assert!(w.rigs[0].clear(&w, 0, &rotated, rotated.transform_progress));
            }
            for h in w.rigs[0].wheels.iter().flatten() {
                let c = &w.colliders[*h];
                assert!(c.is_enabled() && !c.is_sensor() && c.parent() == Some(w.handles[0]));
                let found = w.queries.intersection_with_shape(
                    &w.bodies,
                    &w.colliders,
                    c.position(),
                    &Ball::new(0.002),
                    QueryFilter::default().predicate(&|id, _| id == *h),
                );
                assert_eq!(found, Some(*h));
            }
        }
    }
}
