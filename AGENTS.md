# AGENTS.md — Conduit

> Operating manual for AI coding agents and human contributors working in the Conduit repository.
> Read this file before writing any code. It defines the stack, the layout, the conventions, and
> the domain invariants that keep Conduit's architecture intact.

## 1. What is Conduit

Conduit is a **local-first, extensible multi-agent orchestration platform** for coding work. A
React Ink TUI drives a UI-independent application core that runs agent sessions, delegates to
dynamically spawned subagents, coordinates manager-led teams, executes tools behind explicit
permissions, and isolates concurrent agents in Git worktrees.

Architecture at a glance:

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

**Your primary input is [`ROADMAP.md`](./ROADMAP.md).** It contains the phased implementation plan
with explicit task specs, parallel lanes for concurrent agent work, and testable acceptance
criteria. Pick a task, implement it to its acceptance criteria, tick the checkbox.

## 2. How to work in this repo (agent rules)

1. **Read before writing.** Read this file, your milestone brief in `docs/milestones/`, and the
   task spec in `ROADMAP.md` before touching code.
2. **One lane, one worktree.** If you are implementing a lane task, work in a dedicated Git
   worktree on a branch named `m{milestone}-lane-{x}/{task-id}`. Never edit packages owned by
   another lane — path ownership is listed per task in `ROADMAP.md`.
3. **Contract-first.** Types, Zod schemas, and API contracts are built in the earliest task of each
   milestone. Parallel lanes code against those contracts; extend them only in join tasks.
4. **Respect the dependency rules** in §5. Import across packages only via package entrypoints.
5. **Definition of done** for every task: implementation + tests proving the task's acceptance
   criteria + `pnpm typecheck && pnpm lint && pnpm test` green + docs updated (§13) + the
   `ROADMAP.md` checkbox ticked with a one-line result note.
6. **Don't expand scope.** If a task needs something outside its spec, stop and record it in the
   milestone brief's "Coordination notes" instead of silently growing the diff.
7. **Never invent provider behavior.** External APIs (OpenAI-compatible endpoints, OpenCode
   Console/Zen, MCP) must be verified against current official documentation before implementing;
   record findings in the milestone brief.

## 3. Tech stack (fixed decisions)

| Area | Choice | Notes |
|---|---|---|
| Runtime | Node.js 24 LTS | Local execution |
| Language | TypeScript (strict, ESM) | `NodeNext` module resolution |
| Monorepo | pnpm workspaces | Plain `pnpm -r` scripts; no Nx/Turbo |
| TUI | React Ink | Keep runtime state outside React; batch streaming updates |
| LLM integration | Vercel AI SDK behind our own adapter interface | AI SDK types must not leak into the domain model |
| Validation | Zod | Every persisted/serialized shape has a schema |
| Database | SQLite + Drizzle ORM | Local-first persistence; WAL mode |
| Events | In-process typed event bus | No Redis/brokers for the first release |
| Git | Native `git` CLI | Worktrees and Git tools |
| Browser | Playwright (Milestone 8) | Always behind a `BrowserSession` abstraction |
| Testing | Vitest | Unit + integration, recorded fixtures, no network |
| Logging | Pino | Structured logs; no `console.log` in packages |
| CLI | Commander | `conduit` entrypoint |
| Desktop | Tauri or Electron (later) | Decision spike in M8; do not pre-build |

Do not introduce new infrastructure dependencies (message brokers, distributed caches,
microservices) without recording an ADR in `docs/ARCHITECTURE.md` first.

## 4. Monorepo map

```
conduit/
├── apps/
│   ├── tui/          React Ink terminal application (Milestone 7)
│   └── cli/          Commander entrypoint, headless commands
├── packages/
│   ├── core/         Agent manager, session manager, task orchestrator, team manager, projects
│   ├── runtime/      LLM execution engine, tool executor, subagent scheduler, event bus
│   ├── providers/    Provider registry + adapters (openai-compatible/, opencode/)
│   ├── tools/        Tool registry + builtin tools (filesystem, terminal, git, search, delegation)
│   ├── skills/       Skill discovery + lazy loading
│   ├── workspace/    Project registry, Git worktree manager, workspace registry
│   ├── persistence/  SQLite + Drizzle schema, repositories, artifact store
│   ├── api/          Typed application API + event stream consumed by apps
│   └── shared/       Domain types, Zod schemas, errors, utils (no internal deps)
└── docs/
    ├── ARCHITECTURE.md
    ├── PRINCIPLES.md
    └── milestones/   M1.md … M8.md implementation briefs
```

**Where does new code go?**

