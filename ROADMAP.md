# ROADMAP.md — Conduit

> Implementation plan for Conduit, a local-first multi-agent coding orchestration platform.
> Source of truth for **what to implement, in what order, and which tasks can run concurrently**.
> Working rules live in [`AGENTS.md`](./AGENTS.md); architecture lives in
> [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md); one-page per-milestone briefs live in
> [`docs/milestones/`](./docs/milestones/).

## 1. Purpose and scope

This roadmap takes the product reference (multi-agent coding environment spec) and turns it into
an explicit, agent-executable implementation plan:

- **Phase 0** scaffolds the repository so that every later task has a stable place to live.
- **Milestones 1–8** mirror the reference roadmap, each broken into **task specs** with scope,
  deliverables, testable acceptance criteria, and dependencies.
- Work inside each milestone is organized into **lanes** — independent workstreams that different
  agents can own simultaneously in separate Git worktrees, joined by explicit integration tasks.
- The **MVP gate** is Milestone 7 join task `M7-J1`; Milestone 8 is post-MVP expansion.

## 2. How to read this roadmap

**Task ID convention**

| Pattern | Meaning | Example |
|---|---|---|
| `P0-Tn` | Phase 0 setup task | `P0-T1` |
| `M{m}-L{X}-T{n}` | Milestone task, lane X, task n | `M3-LC-T2` |
| `M{m}-J{n}` | Join/integration task at milestone end | `M4-J1` |

Lanes: `LA` = Lane A, `LB` = Lane B, `LC` = Lane C, `LD` = Lane D.

**Every task spec has five fields**

| Field | Meaning |
|---|---|
| **Depends on** | Tasks that must be complete (merged, tests green) before this one starts |
| **Parallel with** | Tasks it may run alongside — no shared files, no contract conflicts |
| **Scope** | Exactly what to implement (and what NOT to implement) |
| **Deliverables** | Packages/files produced |
| **Acceptance** | Testable criteria; each criterion must trace to a test (AGENTS.md §9) |

**Status markers** (kept updated in this file and in the milestone briefs):

- `[ ]` not started · `[~]` in progress · `[x]` done · `[!]` blocked (note the reason inline)

## 3. Concurrency model for agentic implementation

This is how multiple agents implement Conduit at the same time without stepping on each other —
by dogfooding Conduit's own workspace model:

1. **One lane = one agent = one Git worktree.** Branch per task: `m{m}-lane-{x}/{task-id}`.
   Path ownership is explicit per task; a lane never edits another lane's packages.
2. **Contract-first.** The earliest task(s) in each milestone (Lane A, "contracts") produce the
   types, Zod schemas, and interfaces every other lane codes against. Contract tasks are on the
   critical path and start first; contract changes after lanes start require a join-task review.
3. **Lane start conditions.** A lane starts only when every task in its "Depends on" is complete.
   Within a milestone this means lanes start at staggered offsets — this is expected and stated
   per milestone in the lane map.
4. **Join tasks.** Every milestone ends with join tasks that merge lanes, wire everything
   together, run the milestone gate test, and update docs. Join tasks are done by the integration
   agent after all lanes report done.
5. **Milestone gate discipline.** A milestone's join task passing its acceptance test is the only
   criterion for starting the next milestone — with one exception: M4 and M5 both depend only on
   M3 and run **fully in parallel** (§4).
6. **Early-start exception.** `M7-LA-T1`/`T2` (TUI shell and command palette) may start after
   `M1-J1` because they depend only on the API contract, not on agent features. Everything else
   in M7 waits for M6.

## 4. Milestone dependency graph (DAG)

**Global DAG (milestone level):**

```
P0 ──► M1 ──► M2 ──► M3 ──┬──► M4 ──┬──► M6 ──► M7 ──► M8 (post-MVP)
                          └──► M5 ──┘
                          (M4 ∥ M5)        (M7-LA may early-start after M1-J1)
```

| Milestone | Depends on | Lanes | Parallelism |
|---|---|---|---|
| P0 — Repo scaffold | — | single setup agent | none |
| M1 — Foundation | P0 | A/B/C | A first, then B ∥ C |
| M2 — Providers & LLM runtime | M1 | A/B/C | B ∥ C after A contracts |
| M3 — Single-agent execution | M2 | A/B/C/D | B ∥ C ∥ D after A contracts |
| M4 — Subagents & orchestration | M3 | A/B/C | **fully parallel with M5** |
| M5 — Git workspace isolation | M3 | A/B/C | **fully parallel with M4** |
| M6 — Teams, tools, skills, MCP | M4 + M5 | A/B/C/D | B ∥ C ∥ D after A contracts |
| M7 — TUI | M6 (shell: M1) | A/B/C/D | B ∥ C ∥ D after A shell |
| M8 — Browser & desktop | M6 | A/B | A ∥ B after M6-J1 |

## 5. Phase 0 — Repository scaffold

**Deliverable:** an empty but fully tooled monorepo that any agent can build, test, and lint in.

**Lane:** single setup agent (no parallelism — this is the seed everything grows from).

#### P0-T1 — Initialize monorepo and toolchain `[x]`
**Depends on** — · **Parallel with** —
**Scope:** Create `pnpm-workspace.yaml`, root `package.json` (private, packageManager pinned),
`tsconfig.base.json` (strict, ESM, `NodeNext`, path aliases for `@conduit/*`), ESLint flat config
with `no-floating-promises` and import rules, Prettier, Vitest workspace config, `.gitignore`,
`.editorconfig`, `.nvmrc` (Node 24), `engines` field. Initialize git.
**Deliverables:** root config files listed above.
**Acceptance:** (a) `pnpm install` succeeds on a clean checkout; (b) `pnpm typecheck`, `pnpm lint`,
`pnpm test` all pass on an empty workspace; (c) Node version < 24 fails with a clear engine error.
**Result:** pnpm workspace, strict NodeNext TypeScript, ESLint (`no-floating-promises` + import
rules), Prettier, Vitest projects, `.nvmrc`/`engines`, and git are in place; install/typecheck/lint/test
pass (verified on Node 26; `engine-strict=true` enforces the Node ≥ 24 floor).

#### P0-T2 — Package skeletons and boundary checker `[x]`
**Depends on** P0-T1 · **Parallel with** —
**Scope:** Create every workspace package from the monorepo map (AGENTS.md §4) with `package.json`
(name `@conduit/<pkg>`, ESM exports, `src/index.ts` entry), a trivial smoke test each, and a
`scripts/boundary-check.mjs` that parses package.json dependencies and fails on any dependency
direction violating AGENTS.md §5. Wire it as `pnpm boundary:check` and into `pnpm lint`.
**Deliverables:** 11 package skeletons + `scripts/boundary-check.mjs` + root scripts.
**Acceptance:** (a) `pnpm build && pnpm test` green across all packages; (b) boundary check passes;
(c) adding a fake illegal dependency makes boundary check fail (proven by a test).
**Result:** all 11 packages have entrypoints, smoke tests, and §5 dependency declarations; boundary
checker is wired into `pnpm lint`, passes on the real workspace, and its unit + integration tests
prove illegal directions are rejected.

#### P0-T3 — Docs and conventions wired `[x]`
**Depends on** P0-T1 · **Parallel with** P0-T2
**Scope:** Commit `AGENTS.md`, `ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/PRINCIPLES.md`,
`docs/milestones/` into the repo; add a short `README.md` pointing to AGENTS.md; add the full
script set from AGENTS.md §6 including `db:generate`/`db:migrate` stubs (Drizzle CLI wired to
`packages/persistence`, schema file may be empty until M1).
**Deliverables:** `README.md`, `docs/**`, script wiring in root `package.json`.
**Acceptance:** (a) a fresh agent can find AGENTS.md from the README in one hop; (b) all commands
in AGENTS.md §6 exist and run (db commands may no-op); (c) CI-style composite check
`pnpm verify` = typecheck + lint + boundary + test runs green.
**Result:** README points to AGENTS.md in one hop, docs live at `docs/**` and `docs/milestones/**`,
every §6 script runs (db/dev commands are documented no-op stubs until M1/M7), and `pnpm verify` is green.

**Phase 0 gate:** `pnpm verify` green; docs committed; boundary checker proven to reject violations.

## 6. Milestone 1 — Foundation and architecture

**Deliverable:** a working core without a TUI — domain types, persistence, event bus, project and
session management, and the application API contract (reference Milestone 1).

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Contracts | Domain types + schemas, event bus, error model | LA-T1 → LA-T3 | after P0 gate |
| B — Persistence | SQLite bootstrap, schema, repositories, artifacts | LB-T1 → LB-T3 | after LA-T1 |
| C — Services & API | Projects, sessions, application API contract | LC-T1 → LC-T3 | LC-T1 after LA-T1; LC-T2 after LB-T2; LC-T3 after LA-T3 |
| Join | Composition root + integration suite | J1, J2 | after all lanes |

**Critical path:** P0 → LA-T1 → LB-T2 → LC-T2 → J1.

#### M1-LA-T1 — Domain model types and Zod schemas `[x]` `Lane A`
**Depends on** P0-T2 · **Parallel with** P0-T3 · **Unblocks** LB-T1, LC-T1
**Scope:** Define all domain entities (reference §2, §10.1) as types + Zod schemas: `Agent`,
`Session`, `Message`, `Task` + task states, `Run` + execution lifecycle states, `Team`,
`TeamMember`, `Workspace`, `Project`, `ProviderDefinition`, `ProviderConnection`, `ModelRef`,
`ToolDefinitionMeta`, `SkillMeta`, `PermissionRule`, `SpawnAgentInput`. Prefixed string IDs
(`agent_`, `sess_`, `task_`, `run_`, `team_`, `ws_`, `proj_`, `conn_`, `prov_`, `msg_`) and
`created_at`/`updated_at` on everything. Doc comments state the invariants (Agent ≠ Session ≠ Task).
**Deliverables:** `packages/shared/src/types/*.ts`, `packages/shared/src/schemas/*.ts`,
`packages/shared/src/ids.ts`.
**Acceptance:** (a) every schema round-trips a valid fixture and rejects an invalid one in unit
tests; (b) Agent/Session/Task/Run are distinct non-mergeable types; (c) typecheck + boundary green.
**Result:** Domain entities, Zod schemas, and prefixed IDs live in `packages/shared`; fixtures round-trip and invalid shapes are rejected; Agent/Session/Task/Run stay distinct.

#### M1-LA-T2 — Typed event bus `[x]` `Lane A`
**Depends on** M1-LA-T1 · **Parallel with** LB-T1, LC-T1
**Scope:** In-process typed event bus (reference §5, ADR-004): typed event map, publish/subscribe,
`AsyncIterable` subscription interface, per-subscriber bounded buffers with drop-oldest policy, a
batching helper (configurable window, e.g. 50–100 ms) for streaming deltas, `dispose()` that
flushes and closes subscribers. No external broker dependencies.
**Deliverables:** `packages/runtime/src/events/*` + unit tests.
**Acceptance:** (a) ordered delivery per subscriber under concurrent publishers; (b) slow consumer
exercises backpressure without unbounded memory growth (test with 10k events); (c) batching helper
coalesces N deltas into one emission within the window.
**Result:** Typed in-process `EventBus` with ordered delivery, bounded drop-oldest buffers (10k-event test), `streamAll`, window batching, and flush-on-dispose.

