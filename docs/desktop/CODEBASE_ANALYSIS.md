# CODEBASE_ANALYSIS.md — Conduit desktop (discovery phase)

> Scope: Phase 1 of the Linux desktop planning task. This document records what was **verified by
> reading source**, not what a filename suggests. No application source was modified.
> Related: [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) ·
> [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md).

## 1. Method and repo state

Inspected: every `package.json`, root configs (`package.json`, `pnpm-workspace.yaml`,
`vitest.config.ts`, `tsconfig*`, `scripts/boundary-check.mjs`), all of `docs/` and `ROADMAP.md`, and
the source of `packages/{api,core,shared,providers,runtime,persistence,tools,skills,workspace}` plus
`apps/{tui,cli}`. Implementation files (not just entrypoints) were read: composition root, API
contract, provider service/adapters, event bus, streaming pipeline, session manager, repositories,
schema, vault, TUI store and projection.

**Working-tree note:** the repository had pre-existing uncommitted modifications (mostly under
`apps/tui/src/`, `apps/tui/__integration__/`, `docs/ARCHITECTURE.md`, `docs/milestones/M7.md`) when
this analysis began. They were treated as user work and left untouched. This analysis reflects the
on-disk source including those changes where relevant; the key APIs analysed (`packages/api`,
`packages/core`, `packages/providers`, `packages/runtime`) were clean.

## 2. Repository overview

| Fact | Evidence |
|---|---|
| pnpm workspace, private root, Node ≥ 24, pnpm ≥ 9 | `package.json:6-11`, `.nvmrc`, `pnpm-workspace.yaml` |
| 11 packages + 2 apps; strict ESM `NodeNext`, TypeScript 5.9 | root `package.json`, `tsconfig.base.json`, `pnpm-workspace.yaml:1-3` |
| 16 service groups exposed through one typed API facade | `packages/api/src/contracts/services.ts:175-194` |
| UI-independent core; apps may import `@conduit/api` only | `AGENTS.md` §5; `scripts/boundary-check.mjs:13-33` |
| SQLite via Node built-in `node:sqlite` + Drizzle (ADR-007), WAL + FK on | `packages/persistence/src/db/connection.ts:12-20`; `docs/ARCHITECTURE.md:191` |
| Data dir `<dir>/conduit.db`, `artifacts/`, `logs/` | `packages/persistence/src/db/layout.ts:13-21` |
| CLI default data dir `~/.conduit/data`; TUI settings `~/.conduit/tui-settings.json` | `apps/cli/src/index.ts:13-15`; `apps/tui/src/store/settings.ts:7-12` |
| Vitest split into `unit` + `integration` projects | `vitest.config.ts:4-33` |
| Verification gate `pnpm verify` = typecheck + lint(boundary) + unit tests | `package.json:24` |
| Provider adapters use Vercel AI SDK **inside** providers only (ADR-002) | `scripts/boundary-check.mjs:100-128`; `packages/providers/src/adapters/` |
| Desktop shell decision (ADR-006) approved and implemented: Tauri v2 + Node sidecar + loopback bridge, "never port the engine to Rust" | `docs/ARCHITECTURE.md` §9 (ADR-006, line ~196); `docs/desktop/ARCHITECTURE.md`; `ROADMAP.md` §18 (M9) |

System shape (from `docs/ARCHITECTURE.md:13-31`):

```
React Ink TUI (apps/tui) ─┐
future desktop ────────────┴─> packages/api ─> packages/core ─> packages/runtime
                                                  └─> providers / tools / skills / workspace / persistence
```

## 3. Capability inventory

Classification key — **Reusable**: integrate as-is · **Adaptable**: sound implementation, needs a
new surface/wrapper · **Missing**: must be built · **Unclear**: insufficient evidence.

