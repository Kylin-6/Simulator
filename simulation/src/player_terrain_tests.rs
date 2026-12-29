use super::*;

// Drive one robot on the production field, keeping the other starting pads
// clear. Inspect every 120 Hz pose, including the impact between snapshots.
fn approach_field(map: &str, model: u32, x: f64, y: f64, yaw: f64) -> Engine {
    let slot = if config().robot_designs[&model.to_string()]["role"] == "sentry" { 7 } else { 3 };
    let team = vec![Deployment { slot, model }, Deployment { slot: 1, model: 2711 }];
    let teams = [("red".into(), team.clone()), ("blue".into(), team)].into();
    let mut m = Engine::new_with_terrain(42, 30., map, Some(teams), None, true).unwrap();
    m.robots.retain(|r| r.team == "red" && r.model_slot == Some(model));
    assert_eq!(m.robots.len(), 1);
    let r = &mut m.robots[0];
    (r.x, r.y, r.z, r.heading, r.aim) = (x, y, height_at(&m.court, x, y), yaw, yaw);
    r.quaternion = [0., 0., (yaw / 2.).sin(), (yaw / 2.).cos()];
    let mut world = PhysicsWorld::new(&m.court, &m.robots, &config().robot_designs);
    world.enable_player_drive(&mut m.robots);
    m.physics = Some(world);
    m
}

fn drive(m: &mut Engine, tick: usize, mv: [f64; 2], yaw: f64, fold: bool) -> &Robot {
    let action = Action {
        mv, heading: Some(yaw), aim: Some(yaw), power: Some(120.),
        transform: Some(fold), ..Action::default()
    };
    m.physics.as_mut().unwrap().step(
        &m.court, &mut m.robots, &[action], &[ArmGoal::default()],
        (tick + 1) as f64 * PHYSICS_DT, &m.sim,
    );
    &m.robots[0]
}

#[test]
fn training_origin_starts_on_the_fortress_cross_slope() {
    for (x, y) in [(6.8, 8.5), (7.25, 7.3)] {
        for sign in [1., -1.] {
            let (x, y, yaw) = if sign > 0. { (x, y, 0.) }
                else { (28. - x, 15. - y, std::f64::consts::PI) };
            let mut m = approach_field("rmuc2027", 2735, x, y, yaw);
            m.apply_training_scenario(&json!({"robots":{"red-3":{"x":x,"y":y,"heading":yaw}}})).unwrap();
            let world = m.physics.as_mut().unwrap();
            world.enable_player_drive(&mut m.robots);
            let r = &m.robots[0];
            assert_eq!((r.x, r.y), (x, y));
            let d = &world.designs[0];
            let pose = world.bodies[world.handles[0]].position();
            for (k, side) in [-0.5, 0.5].into_iter().enumerate() {
                let hip = pose * point![balance_axle_x(d), side*n(d,"track_m"), n(d,"hip_height_m")];
                let contact = world.tread_contact(hip, pose.rotation, n(d,"wheel_radius_m"),
                    balance_tread_half_width(d), n(d,"leg_nominal_m"));
                if let Some((length, _, _)) = contact {
                    assert!((r.legs[k] - length).abs() < 0.001);
                }
            }
            for tick in 0..180 {
                let r = drive(&mut m, tick, [0.6 * sign, 0.], yaw, false);
                if tick == 0 {
                    assert!(r.wheel_loads_n.iter().all(|&load| load < r.mass_kg * 9.81));
                }
                assert!(r.upright > 0.9);
            }
            assert!((m.robots[0].x - x) * sign > 1.);
        }
    }
}

#[test]
fn field_vehicle_upright_cannot_thread_the_rmul_plate() {
    for model in [2733,2734,2735,2736,2737,2738,2773,2774,2775,2776,305,2771] {
        let mut m = approach_field(RMUL_MAP, model, 1.85, 0.54, 0.);
        let roof = m.court.obstacles.iter().find(|w| w.id == "red_tunnel_roof").unwrap().x;
        let mut limit = 0_f64;
        for tick in 0..300 {
            let r = drive(&mut m,tick,[1.,0.],0.,false);
            limit = limit.max(r.x);
        }
        assert!(limit > roof - 0.4 && limit < roof, "upright {model} centre x={limit}");
    }
}

#[test]
fn field_vehicle_folded_clearance_and_exit() {
    for model in [2733,2734,2735,2736,2737,2738,2773,2774,2775,2776] {
        let mut m = approach_field(RMUL_MAP, model, 1.85, 0.54, 0.);
        let mut released = false;
        let mut crossed = false;
        let mut release_ticks = 0;
        for tick in 0..900 {
            let x = m.robots[0].x;
            if x >= 3.46 && !released {
                released = true;
                release_ticks = 90;
            }
            if x >= 4.55 { crossed = true; }
            let hold = tick < 240 || release_ticks > 0 || crossed;
            let fold = !crossed && release_ticks == 0;
            let r = drive(&mut m,tick,if hold {[0.,0.]} else {[0.45,0.]},0.,fold);
            if release_ticks > 0 {
                release_ticks -= 1;
                if (3.325..3.675).contains(&r.x) {
                    assert!(r.transform_progress > 0., "upright under roof {model} x={}", r.x);
                }
            }
            if crossed && r.transform_progress == 0. { break; }
        }
        let r = &m.robots[0];
        assert!(crossed && released && r.transform_progress == 0. && !r.tipped, "{model} x={}",r.x);
    }
}