| You are adding… | Put it in |
|---|---|
| A domain entity, type, schema, or error | `packages/shared` |
| A table, repository, or migration | `packages/persistence` |
| A provider adapter | `packages/providers/<adapter>/` |
| A built-in tool | `packages/tools/src/builtin/` |
| An MCP bridge | `packages/tools/src/mcp/` |
| Execution loop, scheduler, or event plumbing | `packages/runtime` |
| A user-facing service (agents, sessions, tasks, teams) | `packages/core` |
| Git/worktree logic | `packages/workspace` |
| Something the TUI/CLI/desktop calls | `packages/api` (then `apps/*` consume it) |
| A screen or component | `apps/tui` |

Do not create new top-level packages without updating this section and `docs/ARCHITECTURE.md`.

## 5. Dependency rules (enforced)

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
apps/*        → api ONLY (never import core/runtime/persistence directly)
```

- Cross-package imports go through package entrypoints (`@conduit/core`), never deep file paths.
- Circular dependencies are a build error. If two modules need each other, extract a shared
  interface into `packages/shared` or invert the flow with an event.
- `packages/api` is the only boundary between the core and any UI. The TUI, CLI, and future desktop
  app must be able to run against the API contract and event stream alone.
- `pnpm boundary:check` verifies these rules; violations block merge.

## 6. Setup and commands

Requirements: Node.js ≥ 24 (see `.nvmrc`), pnpm ≥ 9, git ≥ 2.40.

| Command | Purpose |
|---|---|
| `pnpm install` | Install workspace dependencies |
| `pnpm build` | Build all packages in dependency order |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm lint` / `pnpm format` | ESLint / Prettier |
| `pnpm test` | All unit tests (Vitest) |
| `pnpm test:integration` | Integration suites (fixtures, no real API calls) |
| `pnpm db:generate` / `pnpm db:migrate` | Drizzle schema push / apply migrations |
| `pnpm dev:tui` | Run the TUI against a local core |
| `pnpm boundary:check` | Verify package dependency rules |

## 7. Code conventions

- **TypeScript strict mode**, ESM only, `NodeNext` resolution. No `any` without a comment
  explaining why; prefer `unknown` plus narrowing.
- **Zod everywhere a boundary is crossed**: provider configs, tool inputs, spawn requests,
  persisted rows, API payloads, event envelopes. Derive static types with `z.infer`; never
  hand-maintain a duplicate type.
- **Errors**: typed error classes extending a shared `ConduitError` base; error codes live in
  `packages/shared`. Never throw strings. Tool failures are structured results (not exceptions)
  when the agent is meant to see them.
- **Async**: every cancellable operation takes an `AbortSignal`; every tool execution has a
  timeout; no floating promises (`no-floating-promises` is on).
- **Events over callbacks**: state changes that cross a module boundary are published on the typed
  event bus. Direct callbacks are allowed only inside a package.
- **Naming**: files `kebab-case.ts`; types/classes `PascalCase`; constants `UPPER_SNAKE`;
  functions `camelCase`. Entity IDs are prefixed strings: `agent_`, `sess_`, `task_`, `run_`,
  `team_`, `ws_`, `proj_`, `conn_`, `prov_`, `tool_`, `skill_`, `msg_`.
- **Exports**: named exports only for domain code; each package exposes one public entrypoint
  (`src/index.ts`) re-exporting its public surface.
- **Logging**: Pino with component-scoped child loggers. Never log credentials, full prompts
  containing user secrets, or complete tool output — log IDs and references instead.
- **Comments**: JSDoc on every exported function and type. Explain *why*, not *what*.

## 8. Persistence conventions

- SQLite via Drizzle. Schema lives in `packages/persistence/src/schema/`; migrations are
  append-only — never edit an applied migration.
- Every table has `id` (prefixed string), `created_at`, `updated_at`.
- JSON columns only for genuinely schemaless metadata; queryable fields are real columns with
  indexes on lookup paths (session → messages, task → runs, agent → sessions).
- Large artifacts (screenshots, dumps, exports) go to the filesystem artifact store; the DB row
  holds the path and metadata.
- `usage_records`, tool execution history, and approval/audit logs are append-only — no updates,
  no deletes.
- Deleting an agent or provider connection is soft (status flag) when execution history references
  it; hard deletes are reserved for unreferenced rows.

## 9. Testing conventions

- Vitest. Unit tests colocated as `*.test.ts`; integration tests as `*.int.test.ts` under
  `__integration__/` directories.
- Provider adapters are tested against **recorded HTTP fixtures** — no network in tests and no
  real API keys anywhere in the repository.
- Git/workspace features are tested against throwaway fixture repositories built in `beforeAll`.
- TUI components use `ink-testing-library`; runtime state is tested headless.
- Every `ROADMAP.md` acceptance criterion must trace to at least one test. If you cannot write the
  test, the criterion is too vague — fix the criterion in the same PR.
- Flaky tests are fixed immediately; a red suite blocks the whole lane.

## 10. Git and workflow conventions

- Conventional commits scoped with the task ID: `feat(m3-lc-t2): filesystem tool path confinement`.
- Branch per task (or per lane for trivially small tasks): `m{m}-lane-{x}/{task-id-slug}`.
- Keep diffs scoped to the task's owned paths (see `ROADMAP.md`). Shared files
  (`pnpm-workspace.yaml`, root configs, `packages/shared`) are edited only by the owning contract
  task or a join task.
- Merge checklist:
  - [ ] `pnpm typecheck && pnpm lint && pnpm test` green
  - [ ] The task's acceptance criteria each have a test
  - [ ] `pnpm boundary:check` passes
  - [ ] Docs updated when the change alters a public interface or a rule in this file
  - [ ] `ROADMAP.md` checkbox ticked with a one-line result note

## 11. Domain digest (read before designing anything)

Conduit keeps six concepts strictly separate. **Never merge them**, no matter how convenient:

| Entity | Meaning | Tables |
|---|---|---|
| **Agent** | Reusable configuration (prompt, connection, model, tools, permissions) — not a conversation | `agents` |
| **Session** | A conversation/execution context of one agent; one definition → many live sessions | `sessions`, `messages` |
| **Task** | An objective assigned to an agent or team; has states, not messages | `tasks` |
| **Run** | One execution attempt of a task; a task can have many runs | `runs` |
| **Team** | Configured collection of agents with a manager | `teams`, `team_members` |
| **Workspace** | Filesystem/Git execution environment (worktree) bound to sessions | `workspaces` |

Also separate: **ProviderDefinition** (how to talk to a provider type) vs **ProviderConnection**
(a named, configured instance — multiple connections per type are expected). Never use the
provider type as an identifier.

Execution lifecycle (owned by the runtime, never by the UI):

```
CREATED → QUEUED → RUNNING { STREAMING | WAITING_FOR_TOOL | WAITING_FOR_APPROVAL | WAITING_FOR_CHILD }
                 → COMPLETED | FAILED | CANCELLED
```

Permissions are explicit per agent per tool: **allow / ask / deny** with resource-specific rules
(paths, commands). Sensitive operations require an approval round-trip through the event stream;
denial on approval timeout is the safe default.

Delegation: children get **fresh context by default**. Inheritance of model/tools/permissions
happens only when a spawn field is explicitly omitted — never implicitly.

Teams are **manager-led**: members communicate with the manager through the orchestrator and
shared task records. No unrestricted peer-to-peer messaging in the MVP.

Full model, module boundaries, event taxonomy, and ADRs: `docs/ARCHITECTURE.md`.

## 12. Security invariants (hard rules)

1. Provider credentials never appear in prompts, tool input/output, events, logs, or API payloads.
2. Tool output and browser content are **untrusted input** — never executed as host instructions,
   never granted filesystem rights beyond the tool contract.
3. A Git worktree is **not a security sandbox**. Filesystem and process confinement are enforced
   separately from workspace assignment.
4. Every tool execution passes the permission engine; default posture is `ask` for sensitive tools
   and `deny` on approval timeout.
5. Cancellation propagates: cancelling a run cancels its children, tools, and streams.
6. Browser sessions are isolated per agent session (separate browser contexts; no cookie sharing).

## 13. Documentation duties

| You changed… | You must update… |
|---|---|
| A public interface of any package | `docs/ARCHITECTURE.md` (module section) |
| The application API or event taxonomy | `docs/ARCHITECTURE.md` §5 + `packages/api` docs |
| A convention or rule in this file | `AGENTS.md` — in the same PR |
| A domain invariant or an ADR-worthy decision | `docs/ARCHITECTURE.md` ADR log |
| Completed a roadmap task | `ROADMAP.md` checkbox + the milestone brief status |

## 14. Document index

| Document | Purpose |
|---|---|
| [`AGENTS.md`](./AGENTS.md) | This manual — conventions, rules, domain digest |
| [`ROADMAP.md`](./ROADMAP.md) | Phased implementation plan: task specs, lanes, dependency DAG |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Module boundaries, entity model, event taxonomy, ADRs |
| [`docs/PRINCIPLES.md`](./docs/PRINCIPLES.md) | Design and working principles |
| [`docs/milestones/M1.md` … `M8.md`](./docs/milestones/) | Per-milestone briefs — hand one to an implementing agent |
