use rmuc_sim::{config, Engine};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

/// The team and optional robot slots an observation request is for.
fn viewer(request: &Value) -> Result<(&str, Option<Vec<u32>>), String> {
    let team = request["team"]
        .as_str()
        .filter(|t| ["red", "blue"].contains(t))
        .ok_or("invalid team")?;
    let slots = request.get("slots").and_then(Value::as_array).map(|s| {
        s.iter()
            .filter_map(|n| n.as_u64().map(|n| n as u32))
            .collect()
    });
    Ok((team, slots))
}

/// Encodes `object` with pre-encoded `fields` merged in, byte for byte as
/// `serde_json::to_vec` encodes the combined object (keys in sorted order).
fn encode_with(object: &Value, fields: &[(&str, &[u8])]) -> Result<Vec<u8>, String> {
    let map = object.as_object().ok_or("object required")?;
    let mut keys: Vec<&str> = map
        .keys()
        .map(String::as_str)
        .chain(fields.iter().map(|(key, _)| *key))
        .collect();
    keys.sort();
    let mut out = vec![b'{'];
    for (index, key) in keys.into_iter().enumerate() {
        if index > 0 {
            out.push(b',');
        }
        serde_json::to_writer(&mut out, key).map_err(|e| e.to_string())?;
        out.push(b':');
        match map.get(key) {
            Some(value) => serde_json::to_writer(&mut out, value).map_err(|e| e.to_string())?,
            None => out.extend_from_slice(fields.iter().find(|(k, _)| *k == key).unwrap().1),
        }
    }
    out.push(b'}');
    Ok(out)
}

type ObservationLine = (Value, Vec<u8>);

// Cameras have distinct visibility and command-marker permissions. Read the
// same immutable engine state independently, then restore request order before
// writing any bytes. A failed request must never leave a partial response.
fn observation_batch(
    engine: &Engine,
    requests: &[Value],
    court: Option<&[u8]>,
    workers: usize,
) -> Result<Vec<ObservationLine>, String> {
    let encode = |items: &[Value]| -> Result<Vec<ObservationLine>, String> {
        items.iter().map(|item| {
            let (team, slots) = viewer(item)?;
            let observation = engine.observation_without_court(team, slots.as_deref());
            let line = match court {
                Some(data) => encode_with(&observation, &[("court", data)])?,
                None => encode_with(&observation, &[])?,
            };
            Ok((observation["controlled_ids"].clone(), line))
        }).collect()
    };
    if workers < 2 || requests.len() < 4 {
        return encode(requests);
    }
    // Keep the simulation thread busy too. At most two helper threads, even
    // for large rosters. The serial path remains available for offline jobs.
    std::thread::scope(|scope| {
        let mut chunks = requests.chunks(requests.len().div_ceil(workers.min(3)));
        let first = chunks.next().unwrap();
        let mut rest = Vec::new();
        for chunk in chunks {
            match std::thread::Builder::new().spawn_scoped(scope, move || encode(chunk)) {
                Ok(job) => rest.push(job),
                Err(_) => return encode(requests),
            }
        }
        let mut lines = encode(first)?;
        for job in rest {
            lines.extend(job.join().map_err(|_| "observation worker failed")??);
        }
        Ok(lines)
    })
}

mod navigation;
mod rollout;
mod replay;

fn initialize(request: &Value) -> Result<Engine, String> {
    let mut next = Engine::new_for_round(
        request["seed"].as_i64().ok_or("seed must be i64")?,
        request["duration"].as_f64().ok_or("duration required")?,
        request["map"].as_str().ok_or("map required")?,
        request
            .get("lineups")
            .filter(|v| !v.is_null())
            .map(|v| serde_json::from_value(v.clone()))
            .transpose()
            .map_err(|e| e.to_string())?,
        request.get("battle_settings").cloned(),
        request["player_terrain"] == true,
        request.get("rmul_series"),
    )?;
    // Replays written before the switch always solved detailed mechanisms.
    if let Some(enabled) = request.get("detailed_mechanisms").and_then(Value::as_bool) {
        next = next.with_player_mechanisms(enabled);
    }
    next.configure_gimbals(&request["skins"]);
    next.configure_private_armor(&request["private_armor"])?;
    next.configure_private_mounts(&request["private_mounts"])?;
    next.configure_sentries_2027(request.get("sentry_modes"), request.get("sentry_manual_confirmation"))?;
    if let Some(scenario) = request.get("training_scenario").filter(|v| !v.is_null()) {
        next.apply_training_scenario(scenario)?;
    }
    Ok(next)
}