| # | Capability | Source files | Public interface | Class | Notes / constraints |
|---|---|---|---|---|---|
| 1 | Composition root | `packages/core/src/composition/create-core.ts:32-313` | `createConduitCore(options: ConduitCoreOptions): ConduitCore` | Reusable | Opens DB + migrations, bus, vault, registry, all services; exposes `services`, `eventStream`, `close()`. `dataDir` injected. |
| 2 | API facade | `packages/api/src/create-core.ts:9-20`, `inprocess.ts:4-21` | `createConduitCore(options): ConduitApi`; `ConduitApi = { services, events, close() }` | Reusable | `events` is `AsyncIterable<ConduitEventEnvelope>`. `services` is cast from `Record<string, unknown>` — runtime shape is only as good as the registration map. |
| 3 | Service contract (16 groups) | `packages/api/src/contracts/services.ts:21-194` | `ConduitApiServices`, `CrudService<T,TCreate>`, `ProviderRuntimeService`, `ApprovalService`, … | Adaptable | Frozen at M1-LC-T3; changes need join review (`services.ts:1-4`). Several groups are `emptyCrud()` in the real core (see #12). |
| 4 | Event envelope contract | `packages/api/src/contracts/events.ts:1-16` | `conduitEventEnvelopeSchema`, `ConduitEventEnvelope`, `ConduitEventStream` | Reusable | `{id?, sequence?, type: string, payload: unknown, timestamp}`. Zod schema exists but the in-process stream does not validate through it. |
| 5 | Typed event bus | `packages/runtime/src/events/{types,bus,subscriber}.ts` | `EventBus.publish/subscribe/stream/all/streamAll/batch/dispose`; `ConduitEventMap` (`types.ts:11-39`) | Reusable | In-process, ordered per subscriber, bounded drop-oldest buffers (1024 default), 75 ms batching helper, `dispose()` flush-on-close. Stream events carry `sessionId` — the correlation key for chat UI. |
| 6 | Secret redaction at event boundary | `packages/core/src/composition/create-core.ts:147-163`, `packages/shared/src/redact.ts:1-24` | `redactSecrets(value, secrets)` | Reusable | Core reads all vault refs and replaces secret strings in every emitted envelope. Redaction is by exact string match — secrets must not be transformed before storage. |
| 7 | Provider definitions / connections | `packages/providers/src/registry/service.ts:79-200` | `ProviderRegistry.createDefinition/createConnection/listConnections/getConnection/updateConnection/testConnection…` | Reusable | Definition ≠ connection; duplicate names rejected; default flag; `NewConnection` takes `credentialRef`, not a raw key. |
| 8 | Encrypted credential vault | `packages/providers/src/vault/store.ts:12-101` | `CredentialVault.put/get/delete/refs`, `createCredentialVault(dir)` | Adaptable | AES-256-GCM, 0600 key/store, opaque `cred_` refs, survives restart. **`put()` is never exposed through the API** — only used in `vault/store.test.ts:18`. |
| 9 | Provider adapters | `packages/runtime/src/llm/adapter.ts:7-64`, `packages/providers/src/adapters/{openai-compatible,opencode}.ts` | `ProviderAdapter.complete/stream/listModels/testConnection/capabilities` | Reusable | AI SDK types confined to providers. `stream()` returns `AsyncIterable<AdapterStreamEvent>`; `complete/stream` take optional `AbortSignal`. |
| 10 | Complete / stream / test-connection service | `packages/core/src/providers/service.ts:81-170` | `providers.complete(input)`, `providers.stream(input, signal?)`, `providers.testConnection(id)` | Adaptable | `stream()` publishes `stream.*` deltas, records usage, returns full `CompletionResult`. **The API contract exposes `stream(input)` only (`services.ts:79`) — no signal.** `testConnection` gives distinct actionable messages. |
| 11 | Streaming delta pipeline | `packages/runtime/src/llm/streaming.ts:12-52` | `publishAdapterStream(events, ctx)`, `batchedTextDeltas(bus, windowMs)` | Reusable | Emits `stream.text.delta`, `stream.toolcall.delta/end`, `stream.usage`, `stream.error`. `done` is consumed by `ProviderService` but not published — a terminal event must come from elsewhere (see #14). |
| 12 | Message/session persistence | `packages/persistence/src/repos/{sessions,messages}.ts`, `schema/core.ts:38-66`, `packages/core/src/sessions/manager.ts:41-126` | `SessionManager.create/list/get/state/resume/close/appendMessage/history`; generic `CrudRepository.update/remove` | Adaptable | All needed operations exist **below** the API. `sessions` API surface is only `list/get/create/remove`, with `remove: async () => false` (`create-core.ts:173-178`); `messages` service is `emptyCrud()` (`create-core.ts:186`). `label` exists on `sessionSchema` (`entities.ts:108`) for rename. |
| 13 | Session FK behaviour | `packages/persistence/src/schema/core.ts:53-66` | `messages.session_id → sessions.id`, `runs.session_id → sessions.id` | Adaptable | No `ON DELETE CASCADE`; FK enforcement is ON (`connection.ts:17`). Hard-deleting a session with messages will fail. Soft-delete (`state='closed'`, already implemented in `SessionManager.close()`) is the safe MVP path. |
| 14 | Agent execution engine | `packages/core/src/engine/service.ts:57-358`, `packages/runtime/src/execution/*` | `approvals.execute({agentId, prompt, sessionId?, signal?})` → `LoopResult` | Reusable, **out of MVP scope** | Records every turn via `sessions.appendMessage`; uses `providers.complete()` (not `stream`); owns tools, permissions, approvals, cancellation, runs. This is what the current TUI uses for chat (`apps/tui/src/store/store.ts:281-301`). The chat MVP must **not** accidentally invoke it. |
| 15 | Tools / permissions / approvals / delegation / teams / workspace / skills / MCP | `packages/tools/src/**`, `packages/core/src/{teams,orchestration,workspaces}/**`, `packages/skills/src/**`, `packages/workspace/src/**` | Registered in composition root (`create-core.ts:110-145`, `212-274`) | Reusable, **out of MVP scope** | Fully implemented and tested, but desktop must not expose them in MVP (explicit exclusions). They remain available for V1–V4. |
| 16 | TUI client patterns | `apps/tui/src/store/{state,store}.ts`, `render/text.ts`, `theme/tokens.ts` | `TuiStore.attach/consume/projectEvent`, `stripControl`, theme tokens | Adaptable (conceptual) | External store, idempotency by envelope `id`, ordering by `sequence`, ~30 fps batching, untrusted text sanitised at projection, memoised rows. **Not importable**: depends on Ink/Node `fs`; port the *pattern*, not the code. |
| 17 | TUI settings persistence | `apps/tui/src/store/settings.ts:1-31` | `loadSettings()/saveSettings()` via `~/.conduit/tui-settings.json` | Missing (for desktop) | Uses Node `fs` — cannot run in a webview. Desktop needs Tauri path API or sidecar-backed settings. |
| 18 | CLI connection test | `apps/cli/src/commands/test-connection.ts` | headless `conduit test-connection` | Reusable as reference | Same `providers.testConnection` path the UI should use. |
| 19 | Boundary checker | `scripts/boundary-check.mjs:13-33, 68-97` | `ALLOWED_DEPENDENCIES` hardcoded map | Adaptable | A new `@conduit/desktop` package must be registered here or `pnpm lint` fails. Its tests use the same map. |
| 20 | Stub core for tests | `packages/api/src/contracts/stub.ts:27-213` | `createStubCore()` with in-memory CRUD + `StubEventStream.emit()` | Reusable | Ideal for frontend tests without a real DB/provider. `providers.complete/stream` throw by default — extend with a fixture for chat tests. |

## 4. Verified integration constraints

1. **One boundary only.** `apps/*` may import `@conduit/api` alone (`AGENTS.md` §5, boundary checker
   `:31-32`). A desktop webview must not import `@conduit/core`, `@conduit/providers`, or the AI SDK.
2. **Contract freeze.** Adding methods to `ConduitApiServices` requires a join-task review and a
   `docs/ARCHITECTURE.md` §5 update (`packages/api/src/contracts/services.ts:1-4`, `AGENTS.md` §13).
3. **Runtime state stays in core.** UI is a projection; no execution state in the client
   (`docs/PRINCIPLES.md:1,8,37`).
4. **Credentials never leave the vault in the clear.** No secret in prompts, tool I/O, events, logs,
   or API payloads (`AGENTS.md` §12.1). The event stream is already redacted at the core boundary.
5. **Untrusted content is inert.** Tool/browser output and assistant Markdown must be rendered as
   data, never executed (`AGENTS.md` §12.2).
6. **Cancellation is `AbortSignal`-based** end to end; the API must bridge it because a webview
   cannot hold a Node `AbortSignal` (`AGENTS.md` §12.5, `ProviderService.stream` signature).
7. **Single Node process.** ADR-001 rejects distributed infrastructure; a sidecar is still one core
   process, not a new service tier.
8. **Node ≥ 24 is required** for `node:sqlite` — the single esbuild-bundled sidecar requires Node ≥ 24 on PATH (no bundled runtime; migration SQL is embedded by `apps/desktop/scripts/generate-migrations.mjs`).
9. **Append-only tables** (`usage_records`, `tool_executions`, `approvals`) cannot be edited;
   migrations are append-only (`AGENTS.md` §8).

## 5. Missing functionality for the chat MVP (with evidence)

| ID | Gap | Evidence | Consequence |
|---|---|---|---|
| G1 | No chat orchestration service that loads context → streams → persists both messages | `create-core.ts:173-186` (`messages: emptyCrud()`); `ProviderService.stream` only returns text | Must add a small `ChatService` in core; do not orchestrate in the frontend or bridge. |
| G2 | Session history / append / rename / effective delete not on API | `create-core.ts:173-178` vs `sessions/manager.ts:86-125` | Add narrow methods to the `sessions` service. |
| G3 | Hard session delete blocked by FK | `schema/core.ts:53-66`, `connection.ts:17` | Use soft delete via existing `close()` + hide closed sessions, or a future cascading transaction. |
| G4 | No vault write through API | `vault/store.ts:38-53` only called in tests | Settings cannot store an API key; add a narrow secret-write method returning only `cred_…`. |
| G5 | `stream()` cancellation not in the contract | `services.ts:79` vs `providers/service.ts:111` | Add `requestId` + `chat.cancel(requestId)`; never send a signal over the wire. |
| G6 | No terminal stream event | `streaming.ts:38-39` ignores `done` | Add `chat.request.started/completed/cancelled/failed` events with `sessionId` + `requestId`. |
| G7 | No local transport | `inprocess.ts:14-21` is the only adapter | Build a thin loopback HTTP/SSE bridge in the desktop sidecar. |
| G8 | Tauri/desktop package and ADR-006 decision existed only as a plan at discovery time | `ROADMAP.md:1037-1047` (then `[ ]`) | Resolved in M9: ADR-006 recorded in `docs/ARCHITECTURE.md` §9 and `@conduit/desktop` implemented (see `docs/desktop/ARCHITECTURE.md`). |
| G9 | `models`, `artifacts`, `tasks`, `runs` are `emptyCrud()` | `create-core.ts:186-188, 283-284` | Do not build model-management UI; use `connection.modelIds` strings for the MVP. |
| G10 | Frontend settings persistence absent | `apps/tui/src/store/settings.ts` is Node-only | Use Tauri `appDataDir` (Rust) for theme/UI prefs; domain config stays in SQLite. |

## 6. Technical risks (summary; full register in [RISKS.md](./RISKS.md))

- The single esbuild-bundled sidecar requires Node ≥ 24 on PATH for `node:sqlite` in packaged builds; no runtime is bundled and no external resource files are needed.
- WebKitGTK 4.1 availability differs by distro/desktop environment.
- SSE reconnects and missed events require authoritative reload + idempotent projection.
- Any new API method is a contract change (governance), not a local UI detail.
- Secret-bearing IPC must never be logged by Rust or the bridge.
- Scope creep: `approvals.execute` and all tool/MCP/delegation services must stay off the MVP
  allowlist even though they are fully implemented and tempting to reuse.

## 7. Source-file quick reference

| Path | Why read it |
|---|---|
| `packages/api/src/contracts/services.ts` | The exact callable surface a client has today. |
| `packages/api/src/contracts/events.ts` | Wire envelope consumed by any projection. |
| `packages/core/src/composition/create-core.ts` | What is actually wired vs stubbed; event redaction. |
| `packages/core/src/sessions/manager.ts` | Existing history/append/close behaviour to expose. |
| `packages/core/src/providers/service.ts` | Streaming, usage, default connection, test connection. |
| `packages/runtime/src/events/{types,bus}.ts` | Event names, payloads, ordering, backpressure. |
| `packages/runtime/src/llm/{adapter,streaming}.ts` | Delta types and terminal-gap evidence. |
| `packages/providers/src/vault/store.ts` | Credential storage semantics. |
| `packages/persistence/src/schema/core.ts` | Session/message shape and FK deletion constraint. |
| `apps/tui/src/store/{state,store}.ts` | Projection and batching patterns worth porting. |
| `scripts/boundary-check.mjs` | Package registration required for a new app. |
| `ROADMAP.md` §12–13, `docs/milestones/M8.md` | Existing TUI and deferred desktop plan/ADR-006. |

## 8. Separate facts from assumptions

**Verified:** all rows in §3 marked Reusable/Adaptable were read in source. API surface, event names,
schema, FK behaviour, vault API, and stub services are directly observed.

**Assumptions (each must be checked during implementation):**
- The loopback HTTP/SSE bridge is acceptable under the target distro's webview/network policy;
  fallback is NDJSON over sidecar stdio relayed by Rust (see TD-03).
- React + Vite is acceptable as a *new* frontend dependency set (React 19 is already in the
  workspace, but no Vite/webview toolchain exists yet).
- A single default `openai-compatible` provider definition created through the existing
  `definitions.create()` flow is sufficient for MVP model configuration.
- Packaged sidecar binary naming (`-<target-triple>`) works on the chosen x86_64 Linux build host.
