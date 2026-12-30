//! Static chapter 4 navigation graph. Preserve pair order and the SDK's
//! first sample per 2 cm cell, including the cache passed to live steering.
use serde::Deserialize;
use std::collections::HashMap;
use std::io::{self, Read, Write};

type Point = [f64; 2];
type Wall = [f64; 6];

#[derive(Deserialize)]
struct Input {
    nodes: Vec<Point>,
    boxes: Vec<Wall>,
    margin: f64,
    terrain: Vec<Surface>,
    height: f64,
    slope: f64,
}

#[derive(Deserialize)]
struct Surface {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    polygon: Vec<Point>,
    plane_m: Option<[f64; 3]>,
    profile_m: Option<Vec<Point>>,
    kind: String,
    elevation: f64,
    #[serde(default)]
    base_elevation: f64,
    #[serde(default)]
    edge_ramp_m: f64,
    #[serde(default)]
    bump_height: f64,
    #[serde(default)]
    bump_pitch: f64,
    ramp_start: Option<Point>,
    ramp_end: Option<Point>,
}

impl Surface {
    fn contains(&self, x: f64, y: f64) -> bool {
        const EPS: f64 = 1e-8;
        if x < self.x - EPS
            || x > self.x + self.w + EPS
            || y < self.y - EPS
            || y > self.y + self.h + EPS
        {
            return false;
        }
        let mut inside = false;
        for (&[ax, ay], &[bx, by]) in self.polygon.iter().zip(self.polygon.iter().cycle().skip(1)) {
            let (dx, dy) = (bx - ax, by - ay);
            if ((x - ax) * dy - (y - ay) * dx).abs() < EPS
                && x >= ax.min(bx) - EPS
                && x <= ax.max(bx) + EPS
                && y >= ay.min(by) - EPS
                && y <= ay.max(by) + EPS
            {
                return true;
            }
            if (ay > y) != (by > y) && x < dx * (y - ay) / dy + ax {
                inside = !inside;
            }
        }
        inside
    }

    fn level(&self, x: f64, y: f64, floor: f64) -> f64 {
        if let Some([a, b, c]) = self.plane_m {
            return a * x + b * y + c - floor;
        }
        if let Some(points) = &self.profile_m {
            let hi = points
                .partition_point(|p| p[0] < x)
                .clamp(1, points.len() - 1);
            let [x0, z0] = points[hi - 1];
            let [x1, z1] = points[hi];
            return z0 + (z1 - z0) * ((x - x0) / (x1 - x0)).clamp(0., 1.);
        }
        let rise = self.elevation - self.base_elevation;
        if self.kind == "ramp" {
            if let (Some([a, b]), Some([c, d])) = (self.ramp_start, self.ramp_end) {
                let (dx, dy) = (c - a, d - b);
                let p = ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy);
                return self.base_elevation + rise * p.clamp(0., 1.);
            }
        }
        if self.kind == "bumps" {
            let p = ((x - self.x) / self.bump_pitch).rem_euclid(1.);
            return self.elevation
                + self.bump_height * (1. - (std::f64::consts::TAU * p).cos()) / 2.;
        }
        if self.edge_ramp_m > 0. {
            let mut min = f64::INFINITY;
            for (&[a, b], &[c, d]) in self.polygon.iter().zip(self.polygon.iter().cycle().skip(1)) {
                min = min.min(((x - a) * (d - b) - (y - b) * (c - a)).abs() / (c - a).hypot(d - b));
            }
            return self.base_elevation + rise * (min / self.edge_ramp_m).min(1.);
        }
        self.elevation
    }
}

struct Barrier {
    wall: Wall,
    bounds: [f64; 4],
}

impl Barrier {
    fn new(wall: Wall) -> Self {
        let [x, y, w, h, c, s] = wall;
        let ex = (w * c).abs() + (h * s).abs();
        let ey = (w * s).abs() + (h * c).abs();
        Self {
            wall,
            bounds: [x - ex, x + ex, y - ey, y + ey],
        }
    }
    fn blocks(&self, [x, y]: Point, [u, v]: Point) -> bool {
        let [left, right, low, high] = self.bounds;
        if x.max(u) < left || x.min(u) > right || y.max(v) < low || y.min(v) > high {
            return false;
        }
        let [cx, cy, hw, hh, c, s] = self.wall;
        let (dx, dy) = (u - x, v - y);
        let (mut lo, mut hi) = (0.0_f64, 1.0_f64);
        for (p, d, half) in [
            ((x - cx) * c + (y - cy) * s, dx * c + dy * s, hw),
            (-(x - cx) * s + (y - cy) * c, -dx * s + dy * c, hh),
        ] {
            if d.abs() < 1e-9 {
                if p.abs() >= half {
                    return false;
                }
            } else {
                let (a, b) = ((-half - p) / d, (half - p) / d);
                lo = lo.max(a.min(b));
                hi = hi.min(a.max(b));
                if lo >= hi {
                    return false;
                }
            }
        }
        true
    }
}

