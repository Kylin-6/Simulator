use crate::{Deployment, Engine, SLOT_IDS_2027};
use serde_json::json;

#[test]
fn deck_models_are_independent_from_deployment_ids() {
    let lineups = || [
        (
            "red".into(),
            vec![
                Deployment { slot: 1, model: 2733 },
                Deployment { slot: 8, model: 305 },
                Deployment { slot: 9, model: 305 },
            ],
        ),
        ("blue".into(), vec![Deployment { slot: 1, model: 2762 }]),
    ]
    .into();
    let mut engine = Engine::new_with_lineups(42, 1.0, "rmuc2027", Some(lineups())).unwrap();
    assert_eq!(engine.robots.len(), 4);
    assert_eq!(engine.robots[0].design_slot(), 2733);
    assert_eq!(engine.robots[1].design_slot(), 305);
    assert!(engine.robots[1].legs[0] > 0.0);
    assert_ne!(
        (engine.robots[1].x, engine.robots[1].y),
        (engine.robots[2].x, engine.robots[2].y)
    );
    let obs = engine.observation("red", Some(&[8]));
    assert_eq!(obs["controlled_ids"], json!(["8"]));
    assert_eq!(obs["robots"].as_array().unwrap().len(), 3);
    assert_eq!(obs["roster"]["red"], json!([1, 8, 9]));
    // Slot 1 must use 2733's wheel interlock. From spawn the first two
    // frames slew at full height, then folding starts on alignment.
    let fold = json!({"red":{"1":{"transform":true}}});
    for _ in 0..2 {
        engine.step(&fold);
        assert_eq!(engine.robots[0].transform_progress, 0.);
    }
    engine.step(&fold);
    let r = &engine.robots[0];
    let tunnel_yaw = -34.70903170169262_f64.to_radians();
    let error = r.aim - r.heading - tunnel_yaw;
    assert!(error.sin().atan2(error.cos()).abs() < 1e-8);
    assert!(r.transform_progress > 0.);

    // Already aligned, the same deployment must still fold on the first tick.
    let mut engine = Engine::new_with_lineups(42, 1.0, "rmuc2027", Some(lineups())).unwrap();
    engine.robots[0].aim = engine.robots[0].heading + tunnel_yaw;
    engine.robots[0].pitch = 0.;
    engine.step(&json!({"red":{"1":{"transform":true}}}));
    assert!(engine.robots[0].transform_progress > 0.);
}

#[test]
fn maximum_deck_spawns_distinct_instances_for_repeated_models() {
    let list: Vec<_> = (1..=12).map(|slot| Deployment { slot, model: 2733 }).collect();
    let engine = Engine::new_with_lineups(
        1,
        1.0,
        "rmuc2027",
        Some([("red".into(), list.clone()), ("blue".into(), list)].into()),
    )
    .unwrap();
    assert_eq!(engine.robots.len(), 24);
    for team in ["red", "blue"] {
        let robots: Vec<_> = engine.robots.iter().filter(|r| r.team == team).collect();
        for (i, a) in robots.iter().enumerate() {
            for b in &robots[i + 1..] {
                assert!((a.x - b.x).hypot(a.y - b.y) > a.radius + b.radius);
            }
        }
    }
}

#[test]
fn standard_lineup_and_observation_shape_are_preserved() {
    let engine = Engine::new(42, 1.0, "rmuc2027").unwrap();
    assert_eq!(engine.robots.len(), 2 * SLOT_IDS_2027.len());
    let roster = json!({"red":SLOT_IDS_2027,"blue":SLOT_IDS_2027});
    assert_eq!(engine.snapshot()["roster"], roster);
    assert_eq!(engine.observation("red", None)["roster"], roster);
    assert_eq!(engine.snapshot()["robots"][0]["model_slot"], 2711);
}

#[test]
fn same_trace_is_deterministic() {
    let mut a = Engine::new(42, 2.0, "rmuc2027").unwrap();
    let mut b = Engine::new(42, 2.0, "rmuc2027").unwrap();
    for _ in 0..40 {
        let action = json!({"red":{"3":{"move":[1,0],"fire":true}},"blue":{"3":{"move":[-1,0],"fire":true}}});
        assert_eq!(a.step(&action), b.step(&action));
    }
    assert_eq!(a.digest(), b.digest());
}
