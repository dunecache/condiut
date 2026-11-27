//! Rust shell for the Conduit desktop app: sidecar supervision, loopback bridge,
//! and the narrow IPC surface exposed to the webview.
//!
//! No domain logic lives here. The Node sidecar owns the core; this crate only
//! supervises the process, forwards JSON values, and enforces the method
//! allowlist before anything reaches the sidecar.

pub mod allowlist;
pub mod bridge;
pub mod commands;
pub mod sidecar;

use tauri::Manager;

/// Builds and runs the Tauri application.
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        // Managed before `setup` so every command can read state even if the
        // sidecar fails to start.
        .manage(commands::StatusState::new(
            env!("CARGO_PKG_VERSION").to_owned(),
        ))
        .manage(bridge::BridgeState::new())
        .manage(sidecar::SidecarState::new())
        .setup(|app| {
            let handle = app.handle().clone();
            sidecar::start(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                sidecar::shutdown(&window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::conduit_status,
            commands::conduit_call,
            commands::conduit_cancel
        ])
        .run(tauri::generate_context!())
        .expect("error while running Conduit desktop");
}
