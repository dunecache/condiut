# RISKS.md — Conduit Desktop MVP

> Risk register for the planning phase. Likelihood/impact are planning estimates, not measurements.
> Each mitigation has a concrete verification step. Related: [ARCHITECTURE.md](./ARCHITECTURE.md),
> [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md).

## 1. Technical risks

| ID | Risk | L / I | Mitigation | Verify |
|---|---|---|---|---|
| T1 | `node:sqlite` requires Node ≥ 24; a packaged sidecar on a host without it fails at boot. | M / H | Require Node ≥ 24 on PATH (single esbuild-bundled sidecar; no bundled/pinned runtime) and document the host prerequisite; fail fast with a clear `conduit://status error` if `node:sqlite` cannot load. | Boot packaged deb/AppImage on a clean machine with Node ≥ 24 on PATH and read `/health`. |
| T2 | Ephemeral-port handshake fails or the port is taken between bind and connect. | L / M | Bind `127.0.0.1:0`, keep the listening socket open, parse one `CONDUIT_READY <port>` stdout line; Rust retries a bounded number of times. | Sidecar integration test + Rust unit test for the parser. |
| T3 | SSE disconnect drops stream events mid-response. | M / M | Rust reconnects with backoff; frontend reloads authoritative `sessions.history` on every `ready` status; store deduplicates by envelope `id`. | Kill/restart the SSE connection in an integration test; assert history unchanged and no duplicate rows. |
| T4 | Per-token React re-renders make chat feel slow. | M / M | Port the TUI's external store + ~30 fps flush and memoised rows; cap in-memory rows. | Render-count test asserting one notification per flush (pattern at `apps/tui/src/store/store.ts:374-391`). |
| T5 | Session hard-delete collides with FK constraints (`messages`/`runs` → `sessions`, no cascade). | H / M | Soft delete via existing `SessionManager.close()` + filter closed rows in the API surface; do not issue a migration in MVP. | Unit test delete → list → restart. |
| T6 | API contract changes break the frozen contract / TUI. | M / H | Additive-only changes; document in `docs/ARCHITECTURE.md` §5; keep `stream.*` payloads unchanged; run existing TUI tests. | `pnpm verify` including all TUI tests. |
| T7 | Retry duplicates the user message or loses context. | M / M | `chat.send` accepts optional `userMessageId` from `chat.request.started` and reuses it; no optimistic client inserts. | Core unit test asserting exactly one user message after retry. |
| T8 | Untrusted Markdown/code executes or phones home. | L / H | `react-markdown` defaults (no `rehype-raw`, no `dangerouslySetInnerHTML`, sanitised URLs), local assets only, inert code blocks. | Component test with raw HTML + `javascript:` URL in a fixture response. |
| T9 | App close leaves an orphaned Node sidecar or in-flight stream. | M / M | Rust close path cancels all active request ids, kills and awaits the sidecar with a timeout; core `close()` disposes the bus. | Process-tree check in a scripted launch/close smoke test. |
| T10 | Startup feels slow while the core boots. | M / L | Paint window immediately with loading state; boot sidecar concurrently; measure warm/cold startup before setting an SLA. | Timing log in dev build; no hard gate until measured. |

## 2. Integration risks

| ID | Risk | L / I | Mitigation | Verify |
|---|---|---|---|---|
| I1 | A new workspace package fails the hardcoded boundary check. | H / M | Register `@conduit/desktop` in `scripts/boundary-check.mjs` and its tests in D0; keep the sidecar inside the desktop package. | `pnpm boundary:check`. |
| I2 | The sidecar accidentally exposes tools / approvals / delegation. | M / H | Allowlist enforced **twice** (Rust + sidecar); generic `conduit_call` rejects unknown methods; no agent services in the UI. | AC-13 automated test. |
| I3 | Bridge duplicates domain logic and drifts from core. | M / H | Bridge only translates HTTP↔`ConduitApi`; all orchestration in `ChatService` in core; code review checklist. | Architecture review at D3/D4 gate. |
| I4 | The TUI's chat uses `approvals.execute` while desktop uses `chat.send`; behaviour diverges. | M / M | Document the intentional split; keep both on the same providers/events; V2 can converge on the agent path explicitly. | Compare fixture outputs in integration tests. |
| I5 | Existing uncommitted working-tree changes are disturbed. | H / M | Work in a dedicated worktree/branch; do not touch the TUI files listed in `git status` at planning time; land D0 docs first. | `git status` before/after each milestone. |
| I6 | Provider connection setup cannot store an API key through the API. | H / H | Add `secrets.put` returning only `cred_…` (gap G4); never expose `vault` itself. | AC-10 redaction test. |

