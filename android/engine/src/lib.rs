//! One engine and one reusable message buffer per dedicated Web Worker.
use rmuc_sim::Engine;
use serde_json::{json, Value};
use std::cell::RefCell;

#[path = "../../../simulation/src/player/intel.rs"]
#[allow(dead_code)]
mod intel;

struct Training {
    engine: Engine,
    rune: rmuc_sim::RunePlanner,
    court: Value,
    wave: Value,
    seat: Option<(String, u32)>,
    modes: Value,
}

thread_local! {
    static ENGINE: RefCell<Option<Training>> = const { RefCell::new(None) };
    static BYTES: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn prepare(len: usize) -> *mut u8 {
    BYTES.with(|bytes| {
        let mut buf = bytes.borrow_mut();
        buf.resize(len, 0);
        buf.as_mut_ptr()
    })
}

fn run(state: &mut Option<Training>, mut request: Value) -> Result<Value, String> {
    if request["op"] == "init" {
        let lineups = serde_json::from_value(request["lineups"].clone()).map_err(|e| e.to_string())?;
        let mut engine = Engine::new_for_round(
            request["seed"].as_i64().ok_or("seed must be i64")?,
            request["duration"].as_f64().ok_or("duration required")?,
            request["map"].as_str().ok_or("map required")?,
            Some(lineups), None, true, request.get("rmul_series"),
        )?;
        engine.configure_gimbals(&request["skins"]);
        engine.configure_sentries_2027(request.get("sentry_modes"), None)?;
        let frame = engine.snapshot();
        let seat = request["driver"]["team"].as_str().zip(request["driver"]["slot"].as_u64())
            .map(|(team, slot)| (team.to_owned(), slot as u32));
        *state = Some(Training { engine, rune: Default::default(), court: json!({"zones":frame["court"]["zones"]}), wave: Value::Null,
            seat, modes:request["modes"].take() });
        return Ok(frame);
    }
    let Training { engine, rune, court, wave, seat, modes } = state.as_mut().ok_or("engine not initialized")?;
    match request["op"].as_str() {
        Some("step") => {
            if engine.court.name == rmuc_sim::RMUL_MAP {
                for robot in &engine.robots {
                    let slot = robot.slot.to_string();
                    if modes[&robot.team][&slot] == "ai" || robot.slot == 7 {
                        request["commands"][&robot.team][&slot] = engine.league_action(&robot.team, robot.slot);
                    }
                }
            } else {
                engine.command_ai_hangars(modes, &mut request["commands"]);
                let busy = request["rune_busy"].take();
                rune.apply(engine, &mut request["commands"], |r| {
                    modes[&r.team][r.slot.to_string()] == "ai" && busy[&r.id] != true
                });
            }
            engine.advance(&request["commands"]);
        }
        Some("countdown_drive") => {
            let distance = engine.countdown_drive(&request["commands"]);
            let mut frame = engine.dynamic_snapshot();
            frame["countdown_distance"] = json!(distance);
            return Ok(frame);
        }
        Some("finish") => engine.finish(None, "stopped"),
        _ => return Err("unknown op".into()),
    }
    let mut frame = engine.dynamic_snapshot();
    let side = seat.as_ref().and_then(|(team, slot)| {
        engine.robots.iter().any(|r| r.team == *team && r.slot == *slot && !r.red_card)
            .then_some(team.as_str())
    });
    intel::project_frame(&mut frame, side, wave, court);
    // Private to the worker. Its normal terrain navigator drives to the
    // station and still owns folds, jumps and commander patrols.
    for robot in &engine.robots {
        if let Some(goal) = rune.goal(engine, &robot.team, robot.slot) {
            frame["rune_goals"][&robot.id] = json!(goal);
        }
    }
    Ok(frame)
}

#[no_mangle]
pub extern "C" fn execute() -> usize {
    BYTES.with(|bytes| {
        let mut buf = bytes.borrow_mut();
        let result = serde_json::from_slice(&buf)
            .map_err(|e| e.to_string())
            .and_then(|request| ENGINE.with(|cell| run(&mut cell.borrow_mut(), request)));
        buf.clear();
        serde_json::to_writer(&mut *buf, &result.unwrap_or_else(|error| json!({"error": error}))).unwrap();
        buf.len()
    })
}
