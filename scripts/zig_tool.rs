// Rust's GNU target looks for dlltool by name. cc-rs also expects a
// single executable for CC and AR. Run the corresponding Zig subcommand.
use std::env;
use std::process::{Command, ExitCode};

fn main() -> std::io::Result<ExitCode> {
    let path = env::current_exe()?;
    let tool = path.file_stem().unwrap();
    let mut cmd = Command::new(env::var_os("ARTINX_ZIG").expect("Zig executable"));
    cmd.arg(tool);
    if tool == "cc" {
        cmd.args(["-target", "x86_64-windows-gnu"]);
    }
    let status = cmd
        .args(env::args_os().skip(1).filter(|a| a != "--target=x86_64-pc-windows-gnu"))
        .status()?;
    Ok(if status.success() { ExitCode::SUCCESS } else { ExitCode::FAILURE })
}
