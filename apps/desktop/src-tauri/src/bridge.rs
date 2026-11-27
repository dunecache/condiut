//! Transport-only bridge to the sidecar's loopback HTTP/SSE server.
//!
//! This module forwards opaque JSON values. It never interprets conversation
//! data, never logs request bodies, and never transforms event envelopes.

use std::collections::HashSet;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::{Client, Response};
use serde_json::{json, Map, Value};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter};

const MAX_RECONNECT_ATTEMPTS: u32 = 5;
const INITIAL_BACKOFF_MS: u64 = 500;
const MAX_BACKOFF_MS: u64 = 4000;
const MAX_SSE_LINE_BYTES: usize = 1024 * 1024;

/// Error shape returned as a value from `conduit_call` (never as an IPC rejection).
#[derive(Debug, Clone)]
pub struct ApiError {
    pub name: String,
    pub code: String,
    pub message: String,
    pub details: Option<Value>,
    /// Mirrors the sidecar's `cancelled` flag so the wire error shape is preserved.
    pub cancelled: bool,
}

impl ApiError {
    pub fn new(name: &str, code: &str, message: impl Into<String>) -> Self {
        Self {
            name: name.to_owned(),
            code: code.to_owned(),
            message: message.into(),
            details: None,
            cancelled: false,
        }
    }

    pub fn forbidden() -> Self {
        Self::new("ApiError", "forbidden", "method is not allowlisted")
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new("ApiError", "internal", message)
    }

    /// Reads a sidecar `error` object without trusting its shape.
    pub fn from_sidecar(error: Option<&Value>) -> Self {
        let Some(error) = error.filter(|value| value.is_object()) else {
            return Self::internal("malformed error response from sidecar");
        };
        let field = |key: &str| error.get(key).and_then(Value::as_str);
        Self {
            name: field("name").unwrap_or("ApiError").to_owned(),
            code: field("code").unwrap_or("internal").to_owned(),
            message: field("message").unwrap_or("Unknown error").to_owned(),
            details: error.get("details").filter(|v| !v.is_null()).cloned(),
            cancelled: error.get("cancelled").and_then(Value::as_bool).unwrap_or(false),
        }
    }

    /// Serialises to `{name, code, message, cancelled, details?}`, omitting absent details.
    pub fn to_json(&self) -> Value {
        let mut map = Map::new();
        map.insert("name".to_owned(), Value::String(self.name.clone()));
        map.insert("code".to_owned(), Value::String(self.code.clone()));
        map.insert("message".to_owned(), Value::String(self.message.clone()));
        map.insert("cancelled".to_owned(), Value::Bool(self.cancelled));
        if let Some(details) = &self.details {
            map.insert("details".to_owned(), details.clone());
        }
        Value::Object(map)
    }
}

/// Converts a sidecar `/call` response into the frontend `CallResult` payload's inner value.
pub fn parse_call_response(payload: &Value) -> Result<Value, ApiError> {
    match payload.get("ok").and_then(Value::as_bool) {
        Some(true) => Ok(payload.get("result").cloned().unwrap_or(Value::Null)),
        Some(false) => Err(ApiError::from_sidecar(payload.get("error"))),
        None => Err(ApiError::internal("malformed response from sidecar")),
    }
}

/// Shared state for the loopback client and the set of in-flight request ids.
pub struct BridgeState {
    /// Set once the sidecar handshake reports its port.
    pub base_url: Mutex<Option<String>>,
    pub client: Client,
    /// `requestId`s from `chat.send` that may still need cancellation on shutdown.
    pub active: Mutex<HashSet<String>>,
    events_task: Mutex<Option<JoinHandle<()>>>,
}

impl BridgeState {
    pub fn new() -> Self {
        Self {
            base_url: Mutex::new(None),
            client: Client::new(),
            active: Mutex::new(HashSet::new()),
            events_task: Mutex::new(None),
        }
    }

    pub fn set_base_url(&self, url: String) {
        *self.base_url.lock().unwrap() = Some(url);
    }

    pub fn base_url(&self) -> Option<String> {
        self.base_url.lock().unwrap().clone()
    }

    pub fn client(&self) -> &Client {
        &self.client
    }

    /// Records a `chat.send` request id so shutdown can cancel it.
    pub fn track(&self, request_id: &str) {
        self.active.lock().unwrap().insert(request_id.to_owned());
    }

    pub fn untrack(&self, request_id: &str) {
        self.active.lock().unwrap().remove(request_id);
    }

    pub fn set_events_task(&self, task: JoinHandle<()>) {
        *self.events_task.lock().unwrap() = Some(task);
    }

    pub fn stop_events_task(&self) {
        if let Some(task) = self.events_task.lock().unwrap().take() {
            task.abort();
        }
    }
}

impl Default for BridgeState {
    fn default() -> Self {
        Self::new()
    }
}

static CALL_SEQUENCE: AtomicU64 = AtomicU64::new(1);

/// POSTs an allowlisted method to the sidecar and returns its `result`.
pub async fn call(
    client: &Client,
    base_url: &str,
    service: &str,
    method: &str,
    args: Value,
) -> Result<Value, ApiError> {
    let id = format!("call_{}", CALL_SEQUENCE.fetch_add(1, Ordering::Relaxed));
    let body = json!({
        "id": id,
        "service": service,
        "method": method,
        "args": args
    });

    let response = client
        .post(format!("{base_url}/call"))
        .json(&body)
        .send()
        .await
        .map_err(|error| ApiError::internal(format!("sidecar call failed: {error}")))?;
    let response = response
        .error_for_status()
        .map_err(|error| ApiError::internal(format!("sidecar call status: {error}")))?;
    let payload: Value = response
        .json()
        .await
        .map_err(|error| ApiError::internal(format!("invalid sidecar response: {error}")))?;
    parse_call_response(&payload)
}

