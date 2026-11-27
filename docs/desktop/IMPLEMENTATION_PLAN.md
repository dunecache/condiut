# IMPLEMENTATION_PLAN.md — Next coding phase (Conduit Desktop MVP)

> This is the handoff plan. A coding agent should be able to start D0/D1 without rediscovering the
> architecture. Read in order: [CODEBASE_ANALYSIS.md](./CODEBASE_ANALYSIS.md) (what exists),
> [ARCHITECTURE.md](./ARCHITECTURE.md) (how it fits), [PRODUCT_SPEC.md](./PRODUCT_SPEC.md)
> (what "done" means), [UX_SPEC.md](./UX_SPEC.md) (how it behaves),
> [MVP_ROADMAP.md](./MVP_ROADMAP.md) (milestone order),
> [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md) (why), [RISKS.md](./RISKS.md) (what to watch).

## 0. Preconditions and working rules

1. **Plan approved; implementation completed (D0–D8).** This document is the retained handoff
   reference, not a starting gun; ADR-006 is recorded in `docs/ARCHITECTURE.md` §9.
2. Work in a dedicated Git worktree/branch for the desktop track. The repo currently has
   uncommitted changes under `apps/tui/` and two docs files — **do not touch them**.
3. Follow `AGENTS.md`: one lane per worktree, conventional commits scoped to the task id (e.g.
   `feat(m9-d2): core chat surface`), tests in the same PR, docs updated in the same PR, `pnpm verify`
   green before calling a milestone done.
4. **`docs/ARCHITECTURE.md` is not replaced.** Only §5 (API surface) and §9 (ADR log/ADR-006) are
   amended; the desktop-specific design stays in `docs/desktop/ARCHITECTURE.md`.
5. Before D1, land D0: add an M9 track to `ROADMAP.md` + `docs/milestones/M9.md`, register
   `@conduit/desktop` in `scripts/boundary-check.mjs` and its tests, and record the API additions in
   `docs/ARCHITECTURE.md` §5.

## 1. Exact protocol to implement (copy, do not redesign)

### 1.1 Frontend ↔ Rust

```ts
invoke('conduit_status'): Promise<{ state: 'starting'|'ready'|'error'; version: string; dataDir?: string }>
invoke('conduit_call',   { service, method, args }): Promise<{ ok: true; result: unknown } | { ok: false; error: ApiError }>
invoke('conduit_cancel', { requestId }): Promise<{ ok: boolean }>
listen('conduit://event',  (e: { payload: ConduitEventEnvelope }) => void)
listen('conduit://status', (e: { payload: { state: 'starting'|'ready'|'closing'|'error'; message?: string } }) => void)
type ApiError = { name: string; code: string; message: string; details?: Record<string, unknown> };
```

Rules: return errors as values (never reject `invoke` with a raw string); error `code` values include
`forbidden`, `validation`, `not_found`, `provider`, `internal`; `conduit_call` with an unallowlisted
`service.method` returns `forbidden` without reaching the sidecar.

### 1.2 Rust ↔ sidecar

```
GET  /health   -> { status:'ok', version, dataDir }
POST /call     body { id:string, service:string, method:string, args:object }
               -> { id, ok:true, result } | { id, ok:false, error:ApiError }
POST /cancel   body { requestId:string } -> { ok:boolean }
GET  /events   -> SSE frames: "data: <ConduitEventEnvelope JSON>\n\n"
```

Startup handshake: sidecar binds `127.0.0.1:0`, writes exactly one stdout line
`CONDUIT_READY <port>` when core + HTTP are ready, and flushes it. Rust reads stdout line by line,
parses that line, then starts the SSE reader. Any other stdout line is forwarded to a Rust-side
logger with arguments redacted (never log `/call` bodies).

### 1.3 Allowlist (literal)

```
sessions.list, sessions.get, sessions.create, sessions.rename, sessions.remove, sessions.history
chat.send, chat.cancel
providers.list, providers.get, providers.create, providers.testConnection
definitions.list, definitions.create
secrets.put
```

Enforce in `apps/desktop/sidecar/src/allowlist.ts` **and** `src-tauri/src/allowlist.rs`. Unknown
entries → `forbidden`.

## 2. D0 — governance (exact edits)

1. `ROADMAP.md`: add §"Milestone 9 — Desktop chat app (plan in `docs/desktop/`)" with D0–D8 IDs and
   the same status conventions; mark all tasks `[ ]`.
2. `docs/milestones/M9.md`: one-page brief pointing at `docs/desktop/*`, gate = D8 acceptance.
3. `docs/ARCHITECTURE.md`: in §5 add one bullet describing the desktop client and the additive
   `chat`/`secrets` + session methods; in §9 set ADR-006 to "Accepted — Tauri v2 + Node sidecar +
   loopback bridge; see `docs/desktop/TECHNICAL_DECISIONS.md`".
