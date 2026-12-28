//! One outstanding echo per connection. Only the server measures time.
use super::*;
use std::collections::VecDeque;

#[derive(Default)]
pub(super) struct Samples(VecDeque<(Instant, u64)>);

impl Samples {
    pub(super) fn push(&mut self, now: Instant, ms: u64) {
        while self.0.len() >= 30 {
            self.0.pop_front();
        }
        self.0.push_back((now, ms));
    }

    pub(super) fn summary(&self, now: Instant) -> V {
        let Some(&(at, current)) = self.0.back() else { return V::Null };
        if now.duration_since(at) >= Duration::from_secs(4) {
            return json!({"stale":true});
        }
        let mut last: Option<u64> = None;
        let (mut n, mut peak, mut variation) = (0u64, 0, 0);
        for &(time, value) in &self.0 {
            if now.duration_since(time) >= Duration::from_secs(30) {
                continue;
            }
            if let Some(prev) = last {
                variation += prev.abs_diff(value);
            }
            last = Some(value);
            peak = peak.max(value);
            n += 1;
        }
        json!({"ms":current,"peak":peak,"jitter":if n>1 {Some(variation/(n-1))} else {None}})
    }
}

pub(super) async fn serve(mut ws: WebSocket, app: Shared, session: Option<String>) {
    if !app.lan { return; }
    let mut own = Samples::default();
    loop {
        let nonce = uid();
        let probe = Message::Text(json!({"probe":nonce}).to_string().into());
        let start = Instant::now();
        let exchange = async {
            ws.send(probe).await.ok()?;
            loop {
                match ws.recv().await?.ok()? {
                    Message::Text(data) => {
                        let q = serde_json::from_str::<V>(&data).ok()?;
                        return (q["probe"] == nonce).then_some(q);
                    }
                    Message::Ping(_) | Message::Pong(_) => continue,
                    _ => return None,
                }
            }
        };
        let Ok(Some(q)) = tokio::time::timeout(Duration::from_secs(4), exchange).await else { return };
        let now = Instant::now();
        let ms = now.duration_since(start).as_millis() as u64;
        own.push(now, ms);
        {
            // Never renew a seat, change readiness, or accept client timings.
            let mut room = app.room.lock().unwrap();
            if let Some(id) = session.as_deref() {
                room.cloud.note_ping(id, now, ms);
                if let Some(p) = room.players.iter_mut().find(|p| p.session == id) {
                    p.ping.push(now, ms);
                }
            } else if let Ok(i) = room.find(&q) {
                room.players[i].ping.push(now, ms);
            }
        }
        let reply = Message::Text(json!({"ping":own.summary(now)}).to_string().into());
        if !matches!(tokio::time::timeout(Duration::from_secs(2), ws.send(reply)).await, Ok(Ok(()))) {
            return;
        }
        tokio::time::sleep(Duration::from_secs(1).saturating_sub(start.elapsed())).await;
    }
}

#[cfg(test)]
#[test]
fn latency_samples_expire_and_keep_spikes() {
    let mut link = Samples::default();
    let at = Instant::now();
    assert_eq!(link.summary(at), V::Null);
    for (s, ms) in [(0, 55), (1, 205), (2, 65)] {
        link.push(at + Duration::from_secs(s), ms);
    }
    assert_eq!(link.summary(at + Duration::from_secs(2)), json!({"ms":65,"peak":205,"jitter":145}));
    assert_eq!(link.summary(at + Duration::from_secs(6)), json!({"stale":true}));
    let later = at + Duration::from_secs(33);
    link.push(later, 18);
    assert_eq!(link.summary(later), json!({"ms":18,"peak":18,"jitter":null}));
}