#[test]
fn field_vehicle_armor_stays_out_of_the_highland_and_road() {
    use std::f64::consts::FRAC_PI_2;
    for (map,x,y,axis,lip,yaw) in [
        (RMUL_MAP, 0.75, 3.7, 0, 2.5, 0.),
        ("rmuc2027", 8.316, 10.5, 1, 12.91, FRAC_PI_2),
    ] {
        for model in [2733,2734,2735,2736,2737,2738,2773,2774,2775,2776,2771] {
            for offset in [0.,0.52,FRAC_PI_2] {
                // A balancing infantry cannot strafe. Drive square to the edge.
                if model == 2735 && offset != 0. { continue; }
                let mut m = approach_field(map, model, x, y, yaw + offset);
                let top = height_at(&m.court, if axis==0 {lip+0.001} else {x}, if axis==1 {lip+0.001} else {y});
                let mut deepest = -1_f64;
                for tick in 0..250 {
                    let r = drive(&mut m,tick,[yaw.cos(),yaw.sin()],yaw+offset,false);
                    for face in 0..4 {
                        let (c,_,right,up) = armor_axes(r,face);
                        for sign in [-1.,1.] {
                            let tip = c + (right*sign*SMALL_ARMOR_MM[0]-up*SMALL_ARMOR_MM[1])/2000.;
                            let p = vector![r.x,r.y,r.z]+q(r)*tip;
                            if p.z <= top { deepest = deepest.max(p[axis]-lip); }
                        }
                    }
                }
                assert!(deepest > -0.1 && deepest <= 0.002,
                    "{map} {model} angle {offset:.2} deepest corner {:.2} mm",deepest*1000.);
                assert!(m.robots[0].upright > 0.9);
            }
        }
    }
}

#[test]
fn field_vehicle_turn_at_wall_and_back_out() {
    // Drive into the blue end board. Hold pressure while requesting a turn,
    // release the stick to let the corner swing out, then reverse.
    let mut m = approach_field(RMUL_MAP, 2774, 10., 4., 0.);
    let wall = m.court.width;
    let mut closest = 0_f64;
    for tick in 0..720 {
        let yaw = if tick < 180 {0.} else {std::f64::consts::FRAC_PI_2};
        let speed = if tick < 240 {1.} else if tick < 540 {0.} else {-1.};
        let r = drive(&mut m,tick,[speed,0.],yaw,false);
        closest = closest.max(r.x);
        for face in 0..4 {
            let (center,_,right,up) = armor_axes(r,face);
            for sign in [-1.,1.] {
                let tip = center + (right*sign*SMALL_ARMOR_MM[0]-up*SMALL_ARMOR_MM[1])/2000.;
                let x = r.x + (q(r)*tip).x;
                assert!(x <= wall+0.002, "tick {tick} face {face} x={x}");
            }
        }
        if tick == 539 {
            assert!(r.heading > 1.2, "stuck at heading {}", r.heading);
        }
    }
    assert!(closest > wall-0.35 && m.robots[0].x < wall-1.);
}

fn ray(world: &PhysicsWorld, at: Point<Real>, dir: Vector<Real>) -> f64 {
    world.queries.cast_ray(&world.bodies, &world.colliders, &Ray::new(at, dir), 4., true,
        QueryFilter::only_fixed()).expect("static surface").1
}

#[test]
fn origin_tread_meets_lip_and_side_before_hub() {
    let mut game = Engine::new_with_terrain(42, 5., "rmuc2027", None, None, true).unwrap();
    game.court.floor_slope_deg = 0.;
    game.court.terrain.clear();
    game.court.obstacles.clear();
    let mut world = PhysicsWorld::new(&game.court, &[], &config().robot_designs);
    world.colliders.insert(ColliderBuilder::cuboid(0.2,0.2,0.02)
        .translation(vector![3.2,4.2,0.02]).build());
    world.queries.update(&world.colliders);
    let radius = 0.053;
    let probe = |x,y| world.tread_contact(point![x,y,0.2],UnitQuaternion::identity(),
        radius,folding_infantry::ORIGIN_HALF_TREAD,0.2).unwrap();
    // The wheel axis is 30 mm behind the lip and still over the low floor.
    let (l, p, normal) = probe(2.97,4.1);
    let expected = 0.2 - 0.04 - (radius*radius-0.03_f64.powi(2)).sqrt();
    assert!((l-expected).abs()<0.0002 && (p.x-3.).abs()<0.0002 && normal.z>0.7, "{l} {p:?} {normal:?}");
    // Only the outer 3.65 mm of rubber are above the step.
    assert!((probe(3.1,3.99).0-0.107).abs()<0.0002);
    assert!((probe(3.1,3.98).0-0.147).abs()<0.0002);
}