4. `scripts/boundary-check.mjs`: add `'@conduit/desktop': ['@conduit/api']` to
   `ALLOWED_DEPENDENCIES`; update `scripts/boundary-check.test.mjs` fixtures accordingly.
5. Run `pnpm verify`. No source changes in D0.

## 3. D2 — core chat surface (implement before the UI)

### 3.1 Contract: `packages/api/src/contracts/services.ts`

Add (all additive):

```ts
export interface ChatSendInput {
  sessionId: string;            // 'sess_…'
  requestId: string;            // client-minted, opaque
  prompt: string;
  userMessageId?: string;       // retry: reuse this message
  connectionId?: string;
  model?: string;
  parameters?: Record<string, unknown>;
}
export interface ChatSendResult {
  messageId?: string;
  text: string;
  usage: { inputTokens: number; outputTokens: number; cachedTokens: number };
  finishReason: string;
}
export interface ChatService {
  send(input: ChatSendInput): Promise<ChatSendResult>;
  cancel(requestId: string): Promise<boolean>;
}
export interface SecretService { put(secret: string): Promise<{ credentialRef: string }>; }
```

Extend the sessions entry in `ConduitApiServices` from `CrudService<Session, New<Session>>` to an
interface adding `history(id)`, `rename(id, label)`, `remove(id)`. Message appends stay **inside**
`ChatService` via `SessionManager.appendMessage` — they are not exposed to the frontend.

### 3.2 Events: `packages/runtime/src/events/types.ts`

Add to `ConduitEventMap`:

```ts
'chat.request.started':   { sessionId: string; requestId: string; userMessageId: string };
'chat.request.completed': { sessionId: string; requestId: string; messageId: string; usage: AdapterUsage };
'chat.request.cancelled': { sessionId: string; requestId: string; partialText?: string };
'chat.request.failed':    { sessionId: string; requestId: string; error: SerializedError };
```

Do **not** change `stream.*` payloads (keeps the TUI working).

### 3.3 Implementation: `packages/core/src/chat/service.ts` (new)

`ChatService` constructor receives `{ sessions: SessionManager, providers: ProviderService, events:
EventBus }`. `send(input)`:

1. Load `history = await sessions.history(input.sessionId)`. If `input.userMessageId` is set, find
   that message in `history` and reuse it; otherwise
   `user = await sessions.appendMessage(sessionId, 'user', prompt)` and push it onto `history`.
2. Publish `chat.request.started` with the user message id.
3. Build `messages` from that array, mapped to `{role, content}`; filter to
   `user|assistant|system` (skip `tool` messages for MVP).
4. Create `AbortController`, store in `Map<requestId, AbortController>`.
5. `await providers.stream({ connectionId, model, messages, sessionId, parameters }, controller.signal)`
   — this publishes `stream.text.delta` on the bus. (`ProviderService.stream` already records usage.)
6. On success: `sessions.appendMessage(sessionId, 'assistant', result.text)`; publish
   `chat.request.completed`; delete controller; return result.
7. On `ProviderAbortedError` (or `AbortError`): publish `chat.request.cancelled` with just
   `{sessionId, requestId}` (the frontend already holds the streamed deltas in its row); delete
   controller; throw a typed cancellation error so `/call` maps it to `code:'cancelled'`.
8. On other errors: publish `chat.request.failed`; delete controller; rethrow (redaction already
   applies to events).
9. `cancel(requestId)`: `controller?.abort()`; return whether one existed.

Never log message content or request args. Never persist a partial assistant message.

### 3.4 Composition: `packages/core/src/composition/create-core.ts`

- Import and instantiate `ChatService`; add to `services`: `chat: { send, cancel }`.
- Replace `sessions.remove: async () => false` with a wrapper calling `sessions.close(id)` (soft
  delete) and `sessions.list` filtering `state !== 'closed'`. Add
  `history`, `rename` (via the sessions repository `update({label})`; add a
  `SessionManager.rename()` method if cleaner).
- Add `secrets: { put: (secret) => vault.put(secret).then(credentialRef => ({ credentialRef })) }`.
  The raw secret must never be returned or stored anywhere else.
- Keep `messages`, `tasks`, `runs`, `models`, `artifacts`, `usage` as `emptyCrud()`.

### 3.5 Tests (all in the same PR)

- `chat/service.test.ts`: happy path with fixture provider (exact text + two messages persisted);
  abort mid-stream (cancelled event, no assistant message); retry with `userMessageId` (one user
  message); provider error (failed event, typed error); event order.
