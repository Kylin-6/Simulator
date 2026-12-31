use super::*;
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};

// A private stdin pipe ties the dedicated host to the menu process, including
// abnormal shutdowns. Only announce a port after this child has bound it.
pub(super) async fn host(mut command: Command) -> Response {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let Ok(mut child) = command.arg("--desktop")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let (ready, receive) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let pipe = child.stdin.take();
        let mut output = BufReader::new(child.stdout.take().unwrap());
        let mut line = String::new();
        if output.read_line(&mut line).is_ok()
            && line.trim_end() == "Host http://127.0.0.1:62717/"
            && ready.send(()).is_ok()
        {
            let _ = std::io::copy(&mut output, &mut std::io::sink());
            let _ = child.wait();
            announce("closed", 62717);
        } else {
            drop(pipe);
            let _ = child.wait();
        }
    });
    if let Ok(Ok(())) = tokio::time::timeout(Duration::from_secs(10), receive).await {
        announce("host", 62717);
        Json(json!({"ok": true, "port": 62717})).into_response()
    } else {
        StatusCode::SERVICE_UNAVAILABLE.into_response()
    }
}
