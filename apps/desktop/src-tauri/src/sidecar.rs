//! Sidecar lifecycle: spawn the bundled Node core, parse its ready handshake,
//! supervise stdout/stderr, and shut it down cleanly.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Manager};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

use crate::bridge::{self, BridgeState};
use crate::commands::{self, StatusKind};

const READY_PREFIX: &str = "CONDUIT_READY ";

/// Managed state holding the child handle so shutdown can kill and reap it.
pub struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    shutting_down: AtomicBool,
}

impl SidecarState {
    pub fn new() -> Self {
        Self {
            child: Mutex::new(None),
            shutting_down: AtomicBool::new(false),
        }
    }

    pub fn begin_shutdown(&self) {
        self.shutting_down.store(true, Ordering::SeqCst);
    }

    pub fn is_shutting_down(&self) -> bool {
        self.shutting_down.load(Ordering::SeqCst)
    }

    pub fn set_child(&self, child: CommandChild) {
        *self.child.lock().unwrap() = Some(child);
    }

    /// `CommandChild::kill` consumes the child and waits for exit.
    pub fn kill(&self) {
        let child = { self.child.lock().unwrap().take() };
        if let Some(child) = child {
            if let Err(error) = child.kill() {
                log::warn!("failed to stop sidecar: {error}");
            }
        }
    }
}

impl Default for SidecarState {
    fn default() -> Self {
        Self::new()
    }
}

/// Parses the exact one-line handshake `CONDUIT_READY <port>`.
pub fn parse_ready_line(line: &str) -> Option<u16> {
    let port = line
        .strip_prefix(READY_PREFIX)?
        .trim()
        .parse::<u16>()
        .ok()?;
    (port > 0).then_some(port)
}

/// Forward sidecar lifecycle lines to the logger with conservative redaction.
/// Command args and request bodies are never logged.
fn redacted(line: &str) -> String {
    let lower = line.to_ascii_lowercase();
    if ["args", "prompt", "secret", "token", "password", "api_key"]
        .iter()
        .any(|needle| lower.contains(needle))
    {
        return "<redacted>".to_owned();
    }
    line.trim().chars().take(160).collect()
}

fn fail(app: &AppHandle, message: String) {
    log::error!("sidecar: {message}");
    commands::set_status(app, StatusKind::Error, &message);
}

/// Starts the sidecar asynchronously from Tauri's `setup` hook.
pub fn start(app: AppHandle) {
    let data_dir: PathBuf = match app.path().app_data_dir() {
        Ok(path) => path,
        Err(error) => {
            fail(&app, format!("cannot resolve data directory: {error}"));
            return;
        }
    };
    if let Err(error) = std::fs::create_dir_all(&data_dir) {
        fail(&app, format!("cannot create data directory: {error}"));
        return;
    }

    let data_dir_string = data_dir.to_string_lossy().into_owned();
    commands::set_data_dir(&app, data_dir_string.clone());
    commands::set_status(&app, StatusKind::Starting, "starting sidecar");

    tauri::async_runtime::spawn(async move {
        spawn_and_watch(app, data_dir_string).await;
    });
}