#[test]
fn player_terrain_profiles_treads_and_platforms() {
    let game = Engine::new_with_terrain(42, 5., "rmuc2027", None, None, true).unwrap();
    let court = &game.court;
    let world = PhysicsWorld::new(court, &[], &config().robot_designs);
    assert_eq!(court.field_geometry["player_terrain"], true);
    assert!(world.deck_handles.is_empty());
    let probe = |x, y| {
        let z = height_at(court, x, y);
        let actual = z + 0.06 - ray(&world, point![x,y,z+0.06], vector![0.,0.,-1.]);
        assert!((z-actual).abs()<1e-6, "at {x},{y} query {z} vs collider {actual}");
        let (fraction, _) = world.field_contact(
            [x, y, z + 0.06], [0., 0., -0.12], 0., true
        ).expect("projectile over terrain");
        assert!((fraction-0.5).abs()<1e-5, "at {x},{y} impact {fraction}");
    };
    let bumps: Vec<_> = court.terrain.iter().filter(|t| !t.profile_m.is_empty()).collect();
    assert_eq!(bumps.len(), 2);
    for t in bumps {
        assert_eq!(t.profile_m.len(), 205);
        for sample in t.profile_m.windows(2) {
            for u in [0.0,0.5,1.0] {
                for v in [0.25,0.75] {
                    probe(sample[0][0]+u*(sample[1][0]-sample[0][0]),t.y+t.h*v);
                }
            }
        }
    }
    for (x,y) in [(1.4,4.1),(1.4,4.38),(1.4,4.7),(2.67,2.85),(2.945,2.85),
        (9.5,7.4),(10.05,7.4),(10.5,7.4),(6.571,7.5),(12.65,7.25),
        (14.,7.5),(9.32,12.74),(14.9,13.45),(13.98,14.4)] {
        probe(x,y);
        probe(28.-x,15.-y);
    }
    assert!((height_at(court,14.,7.5)-0.346394).abs()<1e-6);
    assert!((height_at(court,12.65,7.25)-0.596394).abs()<1e-6);
}

#[test]
fn player_terrain_tunnel_soffits_and_dart_openings() {
    let game = Engine::new_with_terrain(42, 5., "rmuc2027", None, None, true).unwrap();
    let court = &game.court;
    let world = PhysicsWorld::new(court, &[], &config().robot_designs);
    let slope = court.floor_slope_deg.to_radians().tan();
    for (x,y,rise) in [(9.32,12.74,0.46005),(14.9,13.45,0.25009),(13.98,14.4,0.45015)] {
        for (px,py) in [(x,y),(28.-x,15.-y)] {
            let z = height_at(court,px,py)+0.02;
            let bottom = z + ray(&world,point![px,py,z],vector![0.,0.,1.]);
            let expected = py.min(15.-py)*slope+rise;
            assert!((bottom-expected).abs()<0.0016, "at {px},{py} expected {expected} vs {bottom}");
        }
    }
    for (x,y,d) in [(2.2,0.8,-1.),(25.8,14.2,1.)] {
        assert!(ray(&world,point![x,y,1.0],vector![d,0.,0.])>1.6);
        assert!(ray(&world,point![x,y,0.15],vector![d,0.,0.])<0.2);
    }
    let default_game = Engine::new(42, 5., "rmuc2027").unwrap();
    assert_eq!(default_game.court.field_geometry["player_terrain"], true);
    assert_eq!(default_game.court.asset, "/assets/map-rmuc2027-terrain.glb");
    assert_eq!(default_game.court.terrain.iter().filter(|t| !t.profile_m.is_empty()).count(), 2);
}
#[test]
fn revive_305_on_central_rim_can_drive_away() {
    let yaw = -2.327928401206697;
    let mut m = approach_field("rmuc2027",305,10.053,7.518,yaw);
    let r = &mut m.robots[0];
    r.z = 0.3789744266454343;
    r.quaternion = [0.030271572415313374,0.016143965408630428,0.9177997863944326,-0.39555853723402745];
    r.alive = false;
    for t in 0..60 { drive(&mut m,t,[0.,0.],yaw,false); }
    let r = &mut m.robots[0];
    assert!((r.x-10.053).abs()<0.05,"before {}",r.x);
    r.alive = true;
    r.powered = true;
    for t in 60..180 { drive(&mut m,t,[0.,0.],yaw,false); }
    let start = m.robots[0].x;
    for t in 180..300 { drive(&mut m,t,[-1.,0.],yaw,false); }
    let r = &m.robots[0];
    assert!(r.x < start-0.3,"start {start} end {} {}",r.x,r.z);
}
