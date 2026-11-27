//! Security boundary for the desktop IPC surface.
//!
//! Only the additive MVP chat/session/connection methods may cross from the
//! webview into the core. Everything else — tools, agents, MCP, approvals,
//! delegation, teams, workspaces — is rejected before any HTTP call is made.

/// Static allowlist: service name → allowed methods.
const ALLOWED_METHODS: &[(&str, &[&str])] = &[
    (
        "sessions",
        &["list", "get", "create", "rename", "remove", "history"],
    ),
    ("chat", &["send", "cancel"]),
    ("providers", &["list", "get", "create", "testConnection"]),
    ("definitions", &["list", "create"]),
    ("secrets", &["put"]),
];

/// Returns true only for an explicit `service.method` pair in the MVP allowlist.
pub fn is_allowed(service: &str, method: &str) -> bool {
    ALLOWED_METHODS
        .iter()
        .any(|(allowed_service, methods)| *allowed_service == service && methods.contains(&method))
}

#[cfg(test)]
mod tests {
    use super::is_allowed;

    #[test]
    fn allows_every_mvp_method() {
        let allowed = [
            ("sessions", "list"),
            ("sessions", "get"),
            ("sessions", "create"),
            ("sessions", "rename"),
            ("sessions", "remove"),
            ("sessions", "history"),
            ("chat", "send"),
            ("chat", "cancel"),
            ("providers", "list"),
            ("providers", "get"),
            ("providers", "create"),
            ("providers", "testConnection"),
            ("definitions", "list"),
            ("definitions", "create"),
            ("secrets", "put"),
        ];
        for (service, method) in allowed {
            assert!(
                is_allowed(service, method),
                "{service}.{method} must be allowlisted"
            );
        }
    }

    #[test]
    fn rejects_non_mvp_surface() {
        let forbidden = [
            ("tools", "list"),
            ("tools", "execute"),
            ("mcp", "call"),
            ("approvals", "execute"),
            ("agents", "list"),
            ("teams", "create"),
            ("workspaces", "list"),
            ("artifacts", "get"),
            ("usage", "list"),
            ("secrets", "list"),
            ("chat", "sendRaw"),
            ("sessions", "removeAll"),
            ("providers", "testconnection"),
            ("", "list"),
            ("definitions", ""),
        ];
        for (service, method) in forbidden {
            assert!(
                !is_allowed(service, method),
                "{service}.{method} must be forbidden"
            );
        }
    }

    #[test]
    fn is_case_sensitive_and_exact() {
        assert!(!is_allowed("CHAT", "send"));
        assert!(!is_allowed("chat", "Send"));
        assert!(!is_allowed("chat ", "send"));
        assert!(!is_allowed("chat", "send "));
    }
}