fn main() {
    let mut args = std::env::args_os().skip(1);
    let mode = args.next();
    if mode.as_deref() == Some(std::ffi::OsStr::new("--navigation-graph")) {
        if let Err(error) = navigation::run() {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
    if mode.as_deref() == Some(std::ffi::OsStr::new("--verify-replay")) {
        let result = args.next().ok_or_else(|| "Missing replay path".to_string())
            .and_then(|path| replay::verify(std::path::Path::new(&path)));
        match result {
            Ok(value) => println!("{value}"),
            Err(error) => {
                eprintln!("{error}");
                std::process::exit(1);
            }
        }
        return;
    }
    #[cfg(not(target_arch="wasm32"))]
    let mut environments = rollout::Environments::default();
    let mut engine: Option<Engine> = None;
    // The court never changes during a match; observations reuse its encoding.
    let mut scheduler = navigation::Scheduler::default();
    let mut court_json: Vec<u8> = Vec::new();
    let workers = std::thread::available_parallelism().map_or(1, |n| (n.get() / 2).clamp(1, 3));
    let stdin = io::stdin();
    let mut stdout = io::BufWriter::new(io::stdout());
    'requests: for line in stdin.lock().lines() {
        let Ok(line) = line else {
            break;
        };
        // Raw observation lines that follow the response, for the batched "observations" op.
        let mut extra: Vec<Vec<u8>> = Vec::new();
        let mut realtime = false;
        let response = (|| -> Result<Value, String> {
            let request: Value = serde_json::from_str(&line).map_err(|e| e.to_string())?;
            let op = request["op"].as_str().ok_or("missing op")?;
            if op == "config" {
                let c = config();
                return Ok(
                    json!({"specs":c.specs,"maps":c.maps,"dt":rmuc_sim::DT,"engine":"rust","version":"0.2.0"}),
                );
            }
            #[cfg(not(target_arch="wasm32"))]
            if op == "rollout_batch" {
                return environments.run(&request);
            }
            if op == "init" {
                let next = initialize(&request)?;
                engine = Some(next);
                scheduler = navigation::Scheduler::default();
                // Through `Value`, like the observation itself, so keys come out sorted.
                court_json = serde_json::to_vec(&json!(engine.as_ref().unwrap().court))
                    .map_err(|e| e.to_string())?;
                return Ok(engine.as_ref().unwrap().snapshot());
            }
            let e = engine.as_mut().ok_or("engine not initialized")?;
            match op {
                "rollout" => rollout::rollout(e, &request),
                "builtin_setup" => scheduler.setup(e, &request),
                "builtin_step" => {
                    let (frame, commands) = scheduler.step(e, workers, &request)?;
                    extra.push(serde_json::to_vec(&commands).map_err(|err| err.to_string())?);
                    realtime = request["speed"].is_number() && e.status != "finished";
                    Ok(frame)
                }
                "builtin_plan" => scheduler.plan(e, workers),
                "builtin_route" => scheduler.route(e, &request),
                // "static":false omits the match-constant fields; the client keeps them from init.
                "step" if request["static"] == false => {
                    e.advance(&request["commands"]);
                    Ok(e.dynamic_snapshot())
                }
                "countdown_drive" => {
                    let distance = if request["per_robot"] == true {
                        serde_json::json!(e.countdown_distances(&request["commands"]))
                    } else {
                        serde_json::json!(e.countdown_drive(&request["commands"]))
                    };
                    let mut frame = e.dynamic_snapshot();
                    frame["countdown_distance"] = distance;
                    Ok(frame)
                }
                "step" => Ok(e.step(&request["commands"])),
                "snapshot" => Ok(e.snapshot()),
                "observations" => {
                    // One round trip for every policy: a header with each observation's
                    // controlled ids, then one raw observation line per request.
                    // `"static":false` leaves the court out of the lines so a transport that
                    // already handed the map over once does not resend 66 KB per decision.
                    let with_court = request.get("static").map(|v| v != &Value::Bool(false)).unwrap_or(true);
                    let requests = request["requests"].as_array().ok_or("requests required")?;
                    let lines = observation_batch(
                        e, requests, with_court.then_some(court_json.as_slice()),
                        if request["parallel"] == true { workers } else { 1 },
                    )?;
                    let (controlled, encoded): (Vec<_>, Vec<_>) = lines.into_iter().unzip();
                    extra = encoded;
                    Ok(json!({"controlled_ids": controlled}))
                }
                "digest" => Ok(json!({"digest":e.digest()})),
                "observation" => {
                    let (team, slots) = viewer(&request)?;
                    Ok(e.observation(team, slots.as_deref()))
                }
                "finish" => {
                    e.finish(
                        request["winner"].as_str().map(str::to_owned),
                        request["reason"].as_str().unwrap_or("stopped"),
                    );
                    Ok(e.snapshot())
                }
                _ => Err("unknown op".into()),
            }
        })();
        let value = response.unwrap_or_else(|error| {
            extra.clear();
            json!({"error":error})
        });
        if serde_json::to_writer(&mut stdout, &value).is_err() {
            break;
        }
        if writeln!(&mut stdout).is_err() {
            break;
        }
        for line in &extra {
            if stdout.write_all(line).is_err() || writeln!(&mut stdout).is_err() {
                break 'requests;
            }
        }
        if stdout.flush().is_err() {
            break;
        }
        // Wake the input adapter only when a fresh pilot sample is due.
        // No next frame is simulated without an explicit input boundary.
        if realtime {
            if let Err(err) = scheduler.wait(engine.as_ref().unwrap(), workers) {
                eprintln!("Real-time scheduler failed: {err}");
                break;
            }
            if stdout.write_all(b"tick-ready\n").and_then(|_| stdout.flush()).is_err() {
                break;
            }
        }
    }
}
