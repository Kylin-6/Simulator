//! Initial conditions for unranked training, applied before the first simulation tick.
use super::*;

impl Engine {
    pub fn apply_training_scenario(&mut self, scenario: &Value) -> Result<(), String> {
        if self.tick != 0 {
            return Err("Training initial conditions require tick zero".into());
        }
        self.place_training_robots(scenario)
    }

    // Only the clock and late-game objectives advance between drills. Keep
    // the public training API restricted to tick zero on competition servers.
    #[cfg(target_arch = "wasm32")]
    pub fn guide_checkpoint(&mut self, scene: &str, scenario: &Value) -> Result<(), String> {
        let second = match scene {
            "drive" | "spin" => 0,
            "climb" => 45,
            "jump" => 60,
            "rune" => 25,
            "ore" => 75,
            "exchange" => 100,
            "command" => 130,
            "sentry" => 155,
            "duel" => 10,
            "outpost" => 210,
            "point" => 240,
            "fortress" => 260,
            "base" => 335,
            "league" => 240,
            "fit" => if self.is_rmul() { 65 } else { 305 },
            "heavy" => if self.is_rmul() { 170 } else { 310 },
            _ => return Err("Unknown guide checkpoint".into()),
        };
        if scene == "drive" {
            self.apply_training_scenario(scenario)?;
            if self.player_field {
                self.physics.as_mut().unwrap().align_player_deck(&self.court);
            }
        }
        self.tick = self.tick.max((second as f64 / DT).round() as u64);
        self.events.clear();
        self.projectiles.clear();
        // Only set up the position at the start of an exercise. The regular
        // ballistics, occupation timers, armor and winner logic settle it.
        match scene {
            "outpost" => self.outposts.get_mut("blue").ok_or("Missing blue outpost")?.hp = 40.,
            "base" => self.bases.get_mut("blue").ok_or("Missing blue base")?.hp = 40.,
            "league" => self.teams.get_mut("blue").unwrap().control = Some(3),
            _ => {}
        }
        Ok(())
    }

    fn place_training_robots(&mut self, scenario: &Value) -> Result<(), String> {
        let object = scenario.as_object().ok_or("Training scenario must be an object")?;
        if object.keys().any(|k| k != "robots") {
            return Err("Unknown training scenario field".into());
        }
        let robots = object.get("robots").and_then(Value::as_object).ok_or("Training robots required")?;
        // Validate the whole request before changing any state.
        let mut updates = Vec::new();
        for (id, pose) in robots {
            let index = self.robots.iter().position(|r| r.id == *id).ok_or("Unknown training robot")?;
            let pose = pose.as_object().ok_or("Training robot must be an object")?;
            if pose.keys().any(|k| !["x", "y", "heading", "aim", "pitch", "ammo"].contains(&k.as_str())) {
                return Err("Unknown training robot field".into());
            }
            let r = &self.robots[index];
            let finite = |key: &str, default: f64| -> Result<f64, String> {
                match pose.get(key) {
                    Some(v) => v.as_f64().filter(|n| n.is_finite()).ok_or_else(|| format!("Invalid training {key}")),
                    None => Ok(default),
                }
            };
            let (x, y) = (finite("x", r.x)?, finite("y", r.y)?);
            if !(r.radius..=self.court.width-r.radius).contains(&x) || !(r.radius..=self.court.height-r.radius).contains(&y) {
                return Err("Training robot is outside the field".into());
            }
            let heading = finite("heading", r.heading)?;
            let aim = finite("aim", heading)?;
            let pitch = finite("pitch", r.pitch)?;
            if pitch.abs() > std::f64::consts::FRAC_PI_2 {
                return Err("Invalid training pitch".into());
            }
            let ammo = match pose.get("ammo") {
                Some(v) => v.as_u64().filter(|n| *n <= 5000).ok_or("Invalid training ammunition")? as u32,
                None => r.ammo,
            };
            updates.push((index, x, y, heading, aim, pitch, ammo));
        }
        for (index, x, y, heading, aim, pitch, ammo) in updates {
            let r = &mut self.robots[index];
            r.x=x; r.y=y; r.z=height_at(&self.court,x,y);
            r.heading=heading; r.aim=aim; r.pitch=pitch; r.ammo=ammo;
            r.a234_trim_yaw=None; r.tdt_major_yaw=None; r.taurus_trim_yaw=None;
            r.quaternion=[0.0,0.0,(heading/2.0).sin(),(heading/2.0).cos()];
            if let Some(world) = &self.physics {
                world.seat_training_wheels(&self.court, index, r);
            }
        }
        self.physics=Some(physics::PhysicsWorld::new(&self.court,&self.robots,&config().robot_designs));
        Ok(())
    }
}
