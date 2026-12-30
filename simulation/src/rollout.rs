use super::*;
// Preserve every physics substep and the terminal boundary. Validate the
// entire envelope before consuming any actions. No intermediate snapshots.
type Targets<'a> = Vec<(&'a str, Option<Vec<u32>>, bool)>;
fn validate(request: &Value) -> Result<(&[Value], Targets<'_>), String> {
    let steps = request["steps"]
        .as_array()
        .filter(|s| !s.is_empty() && s.iter().all(Value::is_object))
        .ok_or("steps must be a non-empty array of command objects")?;
    let viewers = request["requests"].as_array().ok_or("requests required")?;
    let mut targets = Vec::with_capacity(viewers.len());
    for item in viewers {
        let (team, slots) = viewer(item)?;
        if let Some(s) = item.get("slots") {
            if !s.as_array().is_some_and(|a| {
                a.iter()
                    .all(|v| v.as_u64().is_some_and(|n| u32::try_from(n).is_ok()))
            }) {
                return Err("slots must be an array of unsigned integers".into());
            }
        }
        targets.push((team, slots, item["mechanics"] == true));
    }
    Ok((steps, targets))
}
pub(super) fn rollout(engine: &mut Engine, request: &Value) -> Result<Value, String> {
    let (steps, targets) = validate(request)?;
    let mut events = Vec::new();
    let start = engine.tick;
    for commands in steps {
        if engine.status == "finished" {
            break;
        }
        engine.advance(commands);
        if request["events"] == true {
            events.push(json!({"tick":engine.tick,"events":engine.events}));
        }
    }
    let observations = targets
        .into_iter()
        .map(|(team, slots, mechanics)| {
            let mut obs = engine.observation_without_court(team, slots.as_deref());
            if mechanics {
                obs["mechanics"] = engine.mechanism_observation(team, slots.as_deref());
            }
            obs
        })
        .collect::<Vec<_>>();
    Ok(
        json!({"tick":engine.tick,"advanced":engine.tick-start,"status":engine.status,"winner":engine.winner,
        "observations":observations,"events":events}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rollout_matches_step_and_reset() {
        let init = json!({"seed":42,"duration":1.,"map":"rmuc2027","player_terrain":true});
        let mut e = initialize(&init).unwrap();
        let mut reference = initialize(&init).unwrap();
        let mut action =
            json!({"player_drive":true,"red":{"4":{"move":[0.7,0.2],"aim":0.4}},"blue":{}});
        let mut steps = vec![];
        for i in 0..28 {
            if i == 8 {
                action["red"]["4"]["move"] = json!([-0.5, 0.1]);
            }
            steps.push(action.clone());
        }
        let mut request = json!({"steps":steps,"requests":[{"team":"red","slots":[4],"mechanics":true},{"team":"blue"}],"events":true});
        request["requests"][1]["team"] = json!("invalid");
        assert!(rollout(&mut e, &request).is_err());
        assert_eq!(e.tick, 0);
        request["requests"][1]["team"] = json!("blue");
        let out = rollout(&mut e, &request).unwrap();
        for step in &steps {
            reference.step(step);
        }
        assert_eq!(e.digest(), reference.digest());
        assert_eq!(
            out["observations"][1],
            reference.observation_without_court("blue", None)
        );
        assert_eq!(out["events"].as_array().unwrap().len(), e.tick as usize);
        assert_eq!(e.status, "finished");
        assert_eq!(rollout(&mut e, &request).unwrap()["advanced"], 0);
        let m = &out["observations"][0]["mechanics"];
        assert_eq!(m.as_object().unwrap().len(), 1);
        assert_eq!(
            m["4"],
            reference.mechanism_observation("red", Some(&[4]))["4"]
        );
        assert!(m["4"]["carrier"]["joints"].as_array().unwrap().len() > 10);
        let reset = rollout(&mut initialize(&init).unwrap(), &request).unwrap();
        assert_eq!(out, reset);
    }
}
// Independent environments share a bounded worker pool. Order is by input
// index. A null reset keeps that lane's complete state and solver warm start.
#[cfg(not(target_arch = "wasm32"))]
#[derive(Default)]
pub(super) struct Environments {
    lanes: Vec<Engine>,
    pool: Option<rayon::ThreadPool>,
}
#[cfg(not(target_arch = "wasm32"))]
impl Environments {
    pub(super) fn run(&mut self, q: &Value) -> Result<Value, String> {
        use rayon::prelude::*;
        let jobs = q["lanes"]
            .as_array()
            .filter(|v| !v.is_empty())
            .ok_or("nonempty lanes required")?;
        let replace = jobs.len() != self.lanes.len();
        // Validate all actions and construct all resets before changing a lane.
        let mut resets = Vec::with_capacity(jobs.len());
        for item in jobs {
            validate(item)?;
            if item["reset"].is_null() {
                if replace {
                    return Err("all lanes require reset on resize".into());
                }
                resets.push(None);
            } else {
                resets.push(Some(initialize(&item["reset"])?));
            }
        }
        if self.pool.is_none() {
            let cpus = std::thread::available_parallelism().map_or(1, usize::from);
            self.pool = Some(
                rayon::ThreadPoolBuilder::new()
                    .num_threads(cpus.div_ceil(2))
                    .thread_name(|k| format!("rollout-{k}"))
                    .build()
                    .map_err(|e| e.to_string())?,
            );
        }
        if replace {
            self.lanes = resets.into_iter().flatten().collect();
        } else {
            for (lane, new) in self.lanes.iter_mut().zip(resets) {
                if let Some(e) = new {
                    *lane = e;
                }
            }
        }
        let lanes = &mut self.lanes;
        let results = self.pool.as_ref().unwrap().install(|| {
            lanes
                .par_iter_mut()
                .zip_eq(jobs.par_iter())
                .map(|(e, item)| rollout(e, item))
                .collect::<Result<Vec<_>, _>>()
        })?;
        Ok(Value::Array(results))
    }
}
#[cfg(all(test, not(target_arch = "wasm32")))]
#[test]
fn parallel_lanes_are_independent() {
    let init = json!({"seed":42,"duration":2.,"map":"rmuc2027","player_terrain":true});
    let lane = json!({"reset":init,"steps":[{"player_drive":true,"red":{"4":{"move":[1,0]}}}],
        "requests":[{"team":"red","slots":[4],"mechanics":true}]});
    let mut batch = Environments::default();
    let a = batch.run(&json!({"lanes":[lane,lane]})).unwrap();
    assert_eq!(a[0], a[1]);
    let mut next = lane.clone();
    next["reset"] = Value::Null;
    assert!(batch.run(&json!({"lanes":[next,{}]})).is_err());
    let b = batch.run(&json!({"lanes":[next,lane]})).unwrap();
    assert_eq!(b[0]["tick"], 2);
    assert_eq!(a[0], b[1]);
    let mut reference = initialize(&init).unwrap();
    assert_eq!(a[0], rollout(&mut reference, &lane).unwrap());
    assert_eq!(b[0], rollout(&mut reference, &next).unwrap());
}