- `sessions` tests: rename persists; remove hides; history after restart; append role validation.
- `secrets` test: `put` returns `cred_…`; no secret in any emitted envelope (reuse redaction test
  technique from `packages/providers/src/vault/store.test.ts`).
- `packages/core/__integration__/chat-restart.int.test.ts`: boot → chat → close → reopen → identical history.

## 4. D3 — sidecar (Node bridge inside `@conduit/desktop`)

- `sidecar/src/main.ts`: `createConduitCore({ dataDir: process.env.CONDUIT_DATA_DIR! })`, start HTTP
  on `127.0.0.1:0`, print `CONDUIT_READY <port>`, install SIGTERM/SIGINT handlers to close core.
- `sidecar/src/server.ts`: minimal Node `http` server (no Express). Route `/call`, `/cancel`,
  `/events`, `/health`. `/events` writes each envelope from `api.events` as an SSE `data:` frame.
  One SSE client per connection; on disconnect, stop iterating with an `AbortController`.
- `sidecar/src/handlers.ts`: look up `api.services[service]?.[method]`, validate it is a function and
  allowlisted, call with `args`, serialise result/error. Catch everything → typed `ApiError`.
- `sidecar/src/requests.ts`: maps `requestId` → `AbortController`; `/cancel` calls the core
  `chat.cancel` through the handler (do not implement cancellation only in the bridge).
- Generation parameters: read `connection.requestConfig` in Settings, store it on the connection,
  and pass it as `chat.send.parameters` (a per-send override wins). No new parameters table.
- **No request-body logging anywhere.** Only lifecycle lines to stdout.
- Build via `apps/desktop/scripts/prepare-sidecar.mjs`: esbuild bundles the bridge and all Conduit
  packages into one executable at `src-tauri/binaries/conduit-core`, carrying a
  `#!/usr/bin/env node` shebang, then copies it to `conduit-core-<target-triple>`
  (`rustc --print host-tuple`); Tauri `externalBin` picks it up directly. No launcher script and no
  bundled Node — the host must provide Node ≥ 24 on PATH (migration SQL is embedded by
  `apps/desktop/scripts/generate-migrations.mjs`).

Tests: `sidecar/src/sidecar.int.test.ts` using a temp data dir and the fixture fetch hook — boot,
`/call chat.send`, stream SSE frames, `/cancel`, assert terminal event, assert all forbidden methods
rejected, assert secret literal absent from all responses and captured logs, assert shutdown clean.

## 5. D4 — Rust shell

- `src-tauri/tauri.conf.json`: `build.frontendDist = ../dist`; `bundle.active=true`,
  `targets=["deb","appimage"]`; `bundle.externalBin=["binaries/conduit-core"]`; window `main`,
  size 1200×800, min 1024×640, `decorations: true` (native titlebar).
- `capabilities/default.json`: `core:default` plus explicit `core:event:default`,
  `core:window:default`, `core:app:default`; **no** `fs`, `shell`, `http`, `dialog` permissions.
- `src-tauri/src/sidecar.rs`: use `tauri_plugin_shell::ShellExt::sidecar("conduit-core")`, pass
  `--data-dir` (or env) from `app.path().app_data_dir()`, read stdout for `CONDUIT_READY`, store port.
- `src-tauri/src/bridge.rs`: reqwest client bound to `http://127.0.0.1:<port>`; `call()` POSTs
  `/call`; `cancel()` POSTs `/cancel`; `events()` opens `/events`, parses `data:` frames with
  `serde_json::Value`, calls `app.emit("conduit://event", envelope)`; reconnect loop.
- `src-tauri/src/commands.rs`: `#[tauri::command]` functions `conduit_status`, `conduit_call`,
  `conduit_cancel`; validate allowlist before forwarding; map errors to the `ApiError` shape.
- `lib.rs`: `setup` spawns sidecar + SSE task; `on_window_event` `Destroyed` triggers close path;
  register commands via `generate_handler!`.
- Tests: Rust unit tests for allowlist, ready-line parsing, error mapping; scripted smoke launch.

## 6. D5–D7 — frontend (concrete behaviour)

- `src/api/client.ts`: thin wrappers over `invoke`/`listen`; expose
  `call(service, method, args)`, `cancel(requestId)`, `subscribeEvents(cb)`, `subscribeStatus(cb)`.
  Generate `requestId` as `req_${crypto.randomUUID()}`.
- `src/store/projection.ts`: pure `(state, envelope) => state` adapted from
  `apps/tui/src/store/store.ts:169-359` — dedupe by `id`, order by `sequence`, append
  `stream.text.delta` into the trailing assistant row when `activeRequestId` matches the session,
  finalise on `chat.request.*`. Make untrusted text inert at this boundary (Markdown renderer also
  escapes by default).
