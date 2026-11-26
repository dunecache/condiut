# AGENTS.md — Conduit

> Operating manual for AI coding agents working in this repository. Read it before writing any
> code. It covers three things: how to verify your changes, how the codebase is laid out, and what
> has gone wrong before.

Conduit is a **local-first, extensible multi-agent orchestration platform** for coding work. A
React Ink TUI drives a UI-independent core that runs agent sessions, delegates to subagents,
coordinates manager-led teams, executes tools behind explicit permissions, and isolates concurrent
agents in Git worktrees.

**Your primary input is [`ROADMAP.md`](./ROADMAP.md).** Pick a task, read its milestone brief in
`docs/milestones/` and its spec, implement the acceptance criteria, then tick the checkbox.

**Working rules:** one lane, one Git worktree, branch `m{m}-lane-{x}/{task-id}`. Keep diffs inside
the task's owned paths (listed per task in `ROADMAP.md`); never edit a package owned by another
lane. If a task needs something outside its spec, **stop** and record it in the milestone brief's
"Coordination notes" instead of growing the diff. Conventional commits scoped with the task ID,
e.g. `feat(m3-lc-t2): filesystem tool path confinement`.

Further reading: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) (boundaries, entities, events,
ADRs), [`docs/PRINCIPLES.md`](./docs/PRINCIPLES.md), [`README.md`](./README.md).

## 1. Commands — verify your own changes

Requirements: Node.js ≥ 24 (`.nvmrc`), pnpm ≥ 9, git ≥ 2.40.

| Command | Purpose |
|---|---|
| `pnpm install` | Install workspace dependencies |
| `pnpm build` | Build all packages in dependency order |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:integration` | Integration suites (fixtures, no real API calls) |
| `pnpm lint` | ESLint + `pnpm boundary:check` |
| `pnpm format:check` | Prettier check (`pnpm format` writes) |
| `pnpm verify` | `pnpm typecheck && pnpm lint && pnpm test` — **the PR gate** |
| `pnpm boundary:check` | Verify package dependency rules |
| `pnpm db:generate` / `pnpm db:migrate` | Drizzle schema push / apply migrations |
| `pnpm dev:tui` | Run the TUI against a local core |

Iterate with a scoped command (`pnpm --filter @conduit/<package> test`); run `pnpm verify` before
calling a task done. `pnpm verify` does not run Prettier — run `pnpm format:check` if you changed
formatting. A red or flaky suite blocks the lane; fix it immediately.

**Done** = `pnpm verify` green + every acceptance criterion covered by a test + docs updated +
the `ROADMAP.md` checkbox ticked with a one-line result note. Update docs when:

- a public interface changes → `docs/ARCHITECTURE.md` (module section)
- the API or event taxonomy changes → `docs/ARCHITECTURE.md` §5 + `packages/api` docs
- a rule in this file changes → this file, in the same PR
- a domain invariant or ADR-worthy decision changes → `docs/ARCHITECTURE.md` ADR log

## 2. Architecture — folders and patterns

### System shape (modular monolith)

```
React Ink TUI (apps/tui)              — projection of runtime state; owns no execution state
        │  typed application API + event stream (packages/api)
        ▼
Application core (packages/core)      — agents, sessions, tasks, teams, projects
        ▼
Execution runtime (packages/runtime)  — LLM engine, tool executor, subagent scheduler, event bus
        ▼
