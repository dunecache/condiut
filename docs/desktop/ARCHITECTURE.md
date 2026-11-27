# ARCHITECTURE.md — Conduit Desktop (implemented M9 MVP)

> This is the **desktop-client architecture** for the approved and completed M9 MVP (D0–D8). The
> system architecture remains [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md); this document does not
> replace it. It is the authoritative ADR-006 companion: ADR-006 is recorded in
> `docs/ARCHITECTURE.md` §9 (ADR log) and the additive API surface in §5.
> Related: [CODEBASE_ANALYSIS.md](./CODEBASE_ANALYSIS.md) ·
> [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md) · [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

## 1. System shape

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Tauri window (WebKitGTK)                                                  │
│  React 19 + Vite frontend                                                 │
│   ├─ components / screens (pure projection, no execution state)           │
│   ├─ DesktopStore (external store; idempotent event projection)           │
│   └─ apiClient: invoke('conduit_call') + listen('conduit://event')         │
├─────────────────────────────── Tauri IPC boundary ─────────────────────────┤
│ Rust backend (src-tauri)                                                  │
│   ├─ sidecar.rs   spawn/monitor Node sidecar, port handshake, shutdown    │
│   ├─ bridge.rs    /call + /cancel client; SSE reader → Emitter             │
│   ├─ commands.rs  conduit_call / conduit_cancel / conduit_status           │
│   └─ capabilities: core:default + narrow window/event permissions ONLY    │
├─────────────────────────────── loopback 127.0.0.1 ────────────────────────┤
│ Node 24 sidecar (apps/desktop/sidecar, uses @conduit/api only)             │
│   ├─ HTTP: GET /health · POST /call · POST /cancel · GET /events (SSE)     │
│   ├─ allowlist: only MVP chat + session + connection methods              │
│   ├─ request registry: requestId → AbortController                        │
│   └─ createConduitCore({ dataDir })  ── the existing headless core         │
├───────────────────────────────────────────────────────────────────────────┤
│ core → runtime/providers/persistence → SQLite (conduit.db) + vault files  │
│                                      → HTTPS to configured provider        │
└───────────────────────────────────────────────────────────────────────────┘
```

**Invariants**

1. The sidecar **is** the single Node core process (ADR-001). It is not a new service tier.
2. No agent-engine logic is duplicated in Rust or TypeScript UI code (ADR-006 constraint).
3. The webview holds **no** domain state and has **no** filesystem/shell permission.
4. All domain writes go through `ConduitApi.services`; all streaming reads go through
   `ConduitApi.events`. There is no second event path.
5. The bridge is a transport adapter only; orchestration stays in core.

## 2. Frontend / backend boundaries

| Layer | Owns | Must not |
|---|---|---|
| React frontend | Window UI state (active conversation, draft, expanded code block, theme), projection of domain state | Call core/providers directly; hold a second copy of message history; persist to disk itself; log arguments |
| Rust backend | Sidecar lifecycle, loopback transport, SSE→event relay, method allowlist, window/native behaviour | Implement domain logic; see secrets in logs; grant webview fs/shell access |
| Node sidecar | Boot/close core, translate HTTP↔`ConduitApi`, abort registry, enforce allowlist, inject `dataDir` | Reimplement chat/persistence; expose non-allowlisted services; log request bodies |
| Core (existing) | All domain state, persistence, streaming, redaction, cancellation | Know about Tauri, HTTP, or the webview |

## 3. Tauri communication contract (exact)

### 3.1 Frontend → Rust (Tauri v2 IPC)

| Command | Arguments | Returns |
|---|---|---|
| `conduit_status` | — | `{ state: 'starting' \| 'ready' \| 'error', version, dataDir? }` |
| `conduit_call` | `{ service: string, method: string, args: Record<string, unknown> }` | `{ ok: true, result: unknown }` or `{ ok: false, error: { name, code, message, details } }` |
| `conduit_cancel` | `{ requestId: string }` | `{ ok: boolean }` |

Events (Rust → frontend): `conduit://event` with the full `ConduitEventEnvelope` as payload, and
`conduit://status` for lifecycle transitions. Rust never transforms event payloads except to
forward them; redaction has already happened in core (`create-core.ts:147-163`).

`invoke` argument keys are camelCase for snake_case Rust parameters (official Tauri docs,
`develop/calling-rust.mdx`); use camelCase command names as above to avoid translation surprises.

### 3.2 Rust → sidecar (loopback HTTP)

```
GET  /health          -> { status: 'ok', version, dataDir }
POST /call            { id, service, method, args } -> { id, ok:true, result } | { id, ok:false, error }
POST /cancel          { requestId } -> { ok: boolean }
GET  /events          text/event-stream; each frame: data: <ConduitEventEnvelope JSON>\n\n
```

- Bind `127.0.0.1` on an **OS-assigned ephemeral port** (port `0`); the sidecar prints a single
  `CONDUIT_READY <port>` line on stdout, which Rust parses during startup. No fixed port, no port
  scanning.
- Rust holds one long-lived SSE reader task; on reconnect it re-connects with backoff. The frontend
  reloads authoritative state (`sessions.list`, active `sessions.history`) on every
  `conduit://status = ready`, so missed events cannot corrupt the view.
- The HTTP server is internal-only. It has no auth token in MVP because the socket is loopback and
  the process is user-owned; document this explicitly and revisit if the app ever listens wider.

### 3.3 Allowlist (enforced in both Rust and the sidecar)

```
sessions:  list, get, create, rename, remove, history
chat:      send, cancel
providers: list, get, create, testConnection
definitions: list, create
secrets:   put
```

Everything else — including `approvals.execute`, `tools.*`, `mcp.*`, `teams.*`, `workspaces.*`,
`agents.*`, `artifacts.*`, `usage.*` — is rejected with `{ok:false, error.code:'forbidden'}`.
This is the enforcement point for "no accidental coding agent in the MVP" (FR-17).

## 4. Data flow

### 4.1 Boot

1. Tauri `setup` resolves `app_data_dir()` (official `path` API, Rust `Manager::path`), creates
   `<dataDir>/`, and spawns the bundled Node sidecar with `CONDUIT_DATA_DIR=<dataDir>`.
2. Sidecar calls `createConduitCore({ dataDir })` (runs migrations, opens vault) and starts HTTP.
3. Sidecar prints `CONDUIT_READY <port>`; Rust connects `/events` and emits `conduit://status ready`.
4. Frontend calls `conduit_status`, then `sessions.list` and (if one is selected)
   `sessions.history`. Store is populated from authoritative reads, not from replayed events.

### 4.2 Send + stream

1. Frontend generates `requestId` (`req_<uuid>`) and calls
   `chat.send({ sessionId, requestId, prompt, connectionId?, model?, parameters? })`.
2. Core `ChatService`:
   a. loads `sessions.history(sessionId)`;
   b. persists the user message via `sessions.appendMessage`;
   c. publishes `chat.request.started { sessionId, requestId, userMessageId }`;
   d. registers an `AbortController` for `requestId`;
   e. calls `providers.stream({ connectionId, model, messages, sessionId, runId? }, signal)` —
      this publishes `stream.text.delta` etc. on the existing bus;
   f. on success persists the assistant message (full text) and publishes
      `chat.request.completed { sessionId, requestId, messageId, usage }`;
   g. on abort publishes `chat.request.cancelled { sessionId, requestId }` (optional `partialText`
      is informational only — the frontend already holds the partial deltas) and persists no
      assistant message;
   h. on error publishes `chat.request.failed { sessionId, requestId, error }` and persists no
      assistant message.
3. Rust SSE reader forwards every envelope as `conduit://event`.
4. Frontend store deduplicates by envelope `id`, orders by `sequence`, appends deltas into the
   single streaming assistant row for the active session, and flushes at most ~30 fps.
5. On `chat.request.completed/cancelled/failed`, the row is finalised (streaming=false).

### 4.3 Stop / retry / restore

- **Stop:** `conduit_cancel {requestId}` → sidecar `POST /cancel` → `controller.abort()` → core
  emits `chat.request.cancelled`. The frontend marks the row "Stopped"; partial text stays visible
  but is not persisted.
- **Retry:** frontend calls `chat.send` with a **new** `requestId` and the `userMessageId` from the
  original `chat.request.started`. Core reuses that message instead of appending a new one, so
  history contains exactly one copy of the prompt.
- **Restore:** `sessions.history` is authoritative; streaming rows are never restored as
  "streaming". Envelopes seen before a reconnect are deduplicated by `id`.

### 4.4 Shutdown

Window close → Rust emits `conduit://status closing`, aborts the SSE task, calls `/cancel` for all
active request ids, then kills the sidecar process and waits for exit with a bounded timeout. Core
`close()` disposes the bus and closes SQLite. No floating promises, no orphaned Node process.

## 5. Streaming lifecycle and state ownership

```
idle ──submit──> submitting ──chat.request.started──> streaming
                     │                                 │
                     └─error──> failed              ├──completed──> complete
                                                    ├──cancelled──> stopped
                                                    └──error──────> failed
```

- Exactly one stream is active at a time **per session** in the MVP; the composer is disabled for
  that session while streaming. Stale-stream prevention: the store ignores `stream.*` deltas whose
  `sessionId` has no active `requestId`, and ignores any envelope with `sequence` below its last
  applied sequence (already implemented in `apps/tui/src/store/store.ts:50-66` — port the pattern).
- If concurrent sessions are allowed later, add `requestId` to `stream.*` payloads and correlate
  exactly; this is deliberately deferred.
- Authoritative message state lives only in SQLite. `DesktopStore` is a projection; `ChatRow`
  streaming text is transient until `chat.request.completed`.
- The Rust layer owns only a set of active `requestId`s for cancellation — no conversation data.

## 6. Required API additions (contract change; join review required)

These extend `ConduitApiServices` in `packages/api/src/contracts/services.ts` and the real core in
`packages/core/src/composition/create-core.ts`. Keep them additive and optional where possible.

```ts
// sessions service (extend the existing CrudService)
history(id: string): Promise<Message[]>;
rename(id: string, label: string): Promise<Session>;   // uses sessions.update({label})
remove(id: string): Promise<boolean>;                  // MVP: soft delete via state='closed'

// new chat service
interface ChatSendInput {
  sessionId: string;
  requestId: string;                 // generated by client, opaque to core
  prompt: string;
  userMessageId?: string;            // supplied on retry → reuse, do not append
  connectionId?: string;
  model?: string;
  parameters?: Record<string, unknown>;
}
interface ChatSendResult {
  messageId?: string; text: string; usage: AdapterUsage; finishReason: string;
}
interface ChatService {
  send(input: ChatSendInput): Promise<ChatSendResult>;
  cancel(requestId: string): Promise<boolean>;
}

// narrow credential write — returns only the opaque ref
interface SecretService { put(secret: string): Promise<{ credentialRef: string }>; }
```

New events in `packages/runtime/src/events/types.ts` (`ConduitEventMap`), all with
`{ sessionId, requestId }` plus the fields shown above:
`chat.request.started`, `chat.request.completed`, `chat.request.cancelled`, `chat.request.failed`
(`cancelled.partialText` is optional). `stream.*` payloads stay unchanged for MVP (backward
compatible with the TUI).

**Generation settings:** basic parameters (temperature, max tokens) are stored in the connection's
existing `requestConfig` field and passed to `chat.send` as `parameters`; a per-send override wins.
No new model/parameters table is introduced (`models` remains `emptyCrud()`).

**Why a chat service in core rather than the bridge:** context assembly, message persistence, usage
recording and redaction already live in core; the bridge would otherwise duplicate them. The
service is small (~1 file + composition wiring) and is the natural seam for V1 project context and
V2 agent execution later.

**Session delete note:** `messages` and `runs` reference `sessions` without `ON DELETE CASCADE`
(`packages/persistence/src/schema/core.ts:53-66`). MVP delete uses the existing
`SessionManager.close()` → state `closed`, and `sessions.list()` filters closed rows. A future
transactional cascade is a V1 decision, not an MVP migration.

## 7. Persistence

- Reuse the existing SQLite file, repositories and migrations unchanged (`node:sqlite` + Drizzle).
- `dataDir` comes from Tauri `app_data_dir()`; the same directory holds `vault.key`/`vault.json`,
  so credentials and conversations move together and survive restart.
- No new database, no new ORM, no schema migration in the MVP (the only new writes are to existing
  `sessions`/`messages` columns).
- Settings split: **domain config** (connections, model, conversations) → SQLite/vault; **UI prefs**
  (theme, window geometry, selected conversation id) → a small JSON file under Tauri `app_config_dir`
  written by Rust or by the sidecar, never by raw webview `fs`.
- Failure recovery: if migrations fail, Rust surfaces `conduit://status error` with a short message
  and the UI renders a "Could not open local data" state with a Retry action.

## 8. File layout (as implemented)

```
apps/desktop/
├── package.json                       # @conduit/desktop, depends only on @conduit/api
├── tsconfig.json / tsconfig.build.json
├── vite.config.ts / index.html
├── src/                               # web frontend
│   ├── main.tsx, App.tsx
│   ├── api/client.ts                  # invoke/listen wrapper + typed errors
│   ├── api/types.ts                   # local view types (no core imports)
│   ├── store/store.ts                 # external store (port of TuiStore patterns)
│   ├── store/projection.ts            # pure envelope → state
│   ├── components/{Sidebar,ConversationList,ChatView,Composer,MessageRow,
│   │               Markdown,CodeBlock,CopyButton,ErrorBlock,EmptyState}.tsx
│   ├── screens/{ChatScreen,SettingsScreen}.tsx
│   └── theme/tokens.ts
├── sidecar/                           # Node bridge source, same workspace package
│   └── src/{main.ts,server.ts,handlers.ts,allowlist.ts,requests.ts,migrations.generated.ts}
├── scripts/                           # prepare-sidecar.mjs (esbuild) + generate-migrations.mjs
└── src-tauri/
    ├── binaries/
    │   └── conduit-core[-<target-triple>]  # bundled executable with shebang; Tauri externalBin
    ├── Cargo.toml, build.rs, tauri.conf.json
    ├── capabilities/default.json
    ├── icons/
    └── src/{main.rs,lib.rs,sidecar.rs,bridge.rs,commands.rs,allowlist.rs}
```

Supporting changes (all landed): `scripts/boundary-check.mjs` (registered `@conduit/desktop`),
`vitest.config.ts` (jsdom project for frontend tests), `docs/ARCHITECTURE.md` §5 + ADR-006 in §9,
`ROADMAP.md` (M9 track), `docs/milestones/M9.md`.

## 9. Future extension points (not built now)

| Milestone | How it plugs in without re-architecting |
|---|---|
| V1 Project awareness | Add `projects`/`workspaces` methods to the allowlist; add a file-tree pane; `ChatService` gains a `projectId` and injects project context into `messages`. |
| V2 Agent mode | Add `approvals.execute` to the allowlist; reuse existing `permission.request.*` / `run.state.changed` events and render the in-flow approval card; tool cards reuse the same row model. |
| V3 Coding workflows | Reuse `tool.call.*` and `workspace.*` events; add diff/apply UI; terminal UI talks to the same core, never directly to a shell. |
| V4 Advanced | Teams/children events (`child.*`, `task.*`) already exist on the bus; MCP/agent management extends Settings; no transport change. |

The one deliberate constraint is that each milestone must **extend the allowlist and the projection**,
never add a second transport or move domain state into the frontend.

## 10. Security posture (MVP)

| Concern | Control |
|---|---|
| Least privilege | Capabilities: `core:default` + minimal event/window permissions; no `fs`, `shell`, `http`, `dialog` for the webview. |
| Command exposure | One generic `conduit_call` guarded by a double allowlist (Rust + sidecar); no agent/tool/MCP/delegation methods. |
| Credentials | `secrets.put` returns only `cred_…`; no argument or request-body logging; existing event redaction unchanged. |
| Loopback surface | `127.0.0.1` only, OS-assigned port, no wider listener; revisit before any remote access. |
| Untrusted content | `react-markdown` safe defaults; no `rehype-raw`, no `dangerouslySetInnerHTML`, sanitised URLs, local assets only. |
| Process isolation | Webview cannot spawn processes; only Rust supervises the sidecar. |

## 11. Linux requirement tiers

| Tier | Requirements |
|---|---|
| Development | Rust toolchain, Node ≥ 24 + pnpm ≥ 9. Local verification = `pnpm verify` + `cargo check`/`cargo test` + `apps/desktop/scripts/smoke-sidecar.mjs`; **Tauri dev/build/packaging is CI-only** (the dev container has no Tauri CLI native binding). System build deps for Rust compilation: `libwebkit2gtk-4.1-dev`, `libssl-dev`, `librsvg2-dev`, `libayatana-appindicator3-dev`, `libxdo-dev`, `build-essential` (official Tauri v2 prerequisites). |
| Runtime | Linux x86_64 with WebKit2GTK 4.1 / GTK 3 present; **Node.js ≥ 24 on PATH** runs the single-file bundled sidecar (migration SQL is embedded, no external resource files); X11 or Wayland via XWayland. |
| Packaging | deb + AppImage targets in `tauri.conf.json`; `scripts/prepare-sidecar.mjs` bundles the sidecar and writes `conduit-core-<target-triple>` (`rustc --print host-tuple`); deb/AppImage document the Node ≥ 24 and WebKitGTK host requirements. rpm and aarch64 deferred. |

## 12. Sources consulted (official docs, current Tauri v2)

- Tauri sidecars — `externalBin`, `-<target-triple>` naming, `ShellExt::sidecar`, spawn/stdin/stdout:
  <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/develop/sidecar.mdx>
- Node.js sidecar guide: <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/learn/sidecar-nodejs.mdx>
- Capabilities & permissions (deny-by-default, per-window scope):
  <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/security/capabilities.mdx>
- Commands, `invoke`, `Emitter`, event listening:
  <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/develop/calling-rust.mdx>
- Path variables (`appDataDir`, `$APPDATA`, `$APPCONFIG`) and HTTP plugin:
  <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/plugin/file-system.mdx>
- Linux prerequisites (WebKit2GTK 4.1) and packaging targets:
  <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/start/prerequisites.mdx>,
  <https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/appimage.mdx>
- react-markdown safe-by-default rendering (no `dangerouslySetInnerHTML`, raw HTML escaped):
  <https://github.com/remarkjs/react-markdown/blob/main/readme.md>
