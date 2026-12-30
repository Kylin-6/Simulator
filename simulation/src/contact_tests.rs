use super::*;

// Sample a single 120 Hz step with a known initial velocity, independent of
// the pilot, referee and the other five steps in a command tick.
fn flat(model: u32, z: f64, vz: f64) -> Engine {
    let team = vec![Deployment { slot: 4, model }];
    let teams = [("red".into(), team.clone()), ("blue".into(), team)].into();
    let mut m = Engine::new_with_terrain(42, 30., "rmuc2027", Some(teams), None, true).unwrap();
    m.court.floor_slope_deg = 0.;
    m.court.obstacles.clear();
    m.court.terrain.clear();
    let r = &mut m.robots[0];
    (r.x, r.y, r.z, r.heading, r.aim) = (3., 4., z, 0., 0.);
    r.quaternion = [0., 0., 0., 1.];
    let mut w = PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs);
    w.enable_player_drive(&mut m.robots);
    w.bodies[w.handles[0]].set_linvel(vector![0., 0., vz], true);
    m.physics = Some(w);
    m
}

fn sample(m: &mut Engine, action: Action) -> &Robot {
    m.physics.as_mut().unwrap().step(
        &m.court,
        &mut m.robots,
        &[action, Action::default()],
        &[ArmGoal::default(), ArmGoal::default()],
        PHYSICS_DT,
        &m.sim,
    );
    &m.robots[0]
}

#[test]
fn omni_fold_indexes_at_full_height_and_holds_through_unfolding() {
    let mut m = flat(2733, 0., 0.);
    let wheel = -34.70903170169262_f64.to_radians();
    let error = |r: &Robot| {
        let d = r.aim - r.heading - wheel;
        d.sin().atan2(d.cos()).abs()
    };
    let command = |down| Action {
        transform: Some(down), aim: Some(2.), pitch: -0.25,
        yaw_rate: Some(3.), ..Action::default()
    };
    m.robots[0].pitch = 0.6;
    for _ in 0..20 {
        let r = sample(&mut m, command(true));
        assert_eq!(r.transform_progress, 0.);
    }
    assert!(error(&m.robots[0]) < 1e-8 && m.robots[0].pitch > 0.);
    for _ in 0..120 {
        let r = sample(&mut m, command(true));
        if r.transform_progress > 0. {
            assert!(error(r) < 1e-8);
            let stop = -3_f64.to_radians() * r.transform_progress;
            assert!((r.pitch - stop.min(0.)).abs() < 1e-8);
        }
    }
    let r = &m.robots[0];
    assert!(r.crouched && r.heading.abs() > 0.1);
    assert!((r.muzzle_height_m + 0.219326*r.pitch.sin() - 0.17953769613541667).abs() < 1e-8);
    for _ in 0..100 {
        let r = sample(&mut m, command(false));
        if r.transform_progress == 0. { break; }
        assert!(error(r) < 1e-8);
    }
    assert_eq!(m.robots[0].transform_progress, 0.);
    for _ in 0..10 { sample(&mut m, command(false)); }
    assert!(error(&m.robots[0]) > 0.01 && m.robots[0].pitch < -0.01);
}

#[test]
fn airborne_chassis_cannot_steer_against_empty_space() {
    for model in [2733, 305, 2735] {
        let mut m = flat(model, 0.10, 0.);
        let r = sample(
            &mut m,
            Action {
                heading: Some(1.),
                yaw_rate: Some(12.),
                mv: [1., 0.],
                ..Action::default()
            },
        );
        println!(
            "{model} airborne grounded={} load={:?} yaw={:.6}",
            r.grounded, r.wheel_loads_n, r.angular_velocity[2]
        );
        assert!(!r.grounded && r.wheel_loads_n == [0.; 4]);
        assert!(r.vx.hypot(r.vy) < 1e-9 && r.angular_velocity[2].abs() < 1e-9);
        assert!((r.vz + 9.81 * PHYSICS_DT).abs() < 1e-9);
    }
}

#[test]
fn unloaded_suspension_does_not_damp_a_fall_before_touchdown() {
    for (model, height) in [(2733, 0.05), (305, 0.08), (2735, 0.10)] {
        let mut m = flat(model, height, -2.);
        let r = sample(&mut m, Action::default());
        println!("{model} fall load={:?} vz={:.6}", r.wheel_loads_n, r.vz);
        assert!(!r.grounded && r.wheel_loads_n == [0.; 4], "{model}");
        assert!((r.vz + 2. + 9.81 * PHYSICS_DT).abs() < 1e-9, "{model}");
    }
}

#[test]
fn lightly_loaded_wheels_cannot_apply_full_spin_torque() {
    let mut m = flat(2733, 0.016, 0.);
    let d = m.physics.as_ref().unwrap().design(0).clone();
    let r = sample(
        &mut m,
        Action {
            yaw_rate: Some(12.),
            yaw_boost: 1.,
            ..Action::default()
        },
    );
    let load: f64 = r.wheel_loads_n.iter().sum();
    let reach = n(&d, "track_m").hypot(n(&d, "wheelbase_m")) * 0.5;
    let max = reach * n(&d, "tire_friction") * load;
    let torque = r.angular_velocity[2] * p3(&d["inertia_kgm2"]).z / PHYSICS_DT;
    println!(
        "light load={load:.3} N, angular impulse/dt={torque:.4} Nm, friction limit={max:.4} Nm"
    );
    assert!(r.grounded && load > 0. && load < r.mass_kg * 9.81);
    assert!(torque > 0. && torque <= max + 1e-8);
}

