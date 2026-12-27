//! One engine and one reusable message buffer per dedicated Web Worker.
use rmuc_sim::Engine;
use serde_json::{json, Value};
use std::cell::RefCell;

thread_local! {
    static ENGINE: RefCell<Option<Engine>> = const { RefCell::new(None) };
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

fn run(state: &mut Option<Engine>, request: Value) -> Result<Value, String> {
    if request["op"] == "init" {
        let lineups = serde_json::from_value(request["lineups"].clone()).map_err(|e| e.to_string())?;
        let mut engine = Engine::new_with_terrain(
            request["seed"].as_i64().ok_or("seed must be i64")?,
            request["duration"].as_f64().ok_or("duration required")?,
            request["map"].as_str().ok_or("map required")?,
            Some(lineups), None, true,
        )?;
        engine.configure_dogleg_gimbals(&request["skins"]);
        engine.configure_sentries_2027(request.get("sentry_modes"), None)?;
        *state = Some(engine);
        return Ok(state.as_ref().unwrap().snapshot());
    }
    let engine = state.as_mut().ok_or("engine not initialized")?;
    match request["op"].as_str() {
        Some("step") => engine.advance(&request["commands"]),
        Some("countdown_drive") => {
            let distance = engine.countdown_drive(&request["commands"]);
            let mut frame = engine.dynamic_snapshot();
            frame["countdown_distance"] = json!(distance);
            return Ok(frame);
        }
        Some("finish") => engine.finish(None, "stopped"),
        _ => return Err("unknown op".into()),
    }
    Ok(engine.dynamic_snapshot())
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
