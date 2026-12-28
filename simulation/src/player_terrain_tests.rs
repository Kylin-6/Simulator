use super::*;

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
        let (fraction, _) = world.projectile_contact(
            usize::MAX, [x, y, z + 0.06], [0., 0., -0.12], true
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
    assert!(Engine::new_with_terrain(42, 5., "rmuc2026", None, None, true).is_err());
}
