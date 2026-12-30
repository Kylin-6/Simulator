//! Only browser-launched loopback pages own the local process. Menu and
//! relay listeners share a counter so navigating between ports is safe.
use super::*;
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};

static TABS: AtomicUsize = AtomicUsize::new(0);
static GENERATION: AtomicUsize = AtomicUsize::new(0);

pub(super) fn enabled() -> bool {
    std::env::args().any(|arg| arg == "--exit-with-browser")
}

async fn tab(mut socket: WebSocket) {
    TABS.fetch_add(1, SeqCst);
    GENERATION.fetch_add(1, SeqCst);
    while let Some(Ok(message)) = socket.recv().await {
        if matches!(message, Message::Close(_)) {
            break;
        }
    }
    let generation = GENERATION.load(SeqCst);
    if TABS.fetch_sub(1, SeqCst) == 1 {
        // Allow reloads, redirected sign-outs and local relay handoffs.
        tokio::time::sleep(Duration::from_secs(4)).await;
        if TABS.load(SeqCst) == 0 && GENERATION.load(SeqCst) == generation {
            std::process::exit(0);
        }
    }
}

pub(super) fn pages<S: Clone + Send + Sync + 'static>(
    router: Router<S>,
    root: impl AsRef<std::path::Path>,
    file: &str,
) -> Router<S> {
    if !enabled() {
        return router;
    }
    let path = root.as_ref().join(file);
    let page = move || async move {
        let Ok(html) = fs::read_to_string(path) else {
            return StatusCode::NOT_FOUND.into_response();
        };
        let html = html.replacen("</head>", include_str!("browser.html"), 1);
        ([("cache-control", "no-store")], axum::response::Html(html)).into_response()
    };
    router
        .route("/", get(page.clone()))
        .route(&format!("/{file}"), get(page))
        .route("/api/browser/tab", get(|ws: WebSocketUpgrade| async {
            ws.on_upgrade(tab)
        }))
}
