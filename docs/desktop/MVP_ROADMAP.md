# MVP_ROADMAP.md — Desktop chat milestones

> Ordered, small, dependency-explicit implementation milestones (D0–D8 approved and complete). The
> M9 track was added to `ROADMAP.md` and `docs/milestones/M9.md` (TD-13); ADR-006 is recorded in
> `docs/ARCHITECTURE.md` §9.
> Acceptance IDs refer to [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) §8. The concrete execution order is
> in [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

## Milestone dependency graph

```
D0 (governance/docs) ──> D1 (scaffold) ──┬─> D5 (frontend base) ──┬─> D6 (chat UX) ──┬─> D8 (harden/ship)
                          │                │                        │                  │
                          └─> D2 (core chat) ──> D3 (sidecar) ──> D4 (Rust/IPC) ──┘   └─> D7 (settings) ─┘
```

D1 and D2 can run in parallel after D0. D5 depends on D1 + the protocol defined in D3/D4. D6 and D7
touch different frontend areas and can run in parallel after D5.

---

## D0 — Governance and contract review

- **Objective:** make the new work legal under repo rules before code is written.
- **Files/modules:** `ROADMAP.md` (new M9 section), `docs/milestones/M9.md` (new),
  `docs/ARCHITECTURE.md` §5 + §9 (ADR-006 record, API additions), `scripts/boundary-check.mjs`
  (register `@conduit/desktop`), its unit/integration tests.
- **Dependencies:** none (this planning phase).
- **Expected behaviour:** `pnpm verify` still green; boundary checker knows the new package; the
  API additions are documented as a join-reviewed extension.
- **Acceptance:** AC-14, AC-17 (docs portion).
- **Tests:** boundary-check unit test with the new package; `pnpm verify`.

## D1 — Desktop app scaffold

- **Objective:** a buildable Tauri v2 app + Vite frontend skeleton with no domain behaviour.
- **Files/modules:** `apps/desktop/package.json`, `tsconfig*.json`, `vite.config.ts`, `index.html`,
  `src/main.tsx`, `src/App.tsx` (placeholder), `src-tauri/{Cargo.toml,build.rs,tauri.conf.json,
  capabilities/default.json,src/main.rs,src/lib.rs}`, `vitest.config.ts` (jsdom project).
- **Dependencies:** D0. Parallel with D2.
- **Expected behaviour:** `pnpm --filter @conduit/desktop build` emits `dist/`; local verification is
  `pnpm verify` + `cargo check`/`cargo test` + `apps/desktop/scripts/smoke-sidecar.mjs` (Tauri dev,
  build and packaging run in GitHub Actions only — no Tauri CLI native binding in the dev container).
  Webview capabilities are deny-by-default (`core:default` + event/window only).
- **Acceptance:** AC-17 (build portion).
- **Tests:** smoke tests for frontend mount (RTL), Cargo check, boundary check.

## D2 — Core chat surface (contract extension)

- **Objective:** expose the minimum chat/ session / secret operations from the existing core.
- **Files/modules:** `packages/api/src/contracts/services.ts` (extend `sessions`, add `ChatService`,
  `SecretService`), `packages/runtime/src/events/types.ts` (four `chat.request.*` events),
  `packages/core/src/chat/*` (new `ChatService`), `packages/core/src/composition/create-core.ts`
  (wire chat + real session rename/remove/history + secrets.put), tests colocated.
- **Dependencies:** D0. Parallel with D1.
- **Expected behaviour:** with a fixture provider, `chat.send` loads history, persists the user
  message, streams via `providers.stream`, persists the assistant message on completion, and emits
  terminal events. `chat.cancel` aborts. `sessions.rename/remove/history` work. `secrets.put`
  returns only a `cred_` ref.
- **Acceptance:** AC-02, AC-03, AC-04, AC-08, AC-09, AC-10 (core portion), AC-14.
- **Tests:** unit tests for every new method including abort, retry-by-`userMessageId`, soft delete,
  secret redaction, and event emission order; restart test for history/rename/delete.

## D3 — Node sidecar bridge

- **Objective:** serve the `ConduitApi` over loopback HTTP/SSE with a strict allowlist.
- **Files/modules:** `apps/desktop/sidecar/src/{main.ts,server.ts,handlers.ts,allowlist.ts,requests.ts}`,
  `apps/desktop/scripts/{prepare-sidecar.mjs,generate-migrations.mjs}`, sidecar integration tests; the
  esbuild-bundled executable lands at `src-tauri/binaries/conduit-core[-<triple>]` with a shebang.
- **Dependencies:** D1, D2.
- **Expected behaviour:** `/health`, `/call`, `/cancel`, `/events` per `ARCHITECTURE.md` §3.2;
  binds 127.0.0.1 on port 0 and prints `CONDUIT_READY <port>`; unknown service/method →
  `error.code = 'forbidden'`; no request-body logging; graceful `close()`.
- **Acceptance:** AC-08, AC-10, AC-13 (sidecar portion), AC-14.
- **Tests:** integration test with temp data dir + fixture provider: call chat.send, collect SSE
  envelopes, cancel, assert no secret in any response/log, assert forbidden methods rejected.

## D4 — Rust shell and IPC

- **Objective:** supervise the sidecar and expose the narrow IPC surface to the webview.
- **Files/modules:** `src-tauri/src/{sidecar.rs,bridge.rs,commands.rs,allowlist.rs,lib.rs}`,
  `tauri.conf.json` (`externalBin`, bundle targets), sidecar naming script, capabilities.
- **Dependencies:** D1, D3.
- **Expected behaviour:** `setup` resolves `app_data_dir`, spawns the sidecar with `CONDUIT_DATA_DIR`,
  parses the ready line, connects SSE, emits `conduit://event` and `conduit://status`;
  `conduit_call`/`conduit_cancel`/`conduit_status` work; window close cancels active requests and
  terminates the sidecar within a bounded timeout.
- **Acceptance:** AC-08 (Rust portion), AC-13, AC-17 (Cargo portion).
- **Tests:** Rust unit tests for allowlist, ready-line parsing and error mapping; manual/scripted
  smoke run with a fixture provider verifying events arrive in the webview.

## D5 — Frontend foundation

- **Objective:** API client, external store and projection, theme and app shell.
- **Files/modules:** `src/api/{client.ts,types.ts}`, `src/store/{store.ts,projection.ts}`,
  `src/theme/tokens.ts`, `src/App.tsx`, `src/components/{Sidebar,StatusLine,EmptyState}.tsx`,
  tests.
- **Dependencies:** D1, D4 (protocol), D2 (types).
- **Expected behaviour:** `conduit://event` envelopes are deduplicated by `id`, ordered by
  `sequence`, projected into an immutable state, and flushed at most ~30 fps; `conduit_status`
  drives ready/loading/error; theme tokens provide dark default.
- **Acceptance:** AC-01 (loading), AC-05 (batching), AC-11 (error state), AC-17 (frontend tests).
- **Tests:** projection unit tests (duplicate/out-of-order/stream batches), client tests with mocked
  `invoke`/`listen`, render-count test proving one notification per flush.

## D6 — Chat experience

- **Objective:** conversations and the full streaming chat interaction.
- **Files/modules:** `src/screens/ChatScreen.tsx`, `src/components/{ConversationList,ChatView,
  Transcript,MessageRow,StreamingRow,Markdown,CodeBlock,CopyButton,ErrorBlock,Composer}.tsx`,
  tests.
- **Dependencies:** D2, D5. Parallel with D7.
- **Expected behaviour:** new/switch/rename/delete conversations; send, stream, complete, stop,
  retry; Markdown + highlighted code with copy; all UI states from UX_SPEC §5.
- **Acceptance:** AC-01–AC-09 (frontend portion), AC-11, AC-12, AC-15, AC-16.
- **Tests:** component tests for every state, keyboard-flow test, clipboard stub tests, security
  test that raw HTML is inert, layout test at two widths.

## D7 — Model configuration and settings

- **Objective:** create/test/select provider connections with secure credential storage.
- **Files/modules:** `src/screens/SettingsScreen.tsx`, `src/components/connections/*`, tests.
- **Dependencies:** D2, D5. Parallel with D6.
- **Expected behaviour:** create a definition once via `definitions.create` when the list is empty;
  create connections with name, base URL, API key (`secrets.put` → `cred_` ref), model ids, default
  flag and basic parameters; `providers.testConnection` shows distinct actionable errors; select
  default model for chat; UI preferences persisted via Tauri config dir.
- **Acceptance:** AC-10, AC-11 (connection errors), AC-15 (settings shortcut).
- **Tests:** settings flow tests with a stub API client; assertion that no secret value appears in
  rendered DOM, fake events, or fake logs.

## D8 — Hardening, packaging and acceptance

- **Objective:** ship a genuinely usable Linux MVP and synchronise docs.
- **Files/modules:** keyboard map, responsive adjustments, accessibility pass, `tauri.conf.json`
  bundle config, packaging scripts, docs (`docs/ARCHITECTURE.md` §5, ADR-006, `ROADMAP.md`,
  `docs/milestones/M9.md`, README first-run section).
- **Dependencies:** D6, D7.
- **Expected behaviour:** deb + AppImage build; restart restore verified; full acceptance checklist
  executed against a fixture provider and, where available, a real user-configured provider.
- **Acceptance:** AC-01–AC-17 all green; `pnpm verify`, `cargo check`, `cargo test`.
- **Tests:** acceptance walkthrough transcript recorded in `docs/milestones/M9.md`; packaging smoke
  on a clean Linux target; final `pnpm verify`.