Providers · Tools · Skills · Workspace · Persistence
```

### Folders

```
conduit/
├── apps/
│   ├── tui/          React Ink terminal application (M7)
│   └── cli/          Commander entrypoint, headless commands
├── packages/
│   ├── core/         Agent/session/task/team services, composition root
│   ├── runtime/      LLM loop, tool executor, scheduler, event bus
│   ├── providers/    Registry, vault, adapters (openai-compatible/, opencode/)
│   ├── tools/        Tool registry, builtins, MCP bridge, browser (M8)
│   ├── skills/       Skill discovery + lazy loading
│   ├── workspace/    Project registry, Git worktree manager
│   ├── persistence/  SQLite + Drizzle schema, repositories, artifact store
│   ├── api/          Typed application API + event stream consumed by apps
│   └── shared/       Domain types, Zod schemas, errors, utils (no internal deps)
├── docs/             ARCHITECTURE.md, PRINCIPLES.md, milestones/M1.md … M8.md
└── scripts/          boundary-check.mjs
```

Where new code goes: domain type/schema/error → `shared`; table/repository/migration →
`persistence`; provider adapter → `providers/<adapter>/`; built-in tool → `tools/src/builtin/`;
MCP bridge → `tools/src/mcp/`; loop/scheduler/event plumbing → `runtime`; user-facing service →
`core`; Git/worktree logic → `workspace`; anything the UI calls → `api` (never a direct core
import); screen or component → `apps/tui`. Don't create a top-level package without updating
`docs/ARCHITECTURE.md`.

### Dependency rules (enforced by `pnpm boundary:check`)

```
shared        → (nothing)
persistence   → shared
providers     → shared, runtime (interfaces only)
tools         → shared, workspace
skills        → shared
workspace     → shared
runtime       → shared, persistence
core          → shared, persistence, runtime, providers, tools, skills, workspace
api           → core, shared (contract types only)
apps/*        → api ONLY (exception: apps/cli may import apps/tui for the entrypoint)
```

- Cross-package imports go through entrypoints (`@conduit/core`), never deep paths.
- Circular dependencies are a build error: extract a shared interface into `shared`, or invert the
  flow with an event.
- `api` is the only UI↔core boundary. TUI, CLI and future desktop run against the contract and
  event stream alone.

### Domain model — read before designing anything

Six concepts, never merged, no matter how convenient:

| Entity | Meaning | Tables |
|---|---|---|
| **Agent** | Reusable configuration (prompt, connection, model, tools, permissions) — not a conversation | `agents` |
| **Session** | A conversation/execution context of one agent; one definition → many live sessions | `sessions`, `messages` |
| **Task** | An objective assigned to an agent or team; has states, not messages | `tasks` |
| **Run** | One execution attempt of a task; a task can have many runs | `runs` |
| **Team** | Configured collection of agents with a manager | `teams`, `team_members` |
| **Workspace** | Filesystem/Git execution environment (worktree) bound to sessions | `workspaces` |

Also separate **ProviderDefinition** (how to talk to a provider type) from **ProviderConnection**
(a named, configured instance — multiple connections per type are expected). Never use the
provider type as an identifier.

Execution lifecycle (owned by the runtime, never the UI):

```
CREATED → QUEUED → RUNNING { STREAMING | WAITING_FOR_TOOL | WAITING_FOR_APPROVAL | WAITING_FOR_CHILD }
                 → COMPLETED | FAILED | CANCELLED
```

Permissions are explicit per agent per tool: **allow / ask / deny** with resource-specific rules
(paths, commands). Sensitive operations require an approval round-trip on the event stream;
denial on approval timeout is the safe default. Children get **fresh context by default** —
inheritance happens only when a spawn field is explicitly omitted, never implicitly. Teams are
**manager-led**: members talk to the manager through the orchestrator and shared task records, no
unrestricted peer-to-peer messaging in the MVP.

### Key patterns to follow

- **Contract-first:** types, Zod schemas and API contracts are built in the earliest task of a
  milestone; parallel lanes code against them and extend only in join tasks. Derive static types
  with `z.infer`; never hand-maintain a parallel type.

  ```ts
  const agentSchema = z.object({ /* ... */ });
  export type Agent = z.infer<typeof agentSchema>; // ✅ derived
  // ❌ export interface Agent { /* ... */ }         duplicate shape
  ```

- **Zod at every boundary:** provider configs, tool inputs, spawn requests, persisted rows, API
  payloads, event envelopes.
- **Typed errors:** classes extending `ConduitError`, codes in `shared`; never throw strings.
  Tool failures are structured results when the agent is meant to see them.
- **Async:** every cancellable operation takes an `AbortSignal`; every tool execution has a
  timeout; no floating promises.
- **Events over callbacks:** cross-boundary state changes go on the typed event bus; direct
  callbacks are allowed only inside a package.

  ```ts
  bus.publish('session.created', { sessionId, agentId }); // ✅
  // ❌ onSessionCreated(session) callback into another package
  ```

- **Composition root / factories:** `createConduitCore()` wires repositories, services, bus and
  vault. Inject `fetch`, `vault` and `adapterFactory` hooks instead of hard-coding dependencies.
- **Adapters:** the Vercel AI SDK stays behind `ProviderAdapter` (AI SDK types confined to
  `providers`); browser behind `BrowserSession`; Git via the native `git` CLI.
- **Repositories / durable state:** Drizzle repositories in `persistence`. Every table has a
  prefixed `id`, `created_at`, `updated_at`. JSON columns only for schemaless metadata; queryable
  fields are real columns with indexes on lookup paths. Large artifacts live on the filesystem,
  the DB row holds the path. Migrations are append-only — never edit an applied one.
  `usage_records`, tool executions and approvals are append-only; soft-delete agents and provider
  connections referenced by execution history.
- **Conventions:** kebab-case files; PascalCase types/classes; UPPER_SNAKE constants; camelCase
  functions; prefixed IDs (`agent_`, `sess_`, `task_`, `run_`, `team_`, `ws_`, `proj_`, `conn_`,
  `prov_`, `tool_`, `skill_`, `msg_`). Named exports only for domain code; one `src/index.ts`
  entrypoint per package. Pino component-scoped child loggers — no `console.log` in packages.
  JSDoc on every exported function and type, explaining *why*.
- **Testing:** `*.test.ts` colocated; `*.int.test.ts` under `__integration__/`; provider adapters
  against recorded HTTP fixtures (no network, no real keys); throwaway Git fixtures in `beforeAll`;
  `ink-testing-library` for TUI. Every acceptance criterion traces to a test — if you can't write
  the test, fix the criterion in the same PR.

**Fixed decisions:** Node 24, TypeScript strict ESM (`NodeNext`), pnpm workspaces, React Ink,
Vercel AI SDK behind our adapter, Zod, SQLite + Drizzle, in-process typed event bus, native Git,
Playwright (M8) behind `BrowserSession`, Vitest, Pino, Commander. Desktop is an M8 decision spike
— do not pre-build. No new infrastructure (brokers, caches, microservices) without an ADR in
`docs/ARCHITECTURE.md`.

### Non-negotiables

1. Provider credentials never appear in prompts, tool input/output, events, logs or API payloads.
2. Tool output and browser content are **untrusted input** — never executed as host instructions,
   never granted filesystem rights beyond the tool contract.
3. A Git worktree is **not a security sandbox**; filesystem and process confinement are enforced
   separately from workspace assignment.
4. Every tool execution passes the permission engine; `ask` is the default posture for sensitive
   tools and `deny` on approval timeout.
5. Cancellation propagates: cancelling a run cancels its children, tools and streams.
6. Browser sessions are isolated per agent session (separate contexts, no cookie sharing).
7. Never invent provider behavior. Verify external APIs (OpenAI-compatible endpoints, OpenCode
   Console/Zen, MCP) against current official documentation before implementing; record findings
   in the milestone brief.

## 3. Mistake log

Append-only. When you or another agent makes a mistake or uses a deprecated pattern, add a short
rule here immediately with the trigger, so it is never repeated.

```md
- YYYY-MM-DD — Rule. Trigger / how it was caught.
```

If the same mistake happens twice, promote it to §2 Non-negotiables and add an automated check
(lint rule or test) where possible. Never add a duplicate of an existing rule — strengthen the
existing one instead.

- 2026-11-26 — Build artifacts must never be emitted into `src/`. A stale `src/**/*.js` shadowed
  the TypeScript source during tests (schema round-trip used the old compiled shape). Keep
  `noEmit: true` in typecheck configs and `outDir: dist` in build configs; delete stray `src/*.js`.
- 2026-11-26 — Execution context must be keyed by session, never held in mutable engine fields.
  Parallel team members overwrote each other's permission rules (a worker's `fs.write` was denied).
- 2026-11-26 — Re-read `AbortSignal.aborted` through a helper after an `await`; TypeScript narrowing
  from an earlier check does not survive the await (cancel mid-run returned COMPLETED).
- 2026-11-26 — Tool inputs must use non-empty placeholders for required IDs; an empty
  `parentSessionId` failed Zod validation and silently skipped delegation.