#### M1-LA-T3 — Error model and structured results `[x]` `Lane A`
**Depends on** M1-LA-T1 · **Parallel with** LB-T1, LC-T1
**Scope:** `ConduitError` base + hierarchy: `DomainError`, `ProviderError` (auth, rate-limit,
network, aborted), `ToolError`, `PermissionError`, `CancellationError`; error codes registry;
`Result<T, E>` envelope for tool outcomes; Zod schema for serializing errors into event payloads.
**Deliverables:** `packages/shared/src/errors/*`.
**Acceptance:** (a) each error class round-trips through its Zod schema; (b) cancellation is
distinguishable from failure in serialized form; (c) no `throw` of non-Error values anywhere
(lint rule passes).
**Result:** `ConduitError` hierarchy, code registry, `Result<T,E>` envelope, and serialized-error schema; cancellation is distinct; `no-throw-literal` enforced by lint.

#### M1-LB-T1 — SQLite + Drizzle bootstrap `[x]` `Lane B`
**Depends on** M1-LA-T1 · **Parallel with** LA-T2, LA-T3, LC-T1
**Scope:** Set up Drizzle + `better-sqlite3` in `packages/persistence`: connection factory (WAL
mode, foreign keys on), data-directory layout (`<dataDir>/conduit.db`, `artifacts/`, `logs/`),
drizzle-kit migration tooling wired to `pnpm db:generate` / `db:migrate`, migration runner.
**Deliverables:** `packages/persistence/src/db/*`, drizzle config, first empty migration.
**Acceptance:** (a) fresh data dir migrates cleanly; (b) WAL and FK enforcement verified by test;
(c) two connections to the same file do not corrupt state (smoke test).
**Result:** WAL/FK SQLite bootstrap on Node `node:sqlite` + Drizzle, data-dir layout, generated migration, and applied-migration test (see ADR-007).

#### M1-LB-T2 — Schema and repositories `[x]` `Lane B`
**Depends on** M1-LB-T1 · **Parallel with** LA-T2, LA-T3, LC-T1
**Scope:** Tables (AGENTS.md §8 conventions): `projects`, `agents`, `sessions`, `messages`,
`tasks`, `runs`, `teams`, `team_members`, `workspaces`, `provider_definitions`,
`provider_connections`, `tool_executions`, `usage_records`, `approvals`, `artifacts`. One
repository module per aggregate with typed CRUD + list/query helpers; indexes on
session→messages, task→runs, agent→sessions; soft-delete flags on `agents`/`provider_connections`.
**Deliverables:** `packages/persistence/src/schema/*.ts`, `packages/persistence/src/repos/*.ts`.
**Acceptance:** (a) CRUD round-trip tests for every aggregate; (b) FK constraints reject orphaned
rows; (c) usage/tool-execution tables reject `UPDATE`/`DELETE` via trigger or repo-layer guard.
**Result:** 15 Drizzle tables and one typed repository per aggregate with indexes, soft deletes, append-only guards, and FK rejection tests.

#### M1-LB-T3 — Filesystem artifact store `[x]` `Lane B`
**Depends on** M1-LB-T1 · **Parallel with** LB-T2 (different paths), LA-T2, LA-T3
**Scope:** Content-addressed blob store under `<dataDir>/artifacts/` (sha256 keying), with DB
pointer records in `artifacts` (path, size, mime, owner session/run). API: put, get, stat, delete
orphans (GC sweep). Used later for screenshots, exports, large tool outputs.
**Deliverables:** `packages/persistence/src/artifacts/*`.
**Acceptance:** (a) put/get round-trip with integrity check; (b) GC removes unreferenced blobs and
never removes referenced ones; (c) works when data dir is relocated (relative path handling).
**Result:** sha256 content-addressed artifact store with pointer rows, integrity checks, orphan GC, and relocated-data-dir test.

#### M1-LC-T1 — Project detection and registration `[x]` `Lane C`
**Depends on** M1-LA-T1 · **Parallel with** LB-T1, LB-T3
**Scope:** Service + repo wiring to detect a Git repository from a path (uses `git rev-parse`),
register a `Project` record (canonical path, default branch, name), list/unregister, re-register
idempotently. No worktree logic yet (that is M5).
**Deliverables:** `packages/workspace/src/projects/*` (or `packages/core` service + `packages/workspace`
detection util).
**Acceptance:** (a) fixture repo detected and registered; (b) re-registering the same path updates
rather than duplicates; (c) non-Git directory produces a typed error.
**Result:** Git detection util in `packages/workspace` plus a core registration service: fixture detection, idempotent re-registration, typed non-Git error.

#### M1-LC-T2 — Session manager `[x]` `Lane C`
**Depends on** LA-T1, LB-T2 · **Parallel with** LA-T2, LA-T3, LC-T3
**Scope:** Create/list/resume/close sessions; append messages; bind session ↔ agent definition
(one definition → many concurrent sessions enforced nowhere, supported everywhere); session state
query. Emits `session.*` events on the bus. No LLM calls in this task.
**Deliverables:** `packages/core/src/sessions/*`.
**Acceptance:** (a) persistence round-trip: create → append → reload → identical history;
(b) two concurrent sessions of one agent work independently; (c) `session.*` events observed
on the bus during operations.
**Result:** Async session manager: history survives a fresh manager, two sessions of one agent stay independent, and `session.*` events are observed.

#### M1-LC-T3 — Application API contract `[x]` `Lane C` *(contract — freezes at this task)*
**Depends on** LA-T1, LA-T2, LA-T3 · **Parallel with** LB-T2, LB-T3
**Scope:** The typed API that every future client codes against (reference §4.7, ARCHITECTURE §5):
service interfaces (agents, sessions, tasks, runs, teams, providers, models, tools, skills,
workspaces, approvals, usage, projects) + event-stream shape (`AsyncIterable<ConduitEvent>`) +
Zod envelope schemas. Implement an in-process adapter backed by a stub core so the contract is
importable and testable before services exist. Changes after M1 require join-task review.
**Deliverables:** `packages/api/src/contracts/*`, `packages/api/src/inprocess.ts`.
**Acceptance:** (a) contract compiles standalone against `@conduit/shared` types only;
(b) in-process adapter passes a smoke test for every service group; (c) event envelope schema
round-trips; (d) documented in `docs/ARCHITECTURE.md` §5.
**Result:** Frozen 16-group typed API contract, Zod event envelope, stub core, and in-process adapter; documented in ARCHITECTURE §5.

#### M1-J1 — Composition root and persistence gate `[x]` `Join`
**Depends on** LA-T1..T3, LB-T1..T3, LC-T1..T3 · **Parallel with** —
**Scope:** `createConduitCore(options)` composition root in `packages/core` wiring repos, services,
event bus, and the in-process API adapter. Kill-and-restart persistence test: boot core, create
agent/session/task, destroy process, boot again, verify state and history intact.
**Deliverables:** `packages/core/src/composition/*`, `apps/cli/src/commands/verify-core.ts`.
**Acceptance:** (a) restart test passes (acceptance criterion 10 of the MVP); (b) `conduit
verify-core` CLI command exits 0 on a fresh data dir; (c) no package boundary violations.
**Result:** `createConduitCore()` wires repos/services/events; close-and-reboot persistence gate passes; `conduit verify-core` reports 16 service groups.

#### M1-J2 — Integration suite and docs `[x]` `Join`
**Depends on** M1-J1 · **Parallel with** —
**Scope:** Cross-package integration suite (services + repos + events together); finalize
`docs/ARCHITECTURE.md` §3 entity model with the implemented schema; tick ROADMAP + M1 brief.
**Deliverables:** `packages/core/__integration__/*`, docs updates.
**Acceptance:** (a) `pnpm test:integration` green; (b) ARCHITECTURE §3 matches shipped schema;
(c) all M1 checkboxes ticked.
**Result:** Cross-package integration suite green (restart + services/repos/events); ARCHITECTURE §3 now matches the shipped schema; all M1 checkboxes ticked.

**Milestone 1 gate:** `M1-J1` restart test + `M1-J2` integration suite green.

## 7. Milestone 2 — Provider and LLM runtime

**Deliverable:** send prompts and receive streaming responses through different providers, with
multiple named connections of the same provider type (reference Milestone 2, §2.1).

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Registry & credentials | Provider registry, connections CRUD, vault, model registry | LA-T1 → LA-T3 | after M1 gate |
| B — Adapters | Adapter interface, OpenAI-compatible, OpenCode, retries | LB-T1 → LB-T3 | after LA-T1 |
| C — Usage & streaming | Token/cost accounting, streaming event pipeline | LC-T1 → LC-T2 | LC-T1 after LA-T3; LC-T2 after LA-T2 |
| Join | Wire into API, connection testing, integration tests | J1, J2 | after all lanes |

**Design rules:** never use the provider type as an ID; `ProviderDefinition` vs
`ProviderConnection` are separate entities; AI SDK types stay inside adapters (ADR-002).

#### M2-LA-T1 — Provider registry and connection CRUD `[x]` `Lane A`
**Depends on** M1-J2 · **Parallel with** — (unblocks LB-T1, LC-T1)
**Scope:** Registry service + repos for `ProviderDefinition` (type metadata, capabilities of the
protocol) and `ProviderConnection` (unique ID, display name, base URL, credential ref, model list,
default flag, provider-specific request config). Operations: create, edit, duplicate, delete
(soft when referenced), set default connection/model, list, get. Validation via M1 schemas.
**Deliverables:** `packages/providers/src/registry/*`, repos updates in `packages/persistence`.
**Acceptance:** (a) two connections of the same type with different names coexist and are
independently configurable; (b) duplicate names rejected per uniqueness rule; (c) delete is soft
when sessions/agents reference the connection.
**Result:** ProviderDefinition/Connection split preserved; two same-type named connections coexist, duplicate names are rejected, and delete is soft.

#### M2-LA-T2 — Credential vault `[x]` `Lane A`
**Depends on** M2-LA-T1 · **Parallel with** LA-T3, LB-T2 research, LC-T1
**Scope:** Credential storage isolated from the DB (OS keychain if available, else encrypted file
with `0600`); credentials referenced by ID from connections; redaction middleware applied to all
event payloads, logs, and API responses. Decision recorded as an ADR in `docs/ARCHITECTURE.md`.
**Deliverables:** `packages/providers/src/vault/*`, redaction util in `packages/shared`.
**Acceptance:** (a) serialized events/logs/API payloads never contain a stored secret (test greps
full payload dumps for the credential value); (b) vault survives app restart; (c) ADR recorded.
**Result:** Encrypted 0600 vault with opaque `cred_` refs plus `redactSecrets`; event payloads are redacted at the API stream; ADR-008 recorded.