- `src/store/store.ts`: external store, `subscribe/getSnapshot`, microtask + 33 ms flush,
  actions: `newConversation`, `select`, `rename`, `remove`, `send`, `stop`, `retry`,
  `selectConnection`. No optimistic inserts.
- Components exactly as the hierarchy in `UX_SPEC.md` §2. Settings creates a definition only when
  `definitions.list()` is empty; writes API keys through `secrets.put` and stores only the returned
  `credentialRef` in the connection.
- Keep all renderer dependencies local; no remote fonts/assets; no `rehype-raw`.

## 7. D8 — verification and definition of done

Run, in order, for every milestone: `pnpm --filter @conduit/desktop test`, `pnpm typecheck`,
`pnpm boundary:check`, `pnpm test`, `cargo check`, `cargo test`, and
`apps/desktop/scripts/smoke-sidecar.mjs`. For D8 additionally: deb + AppImage are built by
`cargo tauri build` **in GitHub Actions only** (the dev container has no Tauri CLI native binding),
plus a full acceptance walkthrough against a fixture provider, restart test, and a manual Linux
launch checklist recorded in `docs/milestones/M9.md`.

**Done =** all AC-01…AC-17 green · every AC traced to a test · `pnpm verify` + Cargo checks green ·
`docs/ARCHITECTURE.md` §5 and ADR-006 updated · ROADMAP/M9 ticked with one-line result notes · no
agent/tool/MCP surface reachable · no secret literal in any event, log, response, DB or DOM.

## 8. Decisions — approved, with selected options recorded

1. **Transport (TD-03):** approved the Rust-relayed loopback HTTP/SSE bridge (NDJSON stdio fallback
   not used). This determined D3/D4.
2. **New milestone track (TD-13):** approved — M9 was added to `ROADMAP.md` +
   `docs/milestones/M9.md` with the additive API contract changes (join-reviewed) before D1.
3. **Session delete semantics (TD-08):** approved soft delete (`state='closed'`) for the MVP instead
   of a cascading migration.
4. **Frontend stack (TD-05):** approved React 19 + Vite (new dev dependencies) rather than a
   different web framework.
5. **Initial Linux support target (NFR-01):** approved Ubuntu/Debian 24.04 + GNOME on X11/XWayland
   as the first validated target, with deb + AppImage as bundles.
6. **Node bundling:** resolved — no Node runtime is bundled; the single esbuild-bundled sidecar
   requires Node ≥ 24 on PATH (migration SQL is embedded by
   `apps/desktop/scripts/generate-migrations.mjs`).

## 8b. As-implemented deviations (recorded at D8)

- **Single-file sidecar:** `apps/desktop/scripts/prepare-sidecar.mjs` uses esbuild to bundle the Node
  bridge and all Conduit packages into one shebang executable at `src-tauri/binaries/conduit-core`;
  `apps/desktop/scripts/generate-migrations.mjs` embeds the Drizzle migrations, so no external
  resource files are needed at runtime. No Node runtime is bundled — the host must provide Node ≥ 24
  on PATH (the dev container has no Tauri CLI native binding, which is why all Tauri dev, build and
  packaging happens in GitHub Actions).
- **Wire args:** the frontend sends one named-args object for every method; the sidecar translates
  positional core signatures (`sessions.rename(id, label)`, `secrets.put(secret)`, etc.) via a small
  map in `sidecar/src/handlers.ts`. The core contract was otherwise left unchanged.
- **Reserved agent:** composition root seeds `agent_desktop` (idempotent) so plain chat sessions
  satisfy the `sessions.agent_id` foreign key without invoking an agent.
- **Bridge smoke:** `scripts/smoke-sidecar.mjs` boots the bundled executable, verifies the ready
  handshake, migrations, session CRUD, vault write and allowlist. It runs in CI.

## 9. Final self-review checklist (re-run at D8)

- [ ] Are we rebuilding something that exists? (No — core, vault, bus, adapters, store pattern reused.)
- [ ] Is any abstraction unjustified? (No plugin system, no new state library, no new DB.)
- [ ] Is any deferred feature in the MVP? (No tools, files, terminal, agents, MCP, Git, RAG.)
- [ ] Is there a second source of truth for conversations? (No — SQLite only; store is a projection.)
- [ ] Can V1–V4 integrate cleanly? (Yes — allowlist + projection + `ChatService` seam.)
- [ ] Are there unsupported assumptions? (Listed in CODEBASE_ANALYSIS §8 and RISKS §6.)
