//! The only Tauri IPC surface exposed to the webview.
//!
//! Commands return `serde_json::Value` maps so `invoke` always resolves with a
//! value (errors are values, never rejected promises). Arguments and request
//! bodies are never logged.

use std::sync::Mutex;

use serde::Serialize;
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::allowlist;
use crate::bridge::{self, ApiError, BridgeState};

/// Lifecycle states. Lowercase serialisation matches the frontend contract.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum StatusKind {
    Starting,
    Ready,
    Error,
    Closing,
}

#[derive(Debug, Clone)]
pub struct Status {
    pub state: StatusKind,
    pub version: String,
    pub data_dir: Option<String>,
}

/// Managed status snapshot; readable even when the sidecar failed to start.
pub struct StatusState(Mutex<Status>);

impl StatusState {
    pub fn new(version: String) -> Self {
        Self(Mutex::new(Status {
            state: StatusKind::Starting,
            version,
            data_dir: None,
        }))
    }

    pub fn set_state(&self, state: StatusKind) {
        self.0.lock().unwrap().state = state;
    }

    pub fn set_data_dir(&self, data_dir: String) {
        self.0.lock().unwrap().data_dir = Some(data_dir);
    }

    pub fn snapshot(&self) -> Status {
        self.0.lock().unwrap().clone()
    }
}

/// Updates managed status and emits the lifecycle event to the frontend.
pub fn set_status(app: &AppHandle, state: StatusKind, message: &str) {
    app.state::<StatusState>().set_state(state);
    let _ = app.emit(
        "conduit://status",
        json!({ "state": state, "message": message }),
    );
}

pub fn set_data_dir(app: &AppHandle, data_dir: String) {
    app.state::<StatusState>().set_data_dir(data_dir);
}

fn status_value(status: &Status) -> Value {
    let mut map = Map::new();
    map.insert("state".to_owned(), json!(status.state));
    map.insert("version".to_owned(), json!(status.version));
    if let Some(data_dir) = &status.data_dir {
        map.insert("dataDir".to_owned(), json!(data_dir));
    }
    Value::Object(map)
}

fn error_value(error: &ApiError) -> Value {
    json!({ "ok": false, "error": error.to_json() })
}

/// `{ state: 'starting'|'ready'|'error', version, dataDir? }`
#[tauri::command]
pub async fn conduit_status(status: State<'_, StatusState>) -> Result<Value, String> {
    // Errors are encoded in the value so `invoke` never rejects for expected failures.
    Ok(status_value(&status.snapshot()))
}

/// Forwards an allowlisted service method to the sidecar, returning a `CallResult`.
#[tauri::command]
pub async fn conduit_call(
    service: String,
    method: String,
    args: Value,
    bridge: State<'_, BridgeState>,
) -> Result<Value, String> {
    if !allowlist::is_allowed(&service, &method) {
        return Ok(error_value(&ApiError::forbidden()));
    }
    if !args.is_object() {
        return Ok(error_value(&ApiError::new(
            "ApiError",
            "validation",
            "args must be an object",
        )));
    }
    let Some(base_url) = bridge.base_url() else {
        return Ok(error_value(&ApiError::internal("sidecar is not ready")));
    };

    let request_id = if service == "chat" && method == "send" {
        args.get("requestId")
            .and_then(Value::as_str)
            .map(str::to_owned)
    } else {
        None
    };
    if let Some(id) = &request_id {
        bridge.track(id);
    }

    let result = bridge::call(bridge.client(), &base_url, &service, &method, args).await;

    // `chat.send` resolves only when the stream is terminal; a cancel may also
    // have removed the id already. Either way it is safe to untrack here.
    if let Some(id) = &request_id {
        bridge.untrack(id);
    }
    Ok(match result {
        Ok(value) => json!({ "ok": true, "result": value }),
        Err(error) => error_value(&error),
    })
}

/// Cancels an in-flight request by its client-minted id.
#[tauri::command]
pub async fn conduit_cancel(
    request_id: String,
    bridge: State<'_, BridgeState>,
) -> Result<Value, String> {
    if request_id.is_empty() {
        return Ok(json!({ "ok": false }));
    }
    let Some(base_url) = bridge.base_url() else {
        return Ok(json!({ "ok": false }));
    };
    Ok(match bridge::cancel(bridge.client(), &base_url, &request_id).await {
        Ok(ok) => {
            if ok {
                bridge.untrack(&request_id);
            }
            json!({ "ok": ok })
        }
        Err(_) => json!({ "ok": false }),
    })
}

#[cfg(test)]
mod tests {
    use super::{error_value, status_value, Status, StatusKind};
    use crate::bridge::ApiError;
    use serde_json::json;

    #[test]
    fn status_omits_missing_data_dir() {
        let status = Status {
            state: StatusKind::Ready,
            version: "0.1.0".to_owned(),
            data_dir: None,
        };
        let value = status_value(&status);
        assert_eq!(value["state"], json!("ready"));
        assert_eq!(value["version"], json!("0.1.0"));
        assert!(value.get("dataDir").is_none());
    }

    #[test]
    fn status_includes_data_dir() {
        let status = Status {
            state: StatusKind::Error,
            version: "0.1.0".to_owned(),
            data_dir: Some("/tmp/conduit".to_owned()),
        };
        assert_eq!(status_value(&status)["dataDir"], json!("/tmp/conduit"));
    }

    #[test]
    fn forbidden_call_result_shape() {
        let value = error_value(&ApiError::forbidden());
        assert_eq!(value["ok"], json!(false));
        assert_eq!(value["error"]["code"], json!("forbidden"));
        assert_eq!(value["error"]["name"], json!("ApiError"));
        assert!(value["error"].get("details").is_none());
    }
}