#[test]
fn shaft_channels_keep_physical_indices_and_exclude_passive_drag() {
    let patches=[(point![0.,0.2,0.],Vector::z(),100.)];
    let d=json!({"chassis_type":"wheel_legged"});
    let sample = |speed:f64,force:f64| {
        let drag=Vector::x()*-2.;
        let w=wheel_forces::resolve(&patches,Vector::x()*force+drag,0.,1.,None);
        wheel_forces::shaft_work(&patches,[1,0,0,0],&w,drag,Vector::x()*speed,
            0.,&Point::origin(),Vector::x(),false,true,&d,[0.;4],0.053)
    };
    let s=sample(2.,10.);
    assert_eq!(s.watts,[0.,20.,0.,0.]);
    assert_eq!(sample(2.,0.).amps,[0.;4]);
    assert_eq!(sample(3.4,10.).scale,0.);
    assert_eq!(sample(3.4,-10.).scale,1.);
    let stalled=sample(0.,100.);
    assert!((stalled.amps[1]*stalled.scale-20.).abs()<1e-9);
}

#[test]
fn shaft_balance_uses_two_motors_only() {
    for model in [305,2735] {
        let mut m=flat(model,0.,0.);
        for _ in 0..120 {sample(&mut m,Action::default());}
        for _ in 0..180 {
            let r=sample(&mut m,Action{mv:[1.,0.],..Default::default()});
            assert_eq!(r.wheel_angular_velocity[2..],[0.;2]);
            assert_eq!(r.wheel_current_a[2..],[0.;2]);
            assert!(r.wheel_current_a.iter().all(|a|a.abs()<=20.000001));
        }
        assert!(m.robots[0].wheel_work_w[..2].iter().all(|p|*p>0.));
    }
}

#[test]
fn pure_spin_preserves_linear_momentum_and_needs_two_supports() {
    let mut patches = [
        (point![0., -0.2, 0.], Vector::z(), 50.),
        (point![0., 0.2, 0.], Vector::z(), 100.),
    ];
    for axis in [None, Some(Vector::x())] {
        let result = wheel_forces::resolve(&patches, Vector::zeros(), 8., 1., axis);
        assert!((result.forces[0] + result.forces[1]).norm() < 1e-10);
        let moment: f64 = patches
            .iter()
            .zip(result.forces)
            .map(|((p, _, _), force)| p.coords.cross(&force).z)
            .sum();
        assert!((moment - 8.).abs() < 1e-10);
    }
    patches[0].2 = 0.;
    let single = wheel_forces::resolve(&patches, Vector::zeros(), 8., 1., None);
    assert_eq!(single.forces, [Vector::zeros(); 4]);
    assert_eq!(single.yaw, 0.);
}

#[test]
fn combined_translation_and_yaw_share_grip_on_each_tyre() {
    let normal = vector![0., 0.2, 1.].normalize();
    let patches = [
        (point![0., -0.2, 0.04], normal, 20.),
        (point![0., 0.2, -0.04], normal, 100.),
        (point![0.3, -0.2, 0.04], normal, 0.),
        (point![0.3, 0.2, -0.04], normal, 70.),
    ];
    for (count, axis) in [(4, None), (2, Some(Vector::x()))] {
        let contacts = &patches[..count];
        for yaw in [-30., 0., 30.] {
            let r = wheel_forces::resolve(contacts, vector![170., -80., 0.], yaw, 0.9, axis);
            for ((_, normal, load), force) in contacts.iter().zip(r.forces) {
                assert!(force.dot(normal).abs() < 1e-9);
                assert!(force.norm() <= load * 0.9 + 1e-9);
            }
            assert!((0.0..1.0).contains(&r.drive_scale));
        }
    }
}

#[test]
fn unboosted_spin_cannot_exceed_the_rated_motor_torque() {
    for model in [305, 2735, 2733] {
        let mut m = flat(model, 0., 0.);
        for _ in 0..120 {
            sample(&mut m, Action::default());
        }
        let d = m.physics.as_ref().unwrap().design(0).clone();
        let before = m.robots[0].angular_velocity[2];
        let r = sample(
            &mut m,
            Action {
                yaw_rate: Some(12.),
                ..Action::default()
            },
        );
        let applied = (r.angular_velocity[2] - before) * p3(&d["inertia_kgm2"]).z / PHYSICS_DT;
        let rating = n(&d, "yaw_torque_max_nm");
        assert!(
            applied > 0. && applied <= rating + 1e-6,
            "{model}: {applied} vs {rating}"
        );
    }
}

#[test]
fn ball_sweep_hits_a_thin_wall_and_floor_at_the_surface() {
    let mut m = flat(2733, 0., 0.);
    m.court.obstacles.push(Wall {
        x: 6.51,
        y: 5.5,
        w: 0.003,
        h: 1.,
        height: 0.4,
        bottom: 0.3,
        rotation: 0.,
        kind: String::new(),
        id: String::new(),
        source_page: 0,
    });
    let w = PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs);
    for radius in [0.0084, 0.02125] {
        let (t, n) = w
            .field_contact([6.4, 6., 0.5], [0.2, 0., 0.], radius, true)
            .unwrap();
        assert!((0.2 * t + radius - 0.11).abs() < 1e-5 && n[0] < -0.999);
        let (t, n) = w
            .field_contact([6., 6., 0.1], [0., 0., -0.2], radius, true)
            .unwrap();
        assert!((0.2 * t + radius - 0.1).abs() < 1e-5 && n[2] > 0.999);
        // Clear at the centre line, touching only with the ball's rim.
        let graze = |gap| w.field_contact([6.4, 5.5 - gap, 0.5], [0.2, 0., 0.], radius, true);
        assert!(graze(radius * 0.9).is_some());
        assert!(graze(radius * 1.1).is_none());
    }
}