async fn spawn_and_watch(app: AppHandle, data_dir: String) {
    let command = match app.shell().sidecar("conduit-core") {
        Ok(command) => command
            .args(["--data-dir", data_dir.as_str()])
            .env("CONDUIT_DATA_DIR", &data_dir)
            .kill_on_drop(true),
        Err(error) => {
            fail(&app, format!("cannot configure sidecar: {error}"));
            return;
        }
    };

    let (mut rx, child) = match command.spawn() {
        Ok(handles) => handles,
        Err(error) => {
            fail(&app, format!("cannot spawn sidecar: {error}"));
            return;
        }
    };
    {
        app.state::<SidecarState>().set_child(child);
    }

    // Wait for the single readiness line; never log arbitrary stdout verbatim.
    let port = loop {
        match rx.recv().await {
            Some(CommandEvent::Stdout(bytes)) => {
                let line = String::from_utf8_lossy(&bytes);
                if let Some(port) = parse_ready_line(line.trim()) {
                    break Some(port);
                }
                log::info!("sidecar stdout: {}", redacted(&line));
            }
            Some(CommandEvent::Stderr(bytes)) => {
                log::warn!(
                    "sidecar stderr: {}",
                    redacted(&String::from_utf8_lossy(&bytes))
                );
            }
            Some(CommandEvent::Error(error)) => {
                fail(&app, format!("sidecar error: {error}"));
                break None;
            }
            Some(CommandEvent::Terminated(_)) | None => {
                fail(&app, "sidecar exited before reporting readiness".to_owned());
                break None;
            }
            // `CommandEvent` is non_exhaustive.
            Some(_) => {
                log::warn!("ignoring unexpected sidecar event");
            }
        }
    };

    let Some(port) = port else {
        let sidecar = app.state::<SidecarState>();
        sidecar.kill();
        return;
    };

    let base_url = format!("http://127.0.0.1:{port}");
    let (client, app_for_events) = {
        let bridge = app.state::<BridgeState>();
        bridge.set_base_url(base_url.clone());
        (bridge.client().clone(), app.clone())
    };
    commands::set_status(&app, StatusKind::Ready, "sidecar ready");

    let events_task: JoinHandle<()> =
        tauri::async_runtime::spawn(bridge::stream_events(app_for_events, client, base_url));
    app.state::<BridgeState>().set_events_task(events_task);

    // Keep draining the shell plugin channel so the sidecar never blocks on a
    // full stdout/stderr pipe, and surface unexpected exits as an error state.
    while let Some(event) = rx.recv().await {
        match event {
            CommandEvent::Stdout(bytes) => {
                log::info!(
                    "sidecar stdout: {}",
                    redacted(&String::from_utf8_lossy(&bytes))
                );
            }
            CommandEvent::Stderr(bytes) => {
                log::warn!(
                    "sidecar stderr: {}",
                    redacted(&String::from_utf8_lossy(&bytes))
                );
            }
            CommandEvent::Error(error) => {
                log::warn!("sidecar stream error: {error}");
            }
            CommandEvent::Terminated(_) => {
                if !app.state::<SidecarState>().is_shutting_down() {
                    commands::set_status(&app, StatusKind::Error, "sidecar exited unexpectedly");
                }
                break;
            }
            // `CommandEvent` is non_exhaustive.
            _ => {}
        }
    }
}

/// Closing path: signal the frontend, stop the event relay, cancel in-flight
/// requests, then kill and reap the sidecar.
pub fn shutdown(app: &AppHandle) {
    {
        let sidecar = app.state::<SidecarState>();
        if sidecar.is_shutting_down() {
            return;
        }
        sidecar.begin_shutdown();
    }
    commands::set_status(app, StatusKind::Closing, "closing");

    let request_ids: Vec<String> = {
        let bridge = app.state::<BridgeState>();
        bridge.stop_events_task();
        let ids: Vec<String> = bridge.active.lock().unwrap().drain().collect();
        ids
    };
    let connection = {
        let bridge = app.state::<BridgeState>();
        bridge
            .base_url()
            .map(|base_url| (bridge.client().clone(), base_url))
    };
    if let Some((client, base_url)) = connection {
        tauri::async_runtime::block_on(bridge::cancel_all(&client, &base_url, request_ids));
    }

    let sidecar = app.state::<SidecarState>();
    sidecar.kill();
}

#[cfg(test)]
mod tests {
    use super::{parse_ready_line, redacted};

    #[test]
    fn parses_ready_line_exactly() {
        assert_eq!(parse_ready_line("CONDUIT_READY 41234"), Some(41234));
        assert_eq!(parse_ready_line("CONDUIT_READY 1\n"), Some(1));
        assert_eq!(parse_ready_line("CONDUIT_READY 65535\r\n"), Some(65535));
    }

    #[test]
    fn rejects_invalid_ready_lines() {
        assert_eq!(parse_ready_line("CONDUIT_READY"), None);
        assert_eq!(parse_ready_line("CONDUIT_READY "), None);
        assert_eq!(parse_ready_line("CONDUIT_READY 0"), None);
        assert_eq!(parse_ready_line("CONDUIT_READY 65536"), None);
        assert_eq!(parse_ready_line("CONDUIT_READY -1"), None);
        assert_eq!(parse_ready_line("CONDUIT_READY abc"), None);
        assert_eq!(parse_ready_line("ready 41234"), None);
        assert_eq!(parse_ready_line(" CONDUIT_READY 41234"), None);
        assert_eq!(parse_ready_line("CONDUIT_READY 41234 extra"), None);
    }

    #[test]
    fn redacts_sensitive_sidecar_lines() {
        assert_eq!(redacted("CONDUIT_READY 1234"), "CONDUIT_READY 1234");
        assert_eq!(redacted("call args: {\"prompt\":\"hi\"}"), "<redacted>");
        assert_eq!(redacted("token=abc"), "<redacted>");
    }
}