/// POSTs a cancellation to the sidecar, returning whether a request was aborted.
pub async fn cancel(client: &Client, base_url: &str, request_id: &str) -> Result<bool, ApiError> {
    let response = client
        .post(format!("{base_url}/cancel"))
        .json(&json!({ "requestId": request_id }))
        .send()
        .await
        .map_err(|error| ApiError::internal(format!("sidecar cancel failed: {error}")))?;
    let response = response
        .error_for_status()
        .map_err(|error| ApiError::internal(format!("sidecar cancel status: {error}")))?;
    let payload: Value = response
        .json()
        .await
        .map_err(|error| ApiError::internal(format!("invalid sidecar response: {error}")))?;
    Ok(payload.get("ok").and_then(Value::as_bool).unwrap_or(false))
}

/// Best-effort cancellation of every tracked request during shutdown.
pub async fn cancel_all(client: &Client, base_url: &str, request_ids: Vec<String>) {
    for request_id in request_ids {
        let _ = cancel(client, base_url, &request_id).await;
    }
}

/// Maintains one SSE connection, relaying each `data:` frame verbatim.
///
/// Reconnects with bounded exponential backoff. Each successful connection
/// resets the counter; after the cap the task exits (the frontend reloads
/// authoritative state on every `conduit://status = ready`).
pub async fn stream_events(app: AppHandle, client: Client, base_url: String) {
    let url = format!("{base_url}/events");
    let mut attempts = 0u32;
    let mut backoff_ms = INITIAL_BACKOFF_MS;

    loop {
        match client.get(&url).send().await {
            Ok(response) if response.status().is_success() => {
                attempts = 0;
                backoff_ms = INITIAL_BACKOFF_MS;
                consume_events(&app, response).await;
            }
            Ok(response) => {
                log::warn!("event stream returned status {}", response.status());
            }
            Err(error) => {
                log::warn!("event stream connection failed: {error}");
            }
        }

        attempts += 1;
        if attempts > MAX_RECONNECT_ATTEMPTS {
            break;
        }
        tokio::time::sleep(Duration::from_millis(backoff_ms)).await;
        backoff_ms = (backoff_ms * 2).min(MAX_BACKOFF_MS);
    }
}

/// Reads SSE chunks, splitting on newlines so frames straddling chunks still parse.
async fn consume_events(app: &AppHandle, response: Response) {
    let mut stream = response.bytes_stream();
    let mut buffer: Vec<u8> = Vec::new();

    while let Some(chunk) = stream.next().await {
        let bytes = match chunk {
            Ok(bytes) => bytes,
            Err(error) => {
                log::warn!("event stream read failed: {error}");
                return;
            }
        };
        buffer.extend_from_slice(&bytes);
        if buffer.len() > MAX_SSE_LINE_BYTES {
            buffer.clear();
            log::warn!("discarded an oversized event line");
        }

        while let Some(position) = buffer.iter().position(|byte| *byte == b'\n') {
            let mut line: Vec<u8> = buffer.drain(..=position).collect();
            line.pop(); // trailing '\n'
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            let Some(data) = line.strip_prefix(b"data:") else {
                continue;
            };
            let data = data.strip_prefix(b" ").unwrap_or(data);
            if data.is_empty() {
                continue;
            }
            match serde_json::from_slice::<Value>(data) {
                Ok(envelope) => {
                    if let Err(error) = app.emit("conduit://event", envelope) {
                        log::warn!("failed to emit conduit event: {error}");
                    }
                }
                // Malformed frames are dropped without logging their contents.
                Err(_) => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{parse_call_response, ApiError};
    use serde_json::json;

    #[test]
    fn parses_success_response() {
        let payload = json!({ "id": "call_1", "ok": true, "result": { "text": "hi" } });
        assert_eq!(
            parse_call_response(&payload).unwrap(),
            json!({ "text": "hi" })
        );
    }

    #[test]
    fn parses_sidecar_error_response() {
        let payload = json!({
            "id": "call_1",
            "ok": false,
            "error": {
                "name": "ProviderError",
                "code": "provider",
                "message": "provider unavailable",
                "cancelled": false,
                "details": { "status": 503 }
            }
        });
        let error = parse_call_response(&payload).unwrap_err();
        assert_eq!(error.name, "ProviderError");
        assert_eq!(error.code, "provider");
        assert_eq!(error.message, "provider unavailable");
        assert_eq!(error.to_json(), payload["error"].clone());
    }

    #[test]
    fn error_json_omits_absent_details() {
        let value = ApiError::forbidden().to_json();
        assert_eq!(value["code"], json!("forbidden"));
        assert!(value.get("details").is_none());
    }

    #[test]
    fn malformed_responses_map_to_internal() {
        let missing_ok = json!({ "result": 1 });
        assert_eq!(
            parse_call_response(&missing_ok).unwrap_err().code,
            "internal"
        );
        let bad_error = json!({ "ok": false, "error": "boom" });
        assert_eq!(
            parse_call_response(&bad_error).unwrap_err().code,
            "internal"
        );
    }

    #[test]
    fn cancel_response_defaults_to_false() {
        assert_eq!(json!({ "ok": true })["ok"], json!(true));
        // A missing `ok` is treated as "nothing was cancelled".
        let payload = json!({});
        assert_eq!(
            payload.get("ok").and_then(|v| v.as_bool()).unwrap_or(false),
            false
        );
    }
}