#[derive(Default)]
struct Samples(HashMap<(i32, i32), f64>, Vec<Vec<usize>>);

impl Samples {
    fn height(&mut self, input: &Input, x: f64, y: f64) -> f64 {
        let key = (
            (x * 50.).round_ties_even() as i32,
            (y * 50.).round_ties_even() as i32,
        );
        if let Some(z) = self.0.get(&key) {
            return *z;
        }
        let floor = y.min(input.height - y) * input.slope;
        let mut h = 0.0_f64;
        // Populate each metre tile once. Static graph construction probes the
        // same tiles thousands of times, mostly outside any raised surface.
        const W: usize = 32;
        if self.1.is_empty() {
            self.1.resize_with(W * W, Vec::new);
            for (i, t) in input.terrain.iter().enumerate() {
                for row in
                    ((t.y - 1e-8).floor() as usize)..=((t.y + t.h + 1e-8) as usize).min(W - 1)
                {
                    for col in
                        ((t.x - 1e-8).floor() as usize)..=((t.x + t.w + 1e-8) as usize).min(W - 1)
                    {
                        self.1[row * W + col].push(i);
                    }
                }
            }
        }
        let all;
        let nearby = if x >= 0. && y >= 0. && x < W as f64 && y < W as f64 {
            &self.1[y as usize * W + x as usize]
        } else {
            all = (0..input.terrain.len()).collect::<Vec<_>>();
            &all
        };
        for &index in nearby {
            let t = &input.terrain[index];
            if t.contains(x, y) {
                h = h.max(t.level(x, y, floor));
            }
        }
        if self.0.len() >= 32768 {
            self.0.clear();
        }
        self.0.insert(key, h + floor);
        h + floor
    }

    fn clear(&mut self, input: &Input, [x, y]: Point, dx: f64, dy: f64, d: f64) -> bool {
        let n = ((d / 0.2).ceil() as usize).max(1);
        let (ox, oy) = if d > 1e-9 {
            (-dy / d * input.margin, dx / d * input.margin)
        } else {
            (0., 0.)
        };
        let mut prev = [0.; 3];
        for i in 0..=n {
            let px = x + dx * i as f64 / n as f64;
            let py = y + dy * i as f64 / n as f64;
            let z = self.height(input, px, py);
            let l = self.height(input, px + ox, py + oy);
            let r = self.height(input, px - ox, py - oy);
            if i > 0
                && ((l - prev[1]).abs() > 0.13
                    || (r - prev[2]).abs() > 0.13
                    || z.max(l).max(r) - z.min(l).min(r) > 0.13
                    || (z - prev[0]).abs() > 0.13)
            {
                return false;
            }
            prev = [z, l, r];
        }
        true
    }
}

pub fn run() -> Result<(), Box<dyn std::error::Error>> {
    let mut bytes = Vec::new();
    io::stdin().take(8 * 1024 * 1024).read_to_end(&mut bytes)?;
    let input: Input = serde_json::from_slice(&bytes)?;
    let (links, samples) = graph(input)?;
    // Keep exact IEEE heights and avoid tens of thousands of float-to-text conversions.
    let mut out = io::BufWriter::new(io::stdout().lock());
    out.write_all(b"NAV1")?;
    out.write_all(&(links.len() as u32).to_le_bytes())?;
    for (i, j) in links {
        out.write_all(&(i as u32).to_le_bytes())?;
        out.write_all(&(j as u32).to_le_bytes())?;
    }
    for ((x, y), z) in samples.0 {
        out.write_all(&x.to_le_bytes())?;
        out.write_all(&y.to_le_bytes())?;
        out.write_all(&z.to_le_bytes())?;
    }
    out.flush()?;
    Ok(())
}
mod defense;
mod ground;
mod heavy;
mod routes;
mod scheduler;
mod traffic;
mod weapon;
#[allow(dead_code)]
pub(crate) mod pilot;
pub(crate) use scheduler::Scheduler;

type Links = Vec<(usize, usize)>;
fn graph(input: Input) -> Result<(Links, Samples), String> {
    if input.nodes.len() > 4096
        || input
            .terrain
            .iter()
            .any(|t| t.profile_m.as_ref().is_some_and(|p| p.len() < 2))
    {
        return Err("Invalid navigation data".into());
    }
    let barriers: Vec<_> = input.boxes.iter().copied().map(Barrier::new).collect();
    let mut samples = Samples::default();
    let mut links = Vec::new();
    for (i, &a) in input.nodes.iter().enumerate() {
        for (j, &b) in input.nodes[..i].iter().enumerate() {
            let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
            let d = dx.hypot(dy);
            if d < 7.
                && !barriers.iter().any(|wall| wall.blocks(a, b))
                && samples.clear(&input, a, dx, dy, d)
            {
                links.push((i, j));
            }
        }
    }
    Ok((links, samples))
}
#[cfg(test)]
mod uc_review;