## 3. Linux compatibility risks

| ID | Risk | L / I | Mitigation | Verify |
|---|---|---|---|---|
| L1 | WebKitGTK 4.1 missing or mismatched across distros → webview will not start. | H / H | Declare prereqs for build and runtime; target Ubuntu/Debian 24.04 + GNOME first; document supported set explicitly rather than claiming all DEs. | Launch deb on a clean Ubuntu 24.04 container/VM with XWayland. |
| L2 | Wayland vs X11 behaviour (clipboard, focus, window sizing). | M / M | Initial support: X11 and Wayland via XWayland; test clipboard copy in both; no custom titlebar. | Manual checklist in M9 brief. |
| L3 | AppImage cannot bundle WebKitGTK → runs only on compatible hosts. | M / M | Ship deb as the primary path; AppImage as convenience with documented host requirements. | Packaging smoke on two distro versions. |
| L4 | Native keyring absent in some environments. | M / L | Reuse existing encrypted-file vault (ADR-008) — already independent of OS keychain. | Vault restart test. |
| L5 | Different font/DPI scaling breaks the 1024×640 layout. | M / M | CSS-relative units, no absolute pixel heights for transcript, responsive sidebar breakpoint. | Layout tests at two widths; manual DPI spot check. |

## 4. Security risks

| ID | Risk | L / I | Mitigation | Verify |
|---|---|---|---|---|
| S1 | API key leaks through IPC logs, events, DB or UI. | M / H | `secrets.put` returns only ref; Rust/bridge must not log args or bodies; existing redaction stays at event boundary; no secret in persisted rows. | Grep tests over full payload dumps for the secret literal (AC-10). |
| S2 | Webview granted fs/shell/network powers it does not need. | M / H | Capabilities: `core:default` + minimal event/window only; no `fs:*`, `shell:*`, `http:*` for the frontend; HTTP stays inside Rust. | Capability file review + Tauri permission test. |
| S3 | Loopback HTTP reachable by other local users/processes. | L / M | Bind 127.0.0.1 only, ephemeral port, no auth token in MVP, documented; revisit before any wider listener. | `ss -ltnp` during smoke test shows loopback scope. |
| S4 | Assistant content renders as HTML or loads remote resources. | L / H | No `rehype-raw`, no `dangerouslySetInnerHTML`, URL sanitisation, local highlight theme, CSP kept strict. | Component security test (T8). |
| S5 | Secret-bearing command arguments appear in crash reports/devtools. | L / M | Strip args from any Rust error/log path; never echo `secrets.put` input; dev builds only during development. | Code review + log assertion test. |
| S6 | Accidental agent execution from a future UI change. | M / H | Allowlist is the single gate; adding `approvals.execute` requires an explicit D0-style review and an ADR. | AC-13. |

## 5. Scope risks

| ID | Risk | L / I | Mitigation | Verify |
|---|---|---|---|---|
| C1 | Chat MVP quietly becomes a coding agent because the tools are "almost free". | H / H | Explicit exclusion list in PRODUCT_SPEC §7; allowlist excludes every tool/agent service; no tool cards, approval UI, file tree or terminal in MVP components. | Architecture review at D6 gate; AC-13. |
| C2 | Building provider-management platform features (model CRUD, usage dashboards, teams). | M / M | Use `connection.modelIds` strings; `models`/`usage`/`artifacts` stay `emptyCrud()`; Settings has only the fields in FR-12. | FR-12 review. |
| C3 | Premature abstraction (generic plugin system, custom transport layers, state library). | M / M | Decisions TD-03/TD-06 explicitly choose the smallest workable option; no new packages beyond `@conduit/desktop`. | Review against "are we rebuilding something?" checklist in final self-review. |
| C4 | Planning produces mockups and no implementable protocol. | M / M | This plan specifies exact commands, HTTP routes, API signatures and event names; no image generation. | IMPLEMENTATION_PLAN completeness check. |

## 6. Open unknowns (do not block planning)

- Whether the target distro's WebKitGTK + Tauri combination permits the intended loopback connection
  without extra capability configuration (mitigated by TD-03 fallback).
- Exact warm/cold startup numbers on the target hardware (measure in D1/D8; no SLA until then).
- Whether project-level context should enter `ChatService` in V1 as a `projectId` field or as a
  separate `ContextService` (decide in V1 planning).
