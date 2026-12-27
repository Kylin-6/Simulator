//! Merge the read-only Python-era journal with native replay records.
//! Never expose stored paths or let a database entry select an arbitrary file.
use super::*;
use rusqlite::{Connection, OpenFlags};
use std::path::{Path as FsPath, PathBuf};

struct Entry {
    record: V,
    replay: Option<PathBuf>,
    video: Option<PathBuf>,
}

fn legacy_file(
    root: &FsPath,
    folder: &str,
    stored: Option<String>,
    extension: &str,
) -> Option<PathBuf> {
    let stored = PathBuf::from(stored?);
    let dir = root.join(folder).canonicalize().ok()?;
    if dir.parent() != Some(root) || stored.extension()? != extension {
        return None;
    }
    // Moved installations retain absolute paths from the old computer.
    let file = dir.join(stored.file_name()?).canonicalize().ok()?;
    (file.parent() == Some(dir.as_path()) && file.is_file()).then_some(file)
}

fn old_id(id: &str) -> bool {
    id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

fn legacy(id: Option<&str>) -> rusqlite::Result<Vec<Entry>> {
    let root = FsPath::new(&*ARCHIVE).parent().unwrap().join("cup-data");
    let db = root.join("arena.sqlite3");
    if !db.is_file() {
        return Ok(vec![]);
    }
    let Ok(root) = root.canonicalize() else {
        return Ok(vec![]);
    };
    let db = Connection::open_with_flags(
        db,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    db.busy_timeout(Duration::from_millis(500))?;
    let mut query=db.prepare("SELECT *,unixepoch(created_at,'subsec') AS created FROM matches WHERE ?1 IS NULL OR id=?1 ORDER BY created_at DESC")?;
    let mut rows = query.query([id])?;
    let mut out = vec![];
    while let Some(row) = rows.next()? {
        let Ok(key) = row.get::<_, String>("id") else {
            continue;
        };
        if !old_id(&key) {
            continue;
        }
        let text = |k: &str| row.get::<_, String>(k).ok();
        let parse = |k: &str| text(k).and_then(|s| serde_json::from_str::<V>(&s).ok());
        let Some(metadata) = parse("metadata") else {
            continue;
        };
        if !SIDES
            .iter()
            .all(|t| metadata["teams"][*t]["version"].is_string())
        {
            continue;
        }
        let replay = legacy_file(&root, "replays", text("replay_path"), "json");
        let video = legacy_file(&root, "videos", text("video_path"), "mp4");
        let size = |p: &Option<PathBuf>| {
            p.as_ref()
                .and_then(|p| fs::metadata(p).ok())
                .map_or(0, |m| m.len())
        };
        let record = json!({"id":key,"read_only":true,"created_at":text("created_at"),"created":row.get::<_,f64>("created").unwrap_or_default(),
            "metadata":metadata,"result":parse("result"),"status":text("status"),"error":text("error"),
            "video_status":text("video_status"),"video_error":text("video_error"),
            "has_replay":replay.is_some(),"replay_bytes":size(&replay),"has_video":video.is_some(),"video_bytes":size(&video)});
        out.push(Entry {
            record,
            replay,
            video,
        });
    }
    Ok(out)
}

fn native(id: &str) -> Option<V> {
    if !safe(id) {
        return None;
    }
    let data = fs::read(format!("{}/{id}.record", *ARCHIVE)).ok()?;
    let mut value: V = serde_json::from_slice(&data).ok()?;
    if value["id"] != id {
        return None;
    }
    let bytes = fs::metadata(format!("{}/{id}.json", *ARCHIVE))
        .ok()
        .filter(|m| m.is_file())
        .map(|m| m.len());
    value["has_replay"] = json!(bytes.is_some());
    value["replay_bytes"] = json!(bytes.unwrap_or_default());
    Some(value)
}
pub async fn list(only_replays: bool) -> Response {
    let result = tokio::task::spawn_blocking(move || {
        let mut rows = fs::read_dir(&*ARCHIVE)
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|e| e == "record"))
            .filter_map(|p| native(p.file_stem()?.to_str()?))
            .collect::<Vec<_>>();
        match legacy(None) {
            Ok(entries) => rows.extend(entries.into_iter().map(|e| e.record)),
            Err(err) => eprintln!("Cannot read previous match journal: {err}"),
        }
        if only_replays {
            rows.retain(|v| v["has_replay"] == true)
        }
        let time = |v: &V| v["created"].as_f64().unwrap_or_default();
        rows.sort_by(|a, b| time(b).total_cmp(&time(a)));
        rows
    })
    .await;
    match result {
        Ok(rows) => Json(rows).into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}
pub async fn detail(State(a): State<Shared>, Path(id): Path<String>) -> Response {
    if !a.lan {
        let row = tokio::task::spawn_blocking(move || {
            if old_id(&id) {
                legacy(Some(&id)).ok()?.pop().map(|e| e.record)
            } else {
                native(&id)
            }
        })
        .await;
        if let Ok(Some(v)) = row {
            return Json(v).into_response();
        }
    }
    StatusCode::NOT_FOUND.into_response()
}
pub async fn media(id: String, video: bool, req: axum::extract::Request) -> Response {
    if old_id(&id) {
        let entry = tokio::task::spawn_blocking(move || legacy(Some(&id)).ok()?.pop()).await;
        if let Ok(Some(e)) = entry {
            if let Some(p) = if video { e.video } else { e.replay } {
                if let Ok(response) = tower_http::services::ServeFile::new(p).try_call(req).await {
                    return response.into_response();
                }
            }
        }
    }
    StatusCode::NOT_FOUND.into_response()
}
pub async fn video(
    State(a): State<Shared>,
    Path(id): Path<String>,
    req: axum::extract::Request,
) -> Response {
    if a.lan {
        return StatusCode::NOT_FOUND.into_response();
    }
    media(id, true, req).await
}