#### M2-LA-T3 — Model registry and capabilities `[x]` `Lane A`
**Depends on** M2-LA-T1 · **Parallel with** LA-T2, LB-T2 research, LC-T1
**Scope:** Manual model entry per connection: model name, parameters (temperature, max tokens,
top_p, …), capability metadata (context window, tool calling, vision, streaming). Queries:
"models of connection X", "models supporting tool calling". No remote model listing APIs — manual
entry only in MVP (reference §2.1).
**Deliverables:** `packages/providers/src/models/*`.
**Acceptance:** (a) capability flags gate downstream behavior (test asserts a tool-calling query);
(b) invalid parameter combos rejected with field errors; (c) per-agent defaults resolvable
(referencing M1 types).
**Result:** Manual model registry with Zod-validated parameters/capabilities, tool-calling gating, and per-agent default resolution.

#### M2-LB-T1 — Adapter interface + OpenAI-compatible adapter `[x]` `Lane B`
**Depends on** M1-J2, M2-LA-T1 · **Parallel with** LA-T2, LA-T3, LC-T1, LB-T2 research
**Scope:** Define `ProviderAdapter` interface in `packages/runtime/src/llm/adapter.ts`
(`streamChat`, `complete`, `listModels`, `testConnection`, capability introspection). Implement
the OpenAI-compatible adapter in `packages/providers/openai-compatible/` on the Vercel AI SDK:
SSE streaming, tool-call deltas, usage extraction, per-connection base URL/auth, provider-specific
request config passthrough. AI SDK types never cross the package boundary (ADR-002).
**Deliverables:** `packages/runtime/src/llm/adapter.ts`, `packages/providers/openai-compatible/*`,
recorded HTTP fixtures under `__fixtures__/`.
**Acceptance:** (a) streaming tokens + tool calls replayed from recorded fixtures with zero
network; (b) provider errors map to the M1 error taxonomy (auth/rate-limit/network/aborted);
(c) boundary check proves no AI SDK types exported from the entrypoint.
**Result:** `ProviderAdapter` contract in runtime; AI SDK v7 OpenAI-compatible adapter with recorded-fetch fixtures, usage, tool deltas, and error mapping; boundary check enforces ADR-002.

#### M2-LB-T2 — OpenCode integration adapter `[x]` `Lane B`
**Depends on** M1-J2, M2-LA-T1 · **Parallel with** LA-T2, LA-T3, LC-T1, LB-T1
**Scope:** **Research first:** verify current OpenCode Console / OpenCode Zen documentation and
account flows (reference §2.1, §4.8); write findings into the M2 brief. Then implement the adapter
behind the same `ProviderAdapter` interface, treating Console and Zen as distinct product concepts
if their APIs/flows differ. If the official API is not yet stable, ship the adapter behind a
feature flag with documented open questions instead of guessing.
**Deliverables:** research notes in `docs/milestones/M2.md`, `packages/providers/opencode/*`.
**Acceptance:** (a) research notes cite the official docs actually consulted; (b) adapter passes
fixture-based tests for the verified endpoints; (c) any unverified behavior is explicitly flagged
in code comments and the brief — nothing invented.
**Result:** Official OpenCode docs verified (Console/Go gateway URLs, `oc_sk_` keys, session header, free-tier 403); Console/Go profiles shipped over the same adapter, Zen behind a feature flag with no invented endpoints.

#### M2-LB-T3 — Retry, backoff, and error taxonomy mapping `[x]` `Lane B`
**Depends on** M2-LB-T1 · **Parallel with** LA-T3, LC-T1, LC-T2
**Scope:** Retry policy (exponential backoff + jitter, per-error-class rules: retry on
rate-limit/network, never on auth, honor `Retry-After`), request timeouts, abort propagation into
adapter streams, structured error payloads for the event stream.
**Deliverables:** `packages/runtime/src/llm/retry.ts`, adapter wiring.
**Acceptance:** (a) unit tests for the retry decision matrix; (b) abort mid-stream terminates
within a bounded time; (c) retried request counts reflected in usage records.
**Result:** Runtime retry policy: exponential backoff with jitter, rate-limit/network only, no auth retries, abort propagation, and attempt counts attributed to usage.

#### M2-LC-T1 — Token usage and cost accounting `[x]` `Lane C`
**Depends on** LA-T1, LA-T3, LB-T1 · **Parallel with** LB-T2, LB-T3, LC-T2
**Scope:** Per-request usage records (append-only `usage_records`): connection, model,
prompt/completion/cached tokens, cost, duration, run/session linkage, retry attribution. Aggregate
queries: totals per day/session/agent/connection. Placeholder per-token pricing table (user-editable).
**Deliverables:** `packages/providers/src/usage/*` or `packages/runtime/src/usage/*`, repo updates.
**Acceptance:** (a) usage persisted for every streaming request incl. retries; (b) aggregates
match the sum of rows (property-based test); (c) rows are append-only (guard test).
**Result:** Append-only `usage_records` extended with model/cost/duration/retry fields; per-request records including retries and aggregate totals verified.

#### M2-LC-T2 — Streaming event pipeline `[x]` `Lane C`
**Depends on** LA-T2, LB-T1 · **Parallel with** LC-T1, LB-T3
**Scope:** Normalize adapter deltas into `stream.*` events (`text.delta`, `toolcall.delta`,
`toolcall.end`, `usage`, `error`) on the event bus, using the M1 batching helper; expose through
the API event stream contract; keep runtime state out of React concerns (no per-token array
rebuilds — batch + stable keys documented).
**Deliverables:** `packages/runtime/src/llm/streaming.ts`, `packages/api` wiring.
**Acceptance:** (a) event ordering preserved end-to-end (fixture replay test); (b) batching
bounds emissions (10k-token fixture produces < 200 `text.delta` events at default window);
(c) envelope schemas validate.
**Result:** Adapter deltas normalized into `stream.*` events on the M1 bus; batching bounds 10k-token fixtures to a single emission.

#### M2-J1 — Provider gate: two connections end-to-end `[x]` `Join`
**Depends on** LA-T1..T3, LB-T1..T3, LC-T1..T2 · **Parallel with** —
**Scope:** Minimal `complete(prompt)` and `stream(prompt)` services in `packages/core` consumed
via the API; "test connection" operation with actionable error reporting (wrong key, bad base URL,
model not found produce distinct messages). Wire default-connection fallback.
**Deliverables:** `packages/core/src/providers/*`, `apps/cli/src/commands/test-connection.ts`.
**Acceptance:** (a) MVP criterion 1 proven in integration test: two OpenAI-compatible connections
with different names both complete a prompt against fixtures; (b) connection test reports each
failure class distinctly; (c) usage and events recorded for both.
**Result:** Core provider services (complete/stream/testConnection) wired via the API; two named connections complete against fixtures; `conduit test-connection` reports distinct failure classes.

#### M2-J2 — Integration tests and docs `[x]` `Join`
**Depends on** M2-J1 · **Parallel with** —
**Scope:** Full M2 integration suite; update ARCHITECTURE §2/§4/§5 for the provider layer; tick
ROADMAP + M2 brief.
**Deliverables:** `packages/core/__integration__/providers/*`, docs updates.
**Acceptance:** (a) `pnpm test:integration` green; (b) docs updated; (c) M2 checkboxes ticked.
**Result:** M2 integration suite green; ARCHITECTURE §2/§4/§5 updated; research notes and ADR-008 recorded; all M2 checkboxes ticked.

**Milestone 2 gate:** `M2-J1` two-connection test + `M2-J2` suite green.

## 8. Milestone 3 — Single-agent execution

**Deliverable:** one fully functional coding agent — definitions, sessions, execution loop, tool
registry, permissions, cancellation (reference Milestone 3, §2.2, §2.5).

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Agent config | Definitions CRUD, config resolution/inheritance | LA-T1 → LA-T2 | after M2 gate |
| B — Execution engine | Agent loop, lifecycle, cancellation, observability | LB-T1 → LB-T3 | after LA-T1 |
| C — Tools | Tool registry + filesystem/terminal/git/search tools | LC-T1 → LC-T4 | after LA-T1 (LC-T1 is the contract for LD) |
| D — Permissions | Policy model + approval flow | LD-T1 → LD-T2 | after LC-T1 contract |
| Join | End-to-end single-agent run | J1, J2 | after all lanes |

**Critical path:** M2 → LA-T1 → LB-T1 → LB-T2 → J1.

#### M3-LA-T1 — Agent definition manager `[x]` `Lane A`
**Depends on** M2-J2 · **Parallel with** — (unblocks LB-T1, LC-T1)
**Scope:** CRUD + duplicate for agent definitions (reference §2.2 fields): ID/name/description,
system prompt, provider connection ID + model ref, model parameters, enabled tools + skills,
permission rules, execution config (timeouts, budgets), optional manager/parent relation field
(for M4/M6). Validation with field-level errors; soft delete when sessions exist.
**Deliverables:** `packages/core/src/agents/*`.
**Acceptance:** (a) invalid config (unknown connection, unknown tool) rejected with precise field
errors; (b) duplicate creates an independent definition; (c) one definition serves multiple
concurrent sessions (LC-T2 dependency proven).
**Result:** AgentManager CRUD/duplicate with field-level validation and soft delete; one definition serves multiple tracked sessions.

