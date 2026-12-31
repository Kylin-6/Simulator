//! User-initiated, single-use transfer into an open local import preview.
//! No disk access, persistent credentials or room endpoints.
use super::*;
use axum::{body::{to_bytes, Bytes}, extract::Request, routing::post};
use std::collections::HashMap;
use tokio::{sync::oneshot, time::timeout};

struct Upload {
    format: String,
    body: Bytes,
    reply: oneshot::Sender<V>,
}

static OPEN: LazyLock<Mutex<HashMap<String, oneshot::Sender<Upload>>>> =
    LazyLock::new(Default::default);

pub(super) fn routes<S: Clone + Send + Sync + 'static>(router: Router<S>) -> Router<S> {
    router.route("/api/rig/receive", get(|ws: WebSocketUpgrade| async {
        ws.on_upgrade(receive)
    })).route("/api/rig/import/{format}", post(upload))
}

async fn receive(mut socket: WebSocket) {
    let key = uid();
    let (tx, rx) = oneshot::channel();
    {
        let mut open = OPEN.lock().unwrap();
        if open.len() >= 4 { return; }
        open.insert(key.clone(), tx);
    }
    let pending = async {
        socket.send(Message::Text(key.clone().into())).await.ok()?;
        tokio::select! {
            result = rx => result.ok(),
            _ = socket.recv() => None,
        }
    };
    let result = timeout(Duration::from_secs(600), pending).await;
    OPEN.lock().unwrap().remove(&key);
    let Ok(Some(file)) = result else { return; };
    let preview = async {
        socket.send(Message::Text(file.format.into())).await.ok()?;
        socket.send(Message::Binary(file.body)).await.ok()?;
        let Message::Text(text) = socket.recv().await?.ok()? else { return None; };
        serde_json::from_str::<V>(&text).ok()
    };
    if let Ok(Some(report)) = timeout(Duration::from_secs(60), preview).await {
        let _ = file.reply.send(report);
    }
}

async fn upload(Path(format): Path<String>, req: Request) -> Response {
    let Some(key) = req.headers().get("authorization").and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer ")).map(str::to_owned)
    else { return StatusCode::UNAUTHORIZED.into_response(); };
    if !OPEN.lock().unwrap().contains_key(&key) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    if !matches!(format.as_str(), "zip" | "urdf" | "soulrig" | "json") {
        return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response();
    }
    let Ok(body) = timeout(Duration::from_secs(45), to_bytes(req.into_body(), 32_000_000)).await
    else { return StatusCode::REQUEST_TIMEOUT.into_response(); };
    let Ok(body) = body else { return StatusCode::PAYLOAD_TOO_LARGE.into_response(); };
    let Some(sender) = OPEN.lock().unwrap().remove(&key)
    else { return StatusCode::UNAUTHORIZED.into_response(); };
    let (reply, rx) = oneshot::channel();
    if sender.send(Upload {format, body, reply}).is_err() {
        return StatusCode::GONE.into_response();
    }
    match rx.await {
        Ok(report) => {
            let status = if report["ok"] == true { StatusCode::OK } else { StatusCode::UNPROCESSABLE_ENTITY };
            (status, Json(report)).into_response()
        }
        Err(_) => StatusCode::GATEWAY_TIMEOUT.into_response()
    }
}