#### M3-LA-T2 — Config resolution and inheritance rules `[x]` `Lane A`
**Depends on** M3-LA-T1 · **Parallel with** LB-T1, LC-T1, LC-T2
**Scope:** Effective-config resolver: agent defaults → task overrides → future spawn overrides;
explicit semantics for omitted fields (omission means "inherit from definition", never "copy
parent runtime value" — fresh-context rule for M4). Unit-test the full resolution matrix.
**Deliverables:** `packages/core/src/agents/resolution.ts`.
**Acceptance:** (a) resolution matrix (defaults × overrides × omissions) fully covered by tests;
(b) resolver is pure (no IO) and documented; (c) spawn-override path compile-ready for M4.
**Result:** Pure `resolveAgentConfig` (defaults × task overrides × spawn overrides) with omission-inherits semantics; full matrix tested.

#### M3-LB-T1 — Agent execution loop `[x]` `Lane B`
**Depends on** LA-T1, M2-J1 · **Parallel with** LA-T2, LC-T1, LC-T2, LD-T1
**Scope:** The runtime loop (reference §10.3): prompt → provider stream → accumulate tool-call
deltas → execute tools (via LC-T1 registry once available; scripted fake tools until then) → feed
structured results back → loop until stop condition. System prompt assembly, message recording
per turn, run creation per execution attempt. Works against the M2 fake/fixture providers in tests.
**Deliverables:** `packages/runtime/src/execution/loop.ts` + engine service in `packages/core`.
**Acceptance:** (a) scripted two-step tool loop completes and persists full message history;
(b) loop stops on provider stop condition, max-iterations, and abort; (c) run record links
session + task + usage.
**Result:** Runtime loop records every turn, links runs to session/task/usage, and stops on provider stop, max iterations, or abort.

#### M3-LB-T2 — Execution lifecycle, cancellation, timeouts `[x]` `Lane B`
**Depends on** M3-LB-T1 · **Parallel with** LC-T2, LC-T3, LD-T1
**Scope:** Run state machine CREATED → QUEUED → RUNNING{STREAMING | WAITING_FOR_TOOL |
WAITING_FOR_APPROVAL | WAITING_FOR_CHILD} → COMPLETED/FAILED/CANCELLED with transition events;
`AbortSignal` end-to-end (loop, provider stream, tools); per-phase timeouts; resumable history.
**Deliverables:** `packages/runtime/src/execution/lifecycle.ts`.
**Acceptance:** (a) cancel mid-stream terminates within 1 s and lands CANCELLED with partial
history preserved; (b) every transition emits `run.*` events and persists; (c) illegal
transitions rejected by the state machine (table-driven tests).
**Result:** Table-driven `RunLifecycle` persists and publishes every transition; cancellation lands CANCELLED with partial history preserved.

#### M3-LB-T3 — Observability hooks `[x]` `Lane B`
**Depends on** M3-LB-T1 · **Parallel with** LC-T2, LC-T3, LD-T1
**Scope:** Emit the full execution event set (`run.*`, `tool.*`, `stream.*`, `permission.*`) with
structured Pino logs; tool invocation + approval + usage + failure-reason recording (reference
§3: observability is foundational); queries for execution history.
**Deliverables:** `packages/runtime/src/execution/observability.ts`, history queries in `packages/core`.
**Acceptance:** (a) a scripted run yields a complete, ordered event transcript assertable in
tests; (b) failure reasons recorded for failed runs; (c) no secrets in any emitted payload
(reuse M2 redaction tests).
**Result:** Pino event/observability layer with ordered transcripts, failure reasons, and redacted payloads.

#### M3-LC-T1 — Tool registry and executor `[x]` `Lane C` *(contract for Lane D and M4/M6)*
**Depends on** LA-T1, M2-J1 · **Parallel with** LB-T1, LD-T1 (against this contract)
**Scope:** Tool registry + executor per reference §2.5: `ToolDefinition` (id, name, description,
JSON Schema input, execute) with Zod-validated inputs, structured outputs, per-execution timeout +
cancellation, tool execution history records, per-agent access-check hook, register/unregister
API. This interface is the contract that permissions (LD), delegation tools (M4), custom tools
(M6-LB) and MCP (M6-LD) plug into — changes need join review.
**Deliverables:** `packages/tools/src/registry/*`, `packages/tools/src/executor/*`.
**Acceptance:** (a) registry contract tests: register → validate → execute → history recorded;
(b) schema-invalid input rejected before `execute` is called; (c) timeout kills a hanging tool
and surfaces a typed ToolError.
**Result:** Frozen tool registry/executor contract: Zod validation, timeout, cancellation, typed errors, history, and access hook.

#### M3-LC-T2 — Filesystem tools `[x]` `Lane C`
**Depends on** M3-LC-T1, LA-T2 · **Parallel with** LB-T2, LB-T3, LC-T3, LC-T4
**Scope:** `fs.read`, `fs.write`, `fs.edit` (search/replace with diff output), `fs.list`,
`fs.search` (glob + grep). Path confinement: every path resolves inside the session's workspace
root (temp dir until M5 worktrees exist); escape attempts rejected with typed errors. Structured
diff/line-number outputs sized for context windows.
**Deliverables:** `packages/tools/src/builtin/filesystem/*`.
**Acceptance:** (a) each tool passes behavioral tests on fixture trees; (b) path escape (`../`,
absolute outside root, symlink escape) rejected by tests; (c) edits produce a machine-readable
diff and never exceed output limits.
**Result:** fs.read/write/edit/list/search with lexical + symlink path confinement and bounded machine-readable diffs.

#### M3-LC-T3 — Terminal tool `[x]` `Lane C`
**Depends on** M3-LC-T1, LA-T2 · **Parallel with** LB-T2, LB-T3, LC-T2, LC-T4
**Scope:** `term.exec`: run a command in the workspace root with timeout, output capture (stdout/
stderr combined, bounded), exit code, working dir, env allowlist; kill process tree on timeout/
abort; approval hook consulted before execution (LD-T2 when available, auto-ask default).
**Deliverables:** `packages/tools/src/builtin/terminal/*`.
**Acceptance:** (a) long-running process killed at timeout with partial output captured; (b) exit
codes and truncation flags correct in structured output; (c) abort propagates (no orphaned
processes — test asserts child gone).
**Result:** term.exec with bounded output, correct exit/truncation flags, and process-tree kill on timeout/abort.

#### M3-LC-T4 — Git and search tools `[x]` `Lane C`
**Depends on** M3-LC-T1, LA-T2 · **Parallel with** LB-T2, LB-T3, LC-T2, LC-T3
**Scope:** `git.status`, `git.diff`, `git.log`, `git.branch` on the native CLI (porcelain output
parsed into structured results); `code.grep` / `code.globs` (ripgrep/glob wrappers, bounded
results). All read-only in this milestone (mutations arrive with worktrees in M5).
**Deliverables:** `packages/tools/src/builtin/git/*`, `packages/tools/src/builtin/search/*`.
**Acceptance:** (a) fixture-repo tests for each command incl. empty-repo edge cases; (b) output
bounded and parseable; (c) git tool failures map to typed errors with stderr excerpts.
**Result:** Read-only git.status/diff/log/branch and code.grep/globs on fixture repos with typed failure mapping.

#### M3-LD-T1 — Permission policy model `[x]` `Lane D`
**Depends on** M3-LC-T1 (contract), LA-T1 · **Parallel with** LB-T1, LB-T2, LC-T2..T4
**Scope:** Per-agent permission rules: `allow / ask / deny` per tool ID with resource patterns
(path globs for filesystem, command patterns for terminal, session scoping); precedence rules
(deny > ask > allow; most-specific wins); evaluation engine pure and unit-testable.
**Deliverables:** `packages/tools/src/permissions/engine.ts`, schema additions in `packages/shared`.
**Acceptance:** (a) decision-matrix unit tests cover precedence + pattern specificity; (b) unknown
tool defaults to deny; (c) engine has zero IO (pure).
**Result:** Pure permission engine: deny > ask > allow, most-specific wins, unknown tools deny; decision matrix tested.

#### M3-LD-T2 — Approval flow and audit `[x]` `Lane D`
**Depends on** M3-LD-T1, LA-T2 · **Parallel with** LC-T2..T4, LB-T2, LB-T3
**Scope:** Approval round-trip over the event bus: `permission.request.raised` → client resolves
via API (`approve`/`deny`, scope: once / always-for-session) → `permission.request.resolved`;
timeout defaults to deny; every decision appended to the audit log (append-only); wired into the
tool executor as a pre-execution gate.
**Deliverables:** `packages/tools/src/permissions/approvals.ts`, API surface in `packages/api`.
**Acceptance:** (a) simulated client round-trip approves/denies correctly over the bus;
(b) timeout → deny within the configured window; (c) every request + decision appears in the
audit table with tool, input hash, and rule that triggered it.
**Result:** Approval round-trip over the bus with once/always scopes, timeout → deny, and append-only audit of every decision.

#### M3-J1 — End-to-end single-agent gate `[x]` `Join`
**Depends on** LA-T1..T2, LB-T1..T3, LC-T1..T4, LD-T1..T2 · **Parallel with** —
**Scope:** Full loop integration test: configured agent (fixture provider) receives a task in a
temp repo; reads a file (fs.read), edits it (fs.edit) behind an approval, runs a command
(term.exec), finishes; conversation + run + usage + approvals persisted; restart preserves
history.
**Deliverables:** `packages/core/__integration__/agent-loop/*`.
**Acceptance:** (a) scripted e2e passes with real fs/term/git tools + fake provider; (b) approval
prompt appears exactly for the configured `ask` tool; (c) restart test shows identical history
(MVP criterion 10); (d) cancellation mid-run test lands CANCELLED.
**Result:** Scripted e2e reads a file, edits behind two approvals, runs a shell command, persists usage/history, restarts cleanly, and cancels.

#### M3-J2 — Docs and API surface for downstream milestones `[x]` `Join`
**Depends on** M3-J1 · **Parallel with** —
**Scope:** Finalize ARCHITECTURE §6 execution pipeline with the real implementation; document the
tool registry + permission contracts (consumed by M4/M6/M7); tick ROADMAP + M3 brief.
**Deliverables:** docs updates, `docs/ARCHITECTURE.md` §6.
**Acceptance:** (a) M4/M6 task specs' referenced contracts all exist in the API; (b) docs updated;
(c) M3 checkboxes ticked.
**Result:** ARCHITECTURE §6 finalized with tool/permission contracts for M4/M6/M7; API exposes agents + approvals; all M3 checkboxes ticked.

**Milestone 3 gate:** `M3-J1` single-agent e2e + `M3-J2` docs green.

## 9. Milestone 4 — Subagents and orchestration *(parallel with M5)*

**Deliverable:** one agent dynamically delegates work to others with independent models, prompts,
sessions, and limits (reference Milestone 4, §2.3). **M4 and M5 both depend only on M3 — run them
with two parallel agents.**

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Delegation tools | spawn-agent + wait-for-agent tools | LA-T1 → LA-T2 | after M3 gate |
| B — Child lifecycle | Parent-child registry, limits, cancellation | LB-T1 → LB-T2 | after M3 gate |
| C — Scheduler | Concurrency pool, aggregation, failure propagation | LC-T1 → LC-T2 | after LA-T1 |
| Join | Delegation e2e | J1, J2 | after all lanes |

#### M4-LA-T1 — spawn-agent tool `[x]` `Lane A`
**Depends on** M3-J2 · **Parallel with** LB-T1
**Scope:** Implement `agent.spawn` as a registered tool using M1 `SpawnAgentInput` (name,
providerId, model, systemPrompt, prompt, parentSessionId, workspaceId, tools, skills — all
optional except identity fields): foreground mode awaits completion; background mode returns the
child session ID immediately. Child config resolution via M3-LA-T2 (fresh context by default;
inheritance only where fields are omitted per schema).
**Deliverables:** `packages/tools/src/builtin/delegation/spawn-agent.ts`.
**Acceptance:** (a) schema validation rejects malformed spawns with actionable errors; (b) child
runs with the explicitly configured provider/model — not the parent's (fixture-provider test);
(c) background mode returns immediately with a live child session ID.
**Result:** `agent.spawn` tool with Zod validation; children run with explicitly configured provider/model and background mode returns a live child session ID.

#### M4-LA-T2 — wait-for-agent tool and structured results `[x]` `Lane A`
**Depends on** M4-LA-T1 · **Parallel with** LB-T2, LC-T1, LC-T2
**Scope:** `agent.wait` tool: block on one or many child sessions (with timeout) and return the
structured child result — child session ID, status, final result, artifacts list, errors (reference
§2.3 response contract). Delivered as a tool result the parent model can consume.
**Deliverables:** `packages/tools/src/builtin/delegation/wait-agent.ts`.
**Acceptance:** (a) parent receives the full structured result on child completion; (b) timeout on
a non-terminating child returns a partial result + status, not a hang; (c) waiting on a failed
child surfaces the child's error payload.
**Result:** `agent.wait` returns structured child results including partial/failed outcomes and timeout handling.

#### M4-LB-T1 — Child session lifecycle `[x]` `Lane B`
**Depends on** M3-J2 · **Parallel with** LA-T1
**Scope:** Parent-child session registry (links persisted), fresh-context guarantee (child sees
no parent transcript unless explicitly requested — which the MVP schema does not offer, so never),
child session resumption/continuation API, `child.*` events for spawn/completion/failure.
**Deliverables:** `packages/core/src/orchestration/children.ts`.
**Acceptance:** (a) parent-child links survive restart; (b) child context isolation proven by
transcript assertion; (c) continuation resumes a finished child session without re-spawning.
**Result:** Persisted parent-child links, fresh-context guarantee, child resumption, and `child.*` events; links survive restart.

#### M4-LB-T2 — Limits and cancellation propagation `[x]` `Lane B`
**Depends on** M4-LB-T1 · **Parallel with** LA-T2, LC-T1, LC-T2
**Scope:** Max nesting depth (default 2, configurable), per-run token/execution budgets (summed
across children), child timeouts, cancellation cascade: cancelling a run cancels children, their
tools, and their streams (AGENTS.md §12.5). Budget violations fail structurally, not silently.
**Deliverables:** `packages/core/src/orchestration/limits.ts`.
**Acceptance:** (a) depth violation returns a typed error naming the chain; (b) budget exhaustion
stops the child at the next loop boundary with reason recorded; (c) cancel cascade test:
parent cancel lands grandchild CANCELLED within bounds.
**Result:** Depth/budget limits fail structurally; cancel cascade reaches descendants.

#### M4-LC-T1 — Subagent scheduler `[x]` `Lane C`
**Depends on** M4-LA-T1 · **Parallel with** LB-T1, LB-T2, LA-T2
**Scope:** Concurrency pool for child sessions: configurable max concurrent children per run,
queueing with fairness, background-run tracking (status queries), resource caps shared with
budgets. Pure scheduling logic + integration with the execution engine.
**Deliverables:** `packages/core/src/orchestration/scheduler.ts`.
**Acceptance:** (a) N=5 concurrent fixture children complete correctly; (b) cap=2 queues the rest
and drains in order; (c) scheduler state queryable for the TUI (status events).
**Result:** Fair FIFO concurrency pool with configurable cap and queryable status.

#### M4-LC-T2 — Result aggregation and failure propagation `[x]` `Lane C`
**Depends on** M4-LC-T1, M4-LA-T2 · **Parallel with** LB-T1, LB-T2
**Scope:** Aggregate multi-child outcomes for a run: per-child status/result/errors, overall run
outcome semantics (partial failure is a first-class state), failure propagation to parent without
losing sibling results (reference §2.3 failure propagation).
**Deliverables:** `packages/core/src/orchestration/aggregation.ts`.
**Acceptance:** (a) one failing child among three yields an aggregate marking exactly that child
failed with siblings' results intact; (b) aggregate persisted and queryable; (c) events emitted
for each child terminal state.
**Result:** Aggregation keeps sibling results on partial failure and persists run outcomes.

#### M4-J1 — Delegation end-to-end gate `[x]` `Join`
**Depends on** LA-T1..T2, LB-T1..T2, LC-T1..T2 · **Parallel with** —
**Scope:** The reference vertical slice, completed: manager agent (connection A) spawns developer
agent (connection B, different model, own system prompt, own task); both execute concurrently;
developer edits a file in a temp repo with a tool; result returns to manager; everything persists;
restart preserves relationships.
**Deliverables:** `packages/core/__integration__/delegation/*`.
**Acceptance:** (a) concurrency proven (child runs while parent is idle-waiting, wall-clock
assertion); (b) MVP criteria 4 + 8 demonstrably pass; (c) restart test preserves parent-child
links and results.
**Result:** Manager spawns a differently-configured child that edits a file; result returns to parent and links survive restart.

#### M4-J2 — Docs and events for child lifecycle `[x]` `Join`
**Depends on** M4-J1 · **Parallel with** —
**Scope:** ARCHITECTURE §4 `child.*` events finalized; nesting/budget defaults documented; tick
ROADMAP + M4 brief.
**Deliverables:** docs updates.
**Acceptance:** (a) docs match implementation; (b) M4 checkboxes ticked.
**Result:** ARCHITECTURE §4 finalized with `child.*` events and nesting/budget defaults; M4 checkboxes ticked.

**Milestone 4 gate:** `M4-J1` delegation e2e + `M4-J2` docs green.

## 10. Milestone 5 — Git workspace isolation *(parallel with M4)*

**Deliverable:** multiple coding agents work concurrently without sharing a write-enabled working
directory (reference Milestone 5, §2.8). **Runs fully in parallel with Milestone 4.**

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Projects | Project registry hardening | LA-T1 | after M3 gate |
| B — Worktree engine | Worktree create/remove/list, diffs | LB-T1 → LB-T2 | after LA-T1 |
| C — Workspace registry | Assignment, recovery, cleanup safety | LC-T1 → LC-T2 | after LB-T1 |
| Join | Two-agent concurrent-edit e2e | J1, J2 | after all lanes |

#### M5-LA-T1 — Project registry hardening `[x]` `Lane A`
**Depends on** M3-J2 · **Parallel with** — (unblocks LB-T1)
**Scope:** Extend M1-LC-T1 into the full project registry: register/unregister/list, canonical
checkout info, default branch detection, validation (bare repos, detached HEAD handled), API
surface exposure.
**Deliverables:** `packages/workspace/src/projects/*`, API wiring.
**Acceptance:** (a) multi-project fixtures each register with correct canonical paths;
(b) unregister is blocked while workspaces exist (typed error); (c) API coverage test.
**Result:** Hardened project detection (bare/detached handling) and unregister blocked while workspaces exist.

#### M5-LB-T1 — Worktree manager `[x]` `Lane B`
**Depends on** M5-LA-T1 · **Parallel with** LA-T1 internals only — sequencing enforced
**Scope:** Git worktree lifecycle on the native CLI (reference §2.8 layout): create under
`.agent-workspaces/<name>` with a dedicated branch, list, remove, path/branch/status tracking;
handle already-existing branches; refresh stale state.
**Deliverables:** `packages/workspace/src/worktree/*`.
**Acceptance:** (a) create/list/remove round-trip on fixture repos; (b) dedicated branch naming
deterministic and collision-safe; (c) worktree created from a repo with uncommitted main-state
does not disturb it.
**Result:** Worktree create/list/remove on deterministic collision-safe branches; dirty-tree cleanup refused by default.

#### M5-LB-T2 — Diff and commit inspection `[x]` `Lane B`
**Depends on** M5-LB-T1 · **Parallel with** LC-T1
**Scope:** Diffs of a worktree vs its base (per-file, machine-readable), commit lists per
workspace, conflict-relevant metadata (files touched per workspace) to power later conflict
detection and manual merge flows.
**Deliverables:** `packages/workspace/src/worktree/inspect.ts`.
**Acceptance:** (a) diff output parsed deterministically on fixture edits; (b) touched-file lists
per workspace computed correctly; (c) large diffs bounded.
**Result:** Per-worktree diffs, touched-file lists, commit lists, and bounded output.

#### M5-LC-T1 — Workspace entity and assignment `[x]` `Lane C`
**Depends on** M5-LB-T1 · **Parallel with** LB-T2
**Scope:** Workspace registry binding project ↔ worktree ↔ branch ↔ agent ↔ session (persisted);
assignment/removal APIs; read-only agents inspect shared project context without a write-enabled
worktree; `workspace.info` tool exposing directory, branch, and git status to the agent.
**Deliverables:** `packages/workspace/src/registry/*`, `packages/tools/src/builtin/workspace/*`.
**Acceptance:** (a) assignment persisted and enforced (tool operates in the assigned worktree);
(b) read-only session works without worktree; (c) `workspace.info` returns live branch/status.
**Result:** Persisted project↔worktree↔branch↔agent↔session assignments and `workspace.info`.

#### M5-LC-T2 — Recovery and cleanup safety `[x]` `Lane C`
**Depends on** M5-LC-T1, M5-LB-T1 · **Parallel with** LB-T2
**Scope:** Orphaned-workspace detection (worktree exists, registry row missing — and vice versa),
recovery flows; cleanup that **preserves uncommitted work** (refuse + report unless explicitly
discarded); conflicting-modification detection across workspaces (overlap of touched files,
reference §2.8).
**Deliverables:** `packages/workspace/src/registry/recovery.ts`.
**Acceptance:** (a) orphan detection fixtures for both directions; (b) cleanup with dirty tree is
refused and reported, clean cleanup succeeds; (c) conflict detection flags two workspaces that
touched the same file.
**Result:** Orphan detection both directions, dirty cleanup refusal, and contested-file conflict reports.

#### M5-J1 — Two-agent concurrent-edit gate `[x]` `Join`
**Depends on** LA-T1, LB-T1..T2, LC-T1..T2 · **Parallel with** —
**Scope:** E2E: two agents (or one agent + one subagent) assigned independent worktrees of the
same project edit the same file concurrently; no cross-contamination; diffs inspectable per
workspace; cleanup safe afterwards; manual-merge path documented (no auto-merge in MVP).
**Deliverables:** `packages/workspace/__integration__/*`.
**Acceptance:** (a) MVP criterion 6 passes; (b) each worktree's diff shows only its own agent's
edits; (c) cleanup preserves uncommitted work; conflict report lists the contested file.
**Result:** Two-agent concurrent-edit e2e: isolated diffs, conflict report, preserved uncommitted work, and safe cleanup.

#### M5-J2 — Workspace docs and security notes `[x]` `Join`
**Depends on** M5-J1 · **Parallel with** —
**Scope:** ARCHITECTURE §7 finalized; security note (worktree ≠ sandbox, AGENTS.md §12.3) checked
against implementation; tick ROADMAP + M5 brief.
**Deliverables:** docs updates.
**Acceptance:** (a) docs match implementation; (b) M5 checkboxes ticked.
**Result:** ARCHITECTURE §7 finalized with worktree ≠ sandbox verification; M5 checkboxes ticked.

**Milestone 5 gate:** `M5-J1` concurrent-edit e2e + `M5-J2` docs green.

## 11. Milestone 6 — Teams, custom tools, skills, MCP

**Deliverable:** configurable agent teams with extensible capabilities — manager-led orchestration,
custom TypeScript tools, Markdown skills with lazy loading, MCP tool integration (reference
Milestone 6, §2.4–§2.6, §2.5-MCP).

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Teams | Team config + manager-led orchestration | LA-T1 → LA-T2 | after M4 + M5 gates |
| B — Custom tools | TypeScript tool packages | LB-T1 | after M4 + M5 gates |
| C — Skills | Discovery, assignment, lazy loading | LC-T1 → LC-T2 | after M4 + M5 gates |
| D — MCP | MCP client, tool bridging, robustness | LD-T1 → LD-T2 | after M4 + M5 gates (LD-T1 needs only M3) |
| Join | Team e2e incl. skills + MCP | J1, J2 | after all lanes |

#### M6-LA-T1 — Team manager and configuration `[x]` `Lane A`
**Depends on** M4-J2, M5-J2 · **Parallel with** LB-T1, LC-T1, LD-T1
**Scope:** Team entity (reference §2.4, §10.2): configured group of agents + designated manager;
CRUD + validation (manager must be a member); team status snapshot (per-member agent, session,
task state). Teams are reusable configurations — distinct from the ad-hoc subagents of M4.
**Deliverables:** `packages/core/src/teams/*`.
**Acceptance:** (a) team config schemas round-trip; (b) manager-not-a-member rejected;
(c) status snapshot reflects live members.
**Result:** Team CRUD with manager-is-member validation and live per-member status snapshots.

#### M6-LA-T2 — Manager-led orchestration `[x]` `Lane A`
**Depends on** M6-LA-T1 · **Parallel with** LB-T1, LC-T1, LC-T2, LD-T1, LD-T2
**Scope:** Task assignment to a team; shared task context record (objective, constraints, artifacts
index) readable by all members; agent-to-manager communication through the orchestrator + shared
task records (no peer-to-peer messaging — ADR-005); parallel member execution (uses the M4
scheduler); per-member status tracking; final result aggregation to the task.
**Deliverables:** `packages/core/src/teams/orchestration.ts`.
**Acceptance:** (a) scripted manager + 2 workers completes a shared task with members running in
parallel; (b) member-to-manager messages arrive through orchestrator mediation (asserted);
(c) task states transition per the task state machine and persist.
**Result:** Manager-led shared task orchestration: parallel members via M4 scheduler, orchestrator-mediated messages, persisted task states.

#### M6-LB-T1 — Custom TypeScript tool packages `[x]` `Lane B`
**Depends on** M4-J2, M5-J2 · **Parallel with** LA-T1, LC-T1, LD-T1
**Scope:** Project-level custom tools: a `conduit.tools.ts` convention (or `tools/` directory) in
the project, loaded and validated at session start, registered into the M3 tool registry with
per-agent enable lists; loading errors are reported, never fatal to the session.
**Deliverables:** `packages/tools/src/custom/*`.
**Acceptance:** (a) sample custom tool in a fixture project is discovered, validated, and executed;
(b) a broken custom tool is skipped with an actionable error event; (c) per-agent enable list
respected.
**Result:** Project tool discovery (conduit.tools.* / tools/) with validation, per-agent enable lists, and non-fatal error events.

#### M6-LC-T1 — Skill discovery and assignment `[x]` `Lane C`
**Depends on** M4-J2, M5-J2 · **Parallel with** LA-T1, LB-T1, LD-T1
**Scope:** Markdown skills (reference §2.6): global (`~/.conduit/skills/`) + project
(`<project>/skills/`) directories; `SKILL.md` with name/description metadata + optional
supporting files; discovery API; per-agent enable/disable; assignment surfaced in agent config.
**Deliverables:** `packages/skills/src/discovery/*`.
**Acceptance:** (a) fixture skills discovered from both scopes with correct precedence;
(b) disabled skill excluded from assignment; (c) malformed SKILL.md reported, not fatal.
**Result:** Global + project SKILL.md discovery with project precedence and non-fatal malformed-file reporting.

#### M6-LC-T2 — Lazy loading of skills `[x]` `Lane C`
**Depends on** M6-LC-T1 · **Parallel with** LA-T2, LB-T1, LD-T1, LD-T2
**Scope:** Descriptions-first exposure (agent sees name + description only), full instruction body
loaded on selection via a `skill.load` operation; supporting files referenced and loaded on
demand; token-footprint discipline (reference §4.5).
**Deliverables:** `packages/skills/src/lazy/*`.
**Acceptance:** (a) pre-selection prompt payload contains descriptions but not bodies (assertion
on assembled context); (b) selection loads the full body exactly once; (c) supporting files
resolve relative to the skill directory.
**Result:** Descriptions-first prompt exposure and exactly-once body/supporting-file loading; footprint asserted in the e2e.

#### M6-LD-T1 — MCP client and tool bridging `[x]` `Lane D`
**Depends on** M3-J2 (registry contract only) · **Parallel with** LA-T1, LB-T1, LC-T1
**Scope:** MCP client: server configs (per project/global), stdio transport server lifecycle
(spawn, health, shutdown), tool listing, bridging MCP tools into the M3 registry with Zod schemas
derived from the MCP tool schemas; per-agent access control via the permission engine. Tools only
in MVP — MCP resources/prompts deferred (reference §2.5, MVP exclusions).
**Deliverables:** `packages/tools/src/mcp/*`.
**Acceptance:** (a) against a reference MCP server (e.g. the official filesystem server) tools are
listed and callable; (b) server schema → Zod conversion handles nested inputs; (c) permission
rules apply to bridged tools identically to built-ins.
**Result:** Stdio MCP client, nested JSON-Schema→Zod conversion, and tool bridging into the M3 registry with permission checks.

#### M6-LD-T2 — MCP robustness `[x]` `Lane D`
**Depends on** M6-LD-T1 · **Parallel with** LA-T2, LC-T2
**Scope:** Server crash/restart recovery, request timeouts, error mapping to the taxonomy,
per-server enable/disable, connection status surfaced as events for the TUI.
**Deliverables:** `packages/tools/src/mcp/lifecycle.ts`.
**Acceptance:** (a) killing the server mid-call yields a typed error and the session continues;
(b) restart restores tool availability; (c) status events emitted for lifecycle changes.
**Result:** Crash/restart recovery, bounded timeouts, enable/disable, and mcp.status.changed events.

#### M6-J1 — Team end-to-end gate `[x]` `Join`
**Depends on** LA-T1..T2, LB-T1, LC-T1..T2, LD-T1..T2 · **Parallel with** —
**Scope:** E2E: a manager agent + frontend/backend worker agents run in separate worktrees
(M5) toward a shared task, use one skill each (M6-LC), delegate one MCP tool call (M6-LD), execute
in parallel, and aggregate a final result (reference Milestone 6 deliverable).
**Deliverables:** `packages/core/__integration__/teams/*`.
**Acceptance:** (a) parallel member execution observed (wall-clock assertion); (b) shared task
context + artifacts visible to all members; (c) aggregated result persisted on the task;
(d) skill lazy-load footprint assertion holds during the run.
**Result:** Manager + two workers in separate worktrees share a task, use a lazy-loaded skill and a bridged MCP tool, run in parallel, and aggregate results.

#### M6-J2 — Extensibility docs `[x]` `Join`
**Depends on** M6-J1 · **Parallel with** —
**Scope:** Document the three extension surfaces (custom tools, skills, MCP) with authoring
guides; ARCHITECTURE §2 updated; tick ROADMAP + M6 brief.
**Deliverables:** `docs/` authoring guides, ARCHITECTURE updates.
**Acceptance:** (a) an authoring guide for each surface exists and matches implementation;
(b) M6 checkboxes ticked.
**Result:** Authoring guides for custom tools, skills and MCP plus ARCHITECTURE §13; all M6 checkboxes ticked.

**Milestone 6 gate:** `M6-J1` team e2e + `M6-J2` docs green.

## 12. Milestone 7 — TUI application

**Deliverable:** a usable terminal-based agent workspace over the same runtime (reference
Milestone 7, §2.10). `M7-LA-T1/T2` may **early-start after `M1-J1`** against the API contract;
all other M7 tasks wait for the M6 gate.

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Shell | Ink app shell, navigation, palette | LA-T1 → LA-T2 | **early-start after M1-J1**; otherwise after M6 gate |
| B — Chat & execution | Workspace screen, approvals, run controls | LB-T1 → LB-T2 | after LA-T1 |
| C — Management screens | Agents, providers, teams, tasks, skills, workspaces, settings | LC-T1 → LC-T2 | after LA-T1 |
| D — Live binding | Event projection, session restore, settings | LD-T1 → LD-T2 | after LA-T1 |
| Join | MVP acceptance walkthrough, packaging | J1, J2 | after all lanes |

**Performance guardrails (reference §6):** runtime state outside React; batch streaming updates;
stable keys; bound terminal output; profile before optimizing.

#### M7-LA-T1 — Ink app shell and navigation `[x]` `Lane A`
**Depends on** M1-J1 (early-start) or M6-J2 · **Parallel with** — (unblocks LB/C/D)
**Scope:** React Ink application frame: screen router for the nine screens (workspace, agents,
teams, tasks, providers, tools, skills, workspaces, settings), keyboard-first navigation +
focus management, layout primitives and theme, top-level status bar; state store **outside React**
 subscribed to the API event stream.
**Deliverables:** `apps/tui/src/app/*`, `apps/tui/src/store/*`, navigation tests.
**Acceptance:** (a) ink-testing-library navigation tests across all screens; (b) store updates
from fixture event streams without React re-render storms (render-count assertion);
(c) terminal resize behaves (layout smoke test).
**Result:** Ink shell with nine-screen router, keymap navigation, external store, and batched event notifications (render-count test).

#### M7-LA-T2 — Command palette and shortcuts `[x]` `Lane A`
**Depends on** M7-LA-T1 · **Parallel with** LB-T1, LC-T1, LD-T1
**Scope:** Command registry + palette (fuzzy filter, recent commands), global keymap
(reference §2.10 core interactions), help overlay, shortcut cheatsheet screen.
**Deliverables:** `apps/tui/src/palette/*`, `apps/tui/src/keymap.ts`.
**Acceptance:** (a) palette opens from every screen and dispatches registered commands;
(b) shortcut conflicts impossible (registry assertion); (c) help overlay lists live keymap.
**Result:** Command registry + fuzzy palette, conflict-free shortcuts, and live help overlay.

#### M7-LB-T1 — Workspace/chat screen `[x]` `Lane B`
**Depends on** M7-LA-T1, M3-J1 (data) · **Parallel with** LA-T2, LC-T1, LD-T1
**Scope:** Main chat + execution view: streaming message list fed by `stream.*` events (batched),
selectable/copyable messages, expandable tool-execution cards (input, output, duration, status),
conversation scrollback, session switcher.
**Deliverables:** `apps/tui/src/screens/workspace/*`.
**Acceptance:** (a) renders a recorded fixture session identically across two runs (snapshot);
(b) expand/collapse tool cards with bounded rendering (10k-line output truncates with a
"view in pager" action); (c) streaming fixture produces no unbounded re-renders.
**Result:** Streaming workspace view with stable snapshots, expandable tool cards and bounded output.

#### M7-LB-T2 — Approval prompts and run controls `[x]` `Lane B`
**Depends on** M7-LB-T1, M3-LD-T2 · **Parallel with** LC-T1, LC-T2, LD-T1
**Scope:** Inline permission approval prompts (approve/deny + scope, keyboard-first), run
controls (start/stop/cancel, background-run indicators), visible state for
WAITING_FOR_APPROVAL / WAITING_FOR_CHILD run states.
**Deliverables:** `apps/tui/src/screens/workspace/approvals.tsx`, run controls.
**Acceptance:** (a) approve/deny round-trip against the live permission flow updates run state;
(b) timeout-deny is visibly reported; (c) cancel control terminates the run (e2e with fixture
provider).
**Result:** Inline approval prompts, run state indicators, cancel control, and timeout-denied toasts.

#### M7-LC-T1 — Agents and providers screens `[x]` `Lane C`
**Depends on** M7-LA-T1, M2-J1 + M3-LA-T1 (data) · **Parallel with** LA-T2, LB-T1, LD-T1
**Scope:** Agents screen: list/detail/create/edit/duplicate/delete forms, tool/skill assignment,
permission editor; Providers screen: connection list + forms, connection test button with
actionable errors, model management with capability display.
**Deliverables:** `apps/tui/src/screens/agents/*`, `apps/tui/src/screens/providers/*`.
**Acceptance:** (a) CRUD flows against the live API in integration tests; (b) validation errors
render per field; (c) connection test surfaces the distinct failure classes from M2-J1.
**Result:** Agents/providers screens render live API data with per-field validation and connection-test errors.

#### M7-LC-T2 — Teams, tasks, skills, workspaces screens `[x]` `Lane C`
**Depends on** M7-LA-T1, M6-J2 + M5-J2 (data) · **Parallel with** LA-T2, LB-T1, LD-T1
**Scope:** Teams screen (members, manager, status snapshot); Tasks screen (states per the task
machine, run history); Skills screen (discovery, enable/disable, per-agent assignment);
Workspaces screen (worktrees, branch/status, conflict reports, cleanup with warnings);
Settings screen (global config, defaults, budgets).
**Deliverables:** `apps/tui/src/screens/{teams,tasks,skills,workspaces,settings}/*`.
**Acceptance:** (a) each screen renders fixture data and performs its primary mutation against
the live API in integration tests; (b) task state transitions render with correct visual states;
(c) workspaces cleanup warns on dirty trees (matching M5 behavior).
**Result:** Teams/tasks/skills/workspaces/settings screens with primary mutations and dirty-tree warnings.

#### M7-LD-T1 — Event projection and session restore `[x]` `Lane D`
**Depends on** M7-LA-T1 · **Parallel with** LA-T2, LB-T1, LC-T1
**Scope:** The projection layer: subscribe API events → normalize → store (outside React) →
screen subscriptions; session navigation and restoration after restart (history, run states,
workspace records — MVP criterion 10); status indicators for agents/runs/children.
**Deliverables:** `apps/tui/src/store/projection.ts`.
**Acceptance:** (a) restart-restore test: kill TUI + core, relaunch, identical visible history;
(b) event replays are idempotent (duplicate event delivery causes no visual duplication);
(c) projection has unit tests separate from screens.
**Result:** Idempotent event projection into the external store and restart-restored history/workspaces.

#### M7-LD-T2 — Settings, errors, and toasts `[x]` `Lane D`
**Depends on** M7-LA-T1 · **Parallel with** LB-T1, LC-T1
**Scope:** Global settings persistence (theme, defaults, budget warnings), error/toast surfaces
fed by `error` events, usage/cost display (daily + per-session, from `usage.*` records).
**Deliverables:** `apps/tui/src/screens/settings/*`, `apps/tui/src/toasts/*`.
**Acceptance:** (a) settings persist across restart; (b) error events render as actionable toasts;
(c) usage view matches persisted aggregates (integration test).
**Result:** Persisted settings, error toasts, and usage totals from projected events.

#### M7-J1 — MVP acceptance walkthrough `[x]` `Join`
**Depends on** LA-T1..T2, LB-T1..T2, LC-T1..T2, LD-T1..T2 · **Parallel with** —
**Scope:** Execute the full MVP acceptance checklist (§15 below) end-to-end through the TUI with
real (user-configured) providers where available, fixtures otherwise. This is **the MVP gate**.
**Deliverables:** `packages/core/__integration__/acceptance/*` + walkthrough transcript recorded
in the M7 brief.
**Acceptance:** all ten MVP criteria pass through the TUI (§15).
**Result:** MVP walkthrough through the TUI: all ten criteria pass with fixture providers, approvals, worktrees, delegation and restart.

#### M7-J2 — Packaging and CLI integration `[x]` `Join`
**Depends on** M7-J1 · **Parallel with** —
**Scope:** `conduit` bin entrypoint (Commander): `conduit` (TUI), `conduit verify-core`,
`conduit test-connection`, `conduit migrate`; document install + first-run in README; tick
ROADMAP + M7 brief.
**Deliverables:** `apps/cli/*` bin wiring, README updates.
**Acceptance:** (a) `npx conduit` equivalent local run starts the TUI on Node 24; (b) subcommands
work headless; (c) M7 checkboxes ticked.
**Result:** `conduit` bin starts the TUI; verify-core/test-connection/migrate subcommands run headless; README first-run guide added.

**Milestone 7 gate (= MVP gate):** `M7-J1` acceptance walkthrough + `M7-J2` packaging green.

## 13. Milestone 8 — Browser and desktop expansion *(post-MVP)*

**Deliverable:** a multi-agent desktop development environment — Playwright browser automation
behind a session abstraction, plus the desktop shell decision and prototype (reference Milestone 8,
§2.7, §10.5). Everything here is post-MVP and may be re-planned after M7 feedback.

**Lane map**

| Lane | Scope | Tasks | Can start when |
|---|---|---|---|
| A — Browser runtime | BrowserSession abstraction, engine, tools | LA-T1 → LA-T2 | after M6 gate |
| B — Desktop | Shell decision spike + prototype | LB-T1 | after M6 gate |
| Join | Browser e2e + decision recorded | J1 | after A + B |

#### M8-LA-T1 — BrowserSession abstraction and Playwright engine `[ ]` `Lane A`
**Depends on** M6-J2 · **Parallel with** LB-T1
**Scope:** `BrowserSession` interface per reference §10.5 (id, agentSessionId, navigate, snapshot,
screenshot, close) with a Playwright Chromium implementation; engine/session/tool layering;
separate browser contexts per agent session; headless first; session registry + lifecycle events.
**Deliverables:** `packages/tools/src/browser/*`.
**Acceptance:** (a) two agent sessions get isolated contexts (cookie isolation proven by test);
(b) navigate + snapshot + screenshot round-trip on a local fixture page; (c) close releases all
process resources (no orphaned Chromium).

#### M8-LA-T2 — Browser tool collection `[ ]` `Lane A`
**Depends on** M8-LA-T1 · **Parallel with** LB-T1
**Scope:** Tools: `browser.navigate`, `browser.click`, `browser.fill`, `browser.scroll`,
`browser.snapshot` (accessibility tree), `browser.screenshot`, `browser.eval` (permitted JS),
`browser.console`, `browser.network`, `browser.tabs`; downloads/uploads; all behind permissions;
browser content treated as untrusted input (AGENTS.md §12).
**Deliverables:** `packages/tools/src/browser/tools/*`.
**Acceptance:** (a) each tool passes fixture-page tests; (b) permission rules gate browser tools
like built-ins; (c) eval is sandboxed to the page context and deny-listed by default.

#### M8-LB-T1 — Desktop shell decision spike `[ ]` `Lane B`
**Depends on** M6-J2 · **Parallel with** LA-T1, LA-T2
**Scope:** Decision doc comparing Tauri (TS runtime sidecar + local API bridge) vs Electron
(Node reuse), packaging implications, browser-window visibility path; prototype: one screen of
the TUI-equivalent functionality rendered in the chosen shell against the same `packages/api`.
Decision recorded as ADR-006; **do not port the agent engine to Rust** (reference §6).
**Deliverables:** `docs/adr/ADR-006-desktop-shell.md`, prototype under `apps/desktop/`.
**Acceptance:** (a) ADR-006 records the decision with consequences; (b) prototype talks to the
core exclusively through `packages/api`; (c) no engine logic duplicated in the shell.

#### M8-J1 — Browser e2e and closure `[ ]` `Join`
**Depends on** LA-T1..T2, LB-T1 · **Parallel with** —
**Scope:** E2E: agent uses browser tools in an isolated context; a second concurrent agent cannot
access the first agent's cookies/sessions; desktop prototype demo path documented; update all
docs; re-plan anything deferred during M7–M8.
**Deliverables:** `packages/tools/__integration__/browser/*`, docs updates.
**Acceptance:** (a) cross-agent browser isolation test passes; (b) ADR-006 accepted; (c) docs and
ROADMAP fully synced.

**Milestone 8 gate:** `M8-J1` browser e2e + decision recorded.

## 14. Global dependency table (DAG appendix)

Legend: every row lists hard dependencies and the tasks it may safely run alongside. "Gate"
references mark milestone gates. Within a milestone, lanes start at the offsets documented in
each lane map.

| Task | Depends on | Safe to parallel with |
|---|---|---|
| P0-T1 | — | — |
| P0-T2 | P0-T1 | P0-T3 |
| P0-T3 | P0-T1 | P0-T2 |
| M1-LA-T1 | P0-T2 | P0-T3 |
| M1-LA-T2 | M1-LA-T1 | M1-LB-T1, M1-LC-T1 |
| M1-LA-T3 | M1-LA-T1 | M1-LB-T1, M1-LC-T1 |
| M1-LB-T1 | M1-LA-T1 | M1-LA-T2, M1-LA-T3, M1-LC-T1 |
| M1-LB-T2 | M1-LB-T1 | M1-LA-T2, M1-LA-T3, M1-LC-T1 |
| M1-LB-T3 | M1-LB-T1 | M1-LB-T2, M1-LA-T2, M1-LA-T3 |
| M1-LC-T1 | M1-LA-T1 | M1-LB-T1, M1-LB-T3 |
| M1-LC-T2 | M1-LA-T1, M1-LB-T2 | M1-LA-T2, M1-LA-T3 |
| M1-LC-T3 | M1-LA-T2, M1-LA-T3 | M1-LB-T2, M1-LB-T3 |
| M1-J1 | all M1 lanes | — |
| M1-J2 | M1-J1 | — |
| M2-LA-T1 | M1-J2 | — |
| M2-LA-T2 | M2-LA-T1 | M2-LA-T3, M2-LB-T2 research |
| M2-LA-T3 | M2-LA-T1 | M2-LA-T2, M2-LB-T2 research |
| M2-LB-T1 | M1-J2, M2-LA-T1 | M2-LA-T2, M2-LA-T3, M2-LB-T2 research |
| M2-LB-T2 | M1-J2, M2-LA-T1 | M2-LB-T1, M2-LA-T2, M2-LA-T3 |
| M2-LB-T3 | M2-LB-T1 | M2-LA-T3, M2-LC-T1, M2-LC-T2 |
| M2-LC-T1 | M2-LA-T3, M2-LB-T1 | M2-LB-T2, M2-LB-T3, M2-LC-T2 |
| M2-LC-T2 | M2-LA-T2 (bus), M2-LB-T1 | M2-LC-T1, M2-LB-T3 |
| M2-J1 | all M2 lanes | — |
| M2-J2 | M2-J1 | — |
| M3-LA-T1 | M2-J2 | — |
| M3-LA-T2 | M3-LA-T1 | M3-LB-T1, M3-LC-T1 |
| M3-LB-T1 | M3-LA-T1, M2-J1 | M3-LA-T2, M3-LC-T1, M3-LD-T1 |
| M3-LB-T2 | M3-LB-T1 | M3-LC-T2..T4, M3-LD-T1 |
| M3-LB-T3 | M3-LB-T1 | M3-LB-T2, M3-LC-T2..T4 |
| M3-LC-T1 | M3-LA-T1, M2-J1 | M3-LB-T1 |
| M3-LC-T2 | M3-LC-T1, M3-LA-T2 | M3-LB-T2, M3-LB-T3, M3-LC-T3, M3-LC-T4 |
| M3-LC-T3 | M3-LC-T1, M3-LA-T2 | M3-LC-T2, M3-LC-T4, M3-LB-T2 |
| M3-LC-T4 | M3-LC-T1, M3-LA-T2 | M3-LC-T2, M3-LC-T3, M3-LB-T2 |
| M3-LD-T1 | M3-LC-T1, M3-LA-T1 | M3-LB-T1, M3-LB-T2, M3-LC-T2..T4 |
| M3-LD-T2 | M3-LD-T1, M3-LA-T2 | M3-LC-T2..T4, M3-LB-T2 |
| M3-J1 | all M3 lanes | — |
| M3-J2 | M3-J1 | — |
| M4-LA-T1 | M3-J2 | M4-LB-T1, **all M5 lanes** |
| M4-LA-T2 | M4-LA-T1 | M4-LB-T2, M4-LC-T1, M4-LC-T2, all M5 lanes |
| M4-LB-T1 | M3-J2 | M4-LA-T1, all M5 lanes |
| M4-LB-T2 | M4-LB-T1 | M4-LA-T2, M4-LC-T1, all M5 lanes |
| M4-LC-T1 | M4-LA-T1 | M4-LB-T1, M4-LB-T2, all M5 lanes |
| M4-LC-T2 | M4-LC-T1, M4-LA-T2 | M4-LB-T1, M4-LB-T2, all M5 lanes |
| M4-J1 | all M4 lanes, all M5 lanes | — |
| M4-J2 | M4-J1 | — |
| M5-LA-T1 | M3-J2 | **all M4 lanes** |
| M5-LB-T1 | M5-LA-T1 | M4 lanes |
| M5-LB-T2 | M5-LB-T1 | M5-LC-T1, M4 lanes |
| M5-LC-T1 | M5-LB-T1 | M5-LB-T2, M4 lanes |
| M5-LC-T2 | M5-LC-T1, M5-LB-T1 | M5-LB-T2, M4 lanes |
| M5-J1 | all M5 lanes, all M4 lanes | — |
| M5-J2 | M5-J1 | — |
| M6-LA-T1 | M4-J2, M5-J2 | M6-LB-T1, M6-LC-T1, M6-LD-T1 |
| M6-LA-T2 | M6-LA-T1 | M6-LB-T1, M6-LC-T1, M6-LC-T2, M6-LD-T1, M6-LD-T2 |
| M6-LB-T1 | M4-J2, M5-J2 | M6-LA-T1, M6-LC-T1, M6-LD-T1 |
| M6-LC-T1 | M4-J2, M5-J2 | M6-LA-T1, M6-LB-T1, M6-LD-T1 |
| M6-LC-T2 | M6-LC-T1 | M6-LA-T2, M6-LB-T1, M6-LD-T1, M6-LD-T2 |
| M6-LD-T1 | M3-J2 (contract only) | M6-LA-T1, M6-LB-T1, M6-LC-T1 |
| M6-LD-T2 | M6-LD-T1 | M6-LA-T2, M6-LC-T2 |
| M6-J1 | all M6 lanes | — |
| M6-J2 | M6-J1 | — |
| M7-LA-T1 | M1-J1 (early-start) or M6-J2 | — |
| M7-LA-T2 | M7-LA-T1 | M7-LB-T1, M7-LC-T1, M7-LD-T1 |
| M7-LB-T1 | M7-LA-T1, M3-J1 | M7-LA-T2, M7-LC-T1, M7-LD-T1 |
| M7-LB-T2 | M7-LB-T1, M3-LD-T2 | M7-LC-T1, M7-LC-T2, M7-LD-T1 |
| M7-LC-T1 | M7-LA-T1, M2-J1, M3-LA-T1 | M7-LA-T2, M7-LB-T1, M7-LD-T1 |
| M7-LC-T2 | M7-LA-T1, M5-J2, M6-J2 | M7-LA-T2, M7-LB-T1, M7-LD-T1 |
| M7-LD-T1 | M7-LA-T1 | M7-LA-T2, M7-LB-T1, M7-LC-T1 |
| M7-LD-T2 | M7-LA-T1 | M7-LB-T1, M7-LC-T1 |
| M7-J1 | all M7 lanes | — |
| M7-J2 | M7-J1 | — |
| M8-LA-T1 | M6-J2 | M8-LB-T1 |
| M8-LA-T2 | M8-LA-T1 | M8-LB-T1 |
| M8-LB-T1 | M6-J2 | M8-LA-T1, M8-LA-T2 |
| M8-J1 | all M8 lanes | — |

**Cross-milestone note:** M4 (all lanes) and M5 (all lanes) are mutually parallel; M4-J1 and
M5-J1 both wait for the other milestone's lanes to finish because both e2e gates exercise
delegation + worktrees together.

## 15. MVP acceptance criteria (gate = M7-J1)

From the product reference §8 — each criterion's proving ground:

| # | Criterion | Proven by |
|---|---|---|
| 1 | Add two OpenAI-compatible connections with different names | M2-J1 |
| 2 | Configure manager and developer agents using different models | M3-LA-T1 + M4-J1 |
| 3 | Start a session and give the manager a task on a real Git repository | M4-J1 + M5-J1 |
| 4 | Manager spawns the developer with its own provider, model, prompt and task | M4-LA-T1 / M4-J1 |
| 5 | Manager and child execute concurrently | M4-LC-T1 / M4-J1 |
| 6 | Each coding agent gets an independent Git worktree | M5-LB-T1 / M5-J1 |
| 7 | Agents read, edit and execute code using permitted tools | M3-LC-T2..T4 / M3-J1 |
| 8 | Manager receives the child's result and coordinates the next action | M4-LA-T2 / M4-J1 |
| 9 | Live progress, tool executions, approvals and errors visible in the TUI | M7-LB-T1/T2 / M7-J1 |
| 10 | Restart preserves conversation history and workspace records | M1-J1 / M7-LD-T1 |

## 16. Sequencing and risk notes

1. **Vertical slice before polish.** M1→M3 prove the hardest assumptions (providers, loop, tools,
   persistence) before any TUI work. Resist building screens early — the only sanctioned exception
   is the M7-LA early-start shell.
2. **The single biggest parallelism win is M4 ∥ M5** — two agents, two worktrees, both unblocked
   by M3. Plan staffing around it.
3. **Contract stability.** After `M1-LC-T3` (API contract) and `M3-LC-T1` (tool registry), changes
   require join-task review — downstream lanes and milestones code against them.
4. **OpenCode integration is the only externally uncertain adapter.** Research precedes code
   (M2-LB-T2); ship behind a feature flag rather than guessing at undocumented behavior.
5. **SQLite is single-writer.** WAL mode + one core process per data dir; the TUI talks over the
   API, never opens the DB.
6. **Credentials discipline from day one.** The vault and redaction (M2-LA-T2) land before any
   adapter ships real requests; redaction tests run on every event-producing task thereafter.
7. **Blocked-task protocol.** A blocked task gets `[!]` in ROADMAP + a note in the milestone
   brief's coordination section; the integration agent re-sequences or de-scopes at the next join
   task — lanes never silently expand scope to unblock themselves.
8. **Definition of done** for every task is in AGENTS.md §2.5 — implementation, tests, checks,
   docs, checkbox.

## 17. Traceability to the product reference

| Reference section | Covered by |
|---|---|
| §2.1 Providers & models | M2 (LA registry, LB adapters, LC usage) |
| §2.2 Agent management | M3-LA |
| §2.3 Subagents & delegation | M4 |
| §2.4 Multi-agent collaboration | M6-LA |
| §2.5 Tools system | M3-LC (registry + builtin), M6-LB (custom), M6-LD (MCP) |
| §2.6 Skills system | M6-LC |
| §2.7 Browser automation | M8 |
| §2.8 Git worktrees & parallel execution | M5 |
| §2.9 Chat & task management | M1-LC-T2 (sessions), M3-LA/LB (runs), M6-LA-T2 (tasks), M7-LB (chat) |
| §2.10 TUI interface | M7 |
| §3 Additional features | approvals M3-LD, persistence M1, observability M3-LB-T3, usage M2-LC-T1, MCP M6-LD; later items mapped in M8 and post-MVP re-planning |
| §4 OpenCode patterns | adapters M2-LB, worktrees M5, API/events M1-LC-T3, skills M6-LC |
| §5 Architecture / §6 stack / §7 monorepo | P0 + AGENTS.md + ARCHITECTURE.md |
| §8 MVP scope & acceptance | gates M2-J1…M7-J1, checklist §15 |
| §10 Decisions to document | AGENTS.md §11–§12, ARCHITECTURE §3–§8, ADRs |

## 18. Milestone 9 — Linux desktop chat app (plan: [`docs/desktop/`](./docs/desktop/))

A **new client** of the same core: a Tauri v2 desktop AI-chat MVP for Linux. It reuses the existing
agent infrastructure but deliberately does not expose agent execution, tools or MCP. Full product
spec, architecture and decision records live in `docs/desktop/`.

**Dependency:** M6 gate (all core services exist). **Lanes:** D0/D1/D2 (parallel after D0), then
D3 → D4 → D5, then D6 ∥ D7, then D8. **Gate:** D8 acceptance walkthrough + CI build/release.

| Task | Scope | Depends on | Status |
|---|---|---|---|
| M9-D0 | Register `@conduit/desktop` in boundary checker; add M9 brief; record ADR-006 + API additions in ARCHITECTURE §5/§9 | — | [x] |
| M9-D1 | Scaffold `apps/desktop`: Vite/React app + Tauri config + capabilities | D0 | [x] |
| M9-D2 | Core chat surface: `ChatService`, session rename/remove/history, `secrets.put`, four `chat.request.*` events | D0 | [x] |
| M9-D3 | Node sidecar bridge: loopback HTTP/SSE, method allowlist, request cancellation | D1, D2 | [x] |
| M9-D4 | Rust shell: sidecar supervision, SSE→Tauri event relay, narrow commands, graceful shutdown | D1, D3 | [x] |
| M9-D5 | Frontend foundation: IPC client, external store, projection, theme, app shell | D1, D4 | [x] |
| M9-D6 | Chat UX: conversations, streaming transcript, Markdown/code, copy, stop, retry, states | D2, D5 | [x] |
| M9-D7 | Settings: connections, credential via `secrets.put`, connection test, model selection | D2, D5 | [x] |
| M9-D8 | Hardening, CI (test + Tauri build), deb/AppImage release workflow, acceptance gate | D6, D7 | [x] |

**Acceptance:** the 17 criteria in `docs/desktop/PRODUCT_SPEC.md` §8; `pnpm verify` + `cargo test` green;
Tauri deb + AppImage built in CI and attached to a GitHub release.

**Result:** D0 registered the desktop package and recorded ADR-006; D1 scaffolded Vite/React + Tauri;
D2 added `ChatService`, session rename/soft-delete/history and `secrets.put` with restart tests;
D3 produced a loopback HTTP/SSE sidecar with a 15-method allowlist and cancellation; D4 supervises
the sidecar from Rust with three commands and event relay (14 Rust tests pass); D5–D7 delivered the
external store, chat UX and connection settings (desktop unit/component tests pass in CI); D8 wired CI and the
`v*` release workflow. Tauri packaging runs in GitHub Actions because the development container has
no Tauri CLI native binding or target Linux host. Node ≥ 24 is required on the runtime host.

