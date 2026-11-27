# Conduit — Architecture

> Status: **seeded** from the technical product reference at Phase 0. Maintained from Milestone 1
> onward: every PR that changes a module boundary or a public interface updates this file (see
> `AGENTS.md` §13). Sections marked *(to finalize in Mx)* are placeholders with committed owners.

## 1. System shape — modular monolith

Conduit runs as a single Node.js process initially. Boundaries are logical, enforced by package
dependency rules (`AGENTS.md` §5), not by deployment. Do not introduce services, brokers, or
distributed infrastructure without an ADR.

```
Presentation
├── React Ink TUI (apps/tui)
└── Future Tauri / Electron desktop
          │  typed application API + event stream (packages/api)
          ▼
Application core (packages/core)
├── Agent manager · Session manager · Task orchestrator · Team manager · Project registry
          ▼
Execution runtime (packages/runtime)
├── LLM execution engine · Tool executor · Subagent scheduler · Event bus
          ▼
Providers (packages/providers)     Tools (packages/tools)      Skills (packages/skills)
Workspace (packages/workspace)     Persistence (packages/persistence)
          │
          ├── LLM APIs (via adapters)     ├── MCP servers
          ├── Playwright (M8)             ├── Git CLI + shell
          └── SQLite + filesystem artifacts
```

## 2. Module responsibilities

| Component | Responsibility | Implemented in |
|---|---|---|
| Application core | Domain logic and application APIs | `packages/core` (M1) |
| Agent runtime | Model loops and agent execution | `packages/runtime` (M3) |
| Orchestrator | Coordinates agents, tasks, teams | `packages/core` (M4, M6) |
| Provider layer | Connects to LLM APIs | `packages/providers` (M2): registry, vault, model registry |
| OpenAI-compatible adapter | Vercel AI SDK behind `ProviderAdapter` | `packages/providers/src/adapters/openai-compatible` (M2) |
| OpenCode adapter | Console/Go gateway profile over the same adapter | `packages/providers/src/adapters/opencode` (M2, Zen behind flag) |
| Tool runtime | Validates and executes tools | `packages/tools` (M3) |
| Workspace layer | Git and filesystem execution environments | `packages/workspace` (M5) |
| Browser runtime | Browser lifecycle and automation | `packages/tools/browser` (M8) |
| Persistence | Durable application state | `packages/persistence` (M1) |
| TUI / desktop | Display and control execution | `apps/tui` (M7), `apps/desktop` (M8) |

## 3. Entity model

Six concepts, never merged (`AGENTS.md` §11):

```
ProviderDefinition 1──* ProviderConnection
Agent 1────────────* Session *──────────1 Workspace (optional)
Task 1─────────────* Run *──────────────* Session
Team *─────────────* Agent (members + manager)
Project 1──────────* Workspace (worktree + branch)
```

- **Task states:** `pending → assigned → running → waiting → completed | failed | cancelled`
- **Run/execution lifecycle:** `CREATED → QUEUED → RUNNING{STREAMING | WAITING_FOR_TOOL |
  WAITING_FOR_APPROVAL | WAITING_FOR_CHILD} → COMPLETED | FAILED | CANCELLED`
- Schema and migration ownership: `packages/persistence` (finalized in M1-LB-T2).

**Shipped tables (M1):** `projects`, `agents`, `sessions`, `messages`, `tasks`, `runs`, `teams`,
`team_members`, `workspaces`, `provider_definitions`, `provider_connections`, `tool_executions`,
`usage_records`, `approvals`, `artifacts`. Every table has prefixed `id`, `created_at`, and
`updated_at`. Indexes: `sessions(agent_id)`, `messages(session_id)`, `runs(task_id)`,
`usage_records(session_id)`, `projects(path)`, `artifacts(sha256)`. `tool_executions`,
`usage_records`, and `approvals` are append-only; `agents` and `provider_connections` soft-delete
via `status`. The six domain concepts above remain distinct in code and in storage.

## 4. Event taxonomy *(to finalize in M1-LA-T2 / M2-LC-T2 / M3-LB-T3)*

Planned event groups on the typed event bus (all payloads Zod-validated):

| Group | Examples | Emitted by | Consumed by |
|---|---|---|---|
| `session.*` | created, resumed, closed | session manager | API stream, TUI |
| `stream.*` | `text.delta`, `toolcall.delta`, `toolcall.end`, `usage`, `error` | provider runtime | API stream, TUI |
| `tool.*` | call.started, call.completed, call.failed | tool executor | API stream, TUI, audit |
| `permission.*` | request.raised, request.resolved | permission engine | approval prompts |
| `child.*` | `spawned`, `completed`, `failed` (session ID, depth, result/error) | delegation scheduler | parent agent, TUI |
| `task.*` | assigned, state.changed | task orchestrator | task views |
| `workspace.*` | created, assigned, conflicted | workspace layer | workspace views |
| `usage.*` | request.recorded | usage tracker | cost views |

## 5. Application API surface *(contract frozen in M1-LC-T3)*

`packages/api` exposes a typed services facade plus an event stream, so TUI and desktop clients
observe the same runtime (OpenCode pattern, reference §4.7):

- **Services:** agents, sessions, tasks, runs, teams, providers, models, tools, skills,
  workspaces, approvals, usage, projects.
- **Transport:** in-process for the CLI; local API + SSE/event stream for the TUI and desktop.
  Authentication for local API clients lands with the TUI (M7).
- Rule: `apps/*` never import core internals — only `packages/api`.
- **Frozen in M1-LC-T3:** `packages/api/src/contracts/*` defines 16 service groups plus
  `AsyncIterable<ConduitEventEnvelope>` and its Zod envelope. `packages/api/src/inprocess.ts` is
  the in-process adapter. The contract compiles against `@conduit/shared` types only; `api`
  depends on `core` for the composition root and on `shared` for contract types (AGENTS.md §5).
  `apps/cli` consumes `createConduitCore()` through the API boundary only.
- M2 adds provider runtime calls to `providers`: `complete`, `stream`, and `testConnection`, plus
  connection CRUD. AI SDK types remain confined to `packages/providers` (ADR-002); the boundary
  checker now rejects any `ai` / `@ai-sdk/*` import outside that package.
- **M9 (join-reviewed desktop extension):** additive `chat` (`send`/`cancel`), `secrets.put`, and
  extended `sessions` (`history`/`rename`/`remove` — remove is a soft delete via `state='closed'`)
  service groups; four `chat.request.*` events in the typed event map. `stream.*` payloads are
  unchanged. The desktop client talks only to `@conduit/api`; its Node sidecar runs the same
  `createConduitCore()` and exposes a loopback HTTP/SSE bridge under a strict method allowlist.
  Full design: `docs/desktop/ARCHITECTURE.md`; decisions: ADR-006.

## 6. Execution pipeline *(finalized in M3-J2)*

```
prompt → agent loop (runtime) → provider.complete() → tool-call deltas
      → permission engine (allow/ask/deny, deny > ask > allow)
      → approval flow (over the event bus; timeout → deny; audited)
      → tool executor (Zod-validated input, timeout, cancellation, history)
      → structured tool result fed back as a message → loop until stop
      → run lifecycle (persisted transitions) + usage + ordered event transcript
```

**Implementation map (M3):**
- `packages/runtime/src/execution/loop.ts` — the loop; records every turn and stops on provider
  stop condition, max iterations, or abort.
- `packages/runtime/src/execution/lifecycle.ts` — table-driven `run.*` state machine; illegal
  transitions are rejected and every accepted transition is persisted and published.
- `packages/runtime/src/execution/observability.ts` — Pino structured logs and ordered execution
  transcripts; failure reasons are recorded on failed runs.
- `packages/tools/src/registry`, `executor` — M3-LC-T1 contract: Zod input validation before
  execute, per-execution timeout, abort, typed `ToolError`, append-only history, access hook.
- `packages/tools/src/builtin` — `fs.read/write/edit/list/search`, `term.exec`, `git.status/diff/
  log/branch`, `code.grep/globs`. Filesystem tools confine every path (lexical + symlink) to the
  session workspace root; terminal tools bound output and kill the process tree on timeout/abort.
- `packages/tools/src/permissions` — pure policy engine plus approval round-trip. Approval
  requests (`permission.request.raised`) and resolutions (`permission.request.resolved`) cross the
  event bus; every decision is appended to the `approvals` audit table.

**Contracts consumed downstream:** tool registry is the plug point for delegation (M4), custom
tools and MCP (M6); the permission/approval engine is reused by M4/M6/M7. The TUI only sees
`approve`/`deny`/`pending` through `packages/api` and never imports runtime or tools.

Cancellation propagates end-to-end via `AbortSignal`; every wait has a timeout. Secrets are
redacted from all event payloads (M2 redaction tests) before reaching any client.

## 7. Workspace model *(finalized in M5-J2)*

```
repository/
├── .git/
├── src/  package.json
└── .agent-workspaces/
    ├── manager/          worktree + dedicated branch
    ├── frontend-agent/
    └── backend-agent/
```

A workspace registry connects project ↔ worktree ↔ branch ↔ agent ↔ session. Read-only agents may
inspect shared project context without a write-enabled worktree. Cleanup preserves uncommitted
work. A worktree is **not** a security sandbox — filesystem/process boundaries are separate.

**Shipped in M5:** `packages/workspace/src/worktree` creates deterministic, collision-safe branches
(`agent/<slug>-<hash>`) under `.agent-workspaces/<name>`, lists/diffs/commits worktrees, and refuses
dirty cleanup unless explicitly discarded. `packages/core/src/workspaces` persists assignments,
detects orphans in both directions, computes per-workspace touched files, and flags files touched by
more than one workspace (conflict detection only — no automatic merge in the MVP). `workspace.info`
is the agent-visible face of an assignment. Verified against the M5-J1 e2e: two agents editing the
same file in separate worktrees show only their own diffs.

**Delegation defaults (M4):** max nesting depth 2, child timeout 60 s, per-run token budgets optional.
Depth and budget violations fail structurally with reasons; cancelling a parent cascades to children
via `CancelCascade`. Children start with fresh context — no parent transcript is inherited.

## 8. Security model *(finalized across M2/M3/M5/M8)*

| Boundary | Mechanism |
|---|---|
| Credentials | Isolated vault (M2-LA-T2); redaction in logs, events, API payloads |
| Tool access | Permission engine: allow/ask/deny with resource patterns (M3-LD-T1/T2) |
| Filesystem | Path confinement inside workspace roots for file tools (M3-LC-T2) |
| Process | Shell tool with approval hooks and timeouts (M3-LC-T3) |
| Browser | Per-session browser contexts; no cross-agent cookie access (M8) |
| Untrusted content | Tool and browser output treated as data, never as host instructions |

## 9. ADR log

| # | Decision | Status |
|---|---|---|
| ADR-001 | Modular monolith, single Node.js process; boundaries enforced by package rules | Accepted |
| ADR-002 | Own `ProviderAdapter` interface; Vercel AI SDK used inside adapters only, its types never exported | Accepted |
| ADR-003 | SQLite + Drizzle for state; filesystem artifact store for large blobs | Accepted |
| ADR-004 | In-process typed event bus with async iterators; no broker for v1 | Accepted |
| ADR-005 | Manager-led team orchestration via orchestrator + shared task records; no peer-to-peer messaging in MVP | Accepted |
| ADR-006 | Desktop shell: Tauri v2 + React/Vite webview, existing core in a Node 24 sidecar, loopback HTTP/SSE bridge relayed by Rust; no engine code in Rust (M9) | Accepted — see `docs/desktop/TECHNICAL_DECISIONS.md` |
| ADR-007 | Use Node's built-in `node:sqlite` + Drizzle `node-sqlite` driver instead of `better-sqlite3`: no Android/arm64 prebuild or native toolchain is available; same SQLite + Drizzle stack, WAL/FK semantics preserved | Accepted (M1-LB-T1) |
| ADR-008 | Credentials use an encrypted file (`aes-256-gcm`, 0600 key + store) instead of an OS keychain; the Termux target has no keychain service. Secrets live outside SQLite and are referenced by opaque `cred_` IDs | Accepted (M2-LA-T2) |

New ADR template: *Context → Decision → Consequences → Status*.

## 10. Open questions

- OpenCode Console / OpenCode Zen integration semantics: verify current official documentation and
  source before implementing (owner: M2-LB-T2 research subtask).
- Credential vault implementation: OS keychain vs encrypted file with `0600` permissions
  (decided in M2-LA-T2, recorded as an ADR).
- Desktop shell trade-off (runtime sidecar vs Node reuse) — M8-LB-T1 decision doc.

## 13. Extensibility surfaces (M6)

| Surface | Location | Contract |
|---|---|---|
| Custom tools | project `conduit.tools.*` / `tools/` | M3 `ToolDefinition` + Zod input; best-effort loading with events |
| Skills | global/project `SKILL.md` | descriptions first, body on selection, supporting files relative to skill dir |
| MCP | stdio servers, tools only | JSON-Schema→Zod bridge into the M3 registry; permission engine applies identically |

Authoring guides live in `docs/extensibility/`. Teams are reusable configurations orchestrated
through the manager and shared task records (ADR-005); M4's ad-hoc children remain distinct.

## 14. TUI projection and screen design (M7)

The TUI (`apps/tui`) imports `@conduit/api` only. Runtime state lives in `TuiStore` outside React;
components subscribe through one batched notification per microtask. Projection is idempotent by
envelope `id` and ordered by `sequence`; stream deltas append into the current assistant row, and
row components are memoized so a delta only re-renders its own row.

**Screen shape:** Chat is the default and dominant screen. A five-screen ring (`chat`, `sessions`,
`tasks`, `workspaces`, `settings`) is reachable with `tab`; everything else (palette, model/connection
picker, session picker, diff viewer, help, approvals) is an overlay. The chat screen is a single
transcript with inline collapsible tool cards, an in-flow blocking approval card, and a pinned
composer with slash commands. A contextual right rail (Session / Workspace / Activity, `ctrl+b`)
surfaces orchestration only when needed — the TUI never becomes a monitoring dashboard.

Commands live in a single registry (`apps/tui/src/commands/registry.ts`) consumed by the keyboard
map, command palette, and slash commands — no duplicate definitions. Tool output and browser
content stay inert text; failures are associated inline with the run that produced them.

The visual identity is dark and understated with a matcha accent (`apps/tui/src/theme/tokens.ts`).
Teams are rendered inside Tasks, and worktrees inside Workspaces — detection only, no merge action.

**Reference alignment (2026-11-27):** `docs/design/tui-reference.md` is the detailed design companion
to this section; its `[proposed]` values were confirmed for implementation. The TUI now owns:

- `src/render/text.ts` — strips ANSI/OSC/C0/bidi sequences from every untrusted row before a
  component sees it, and measures/truncates/wraps by display cells (CJK, emoji, combining marks).
- `src/theme/tokens.ts` — dark/light token sets, `NO_COLOR` (all colours removed) and an ASCII glyph
  set; colour is never the only signal.
- `src/terminal/guard.ts` — alternate-screen ownership with restoration on unmount, `exit`,
  `SIGTERM`, `SIGINT` and uncaught exceptions; wired from `src/run.tsx`.
- `src/screens/list.ts` — the shared list pattern (`↑↓`/`jk`, `enter`, `/`, `esc`, `?`) with cursor
  and filter persisted per screen in `TuiStore`.

Focus is a single store field (`composer` / `transcript` / `approval`). Approval keys are guarded:
`a`/`d` act only while the card is focused and at least 500 ms after the last keystroke. Drafts,
queued messages, follow mode and per-screen selection live in the store, never in component state.
Notifications are coalesced per microtask and capped at ~30 fps. Layouts adapt at 40/80/120 columns
(compact header under 60, docked rail at 100+, rail overlay between), and the alternate screen is
owned by the app so the user's scrollback survives a crash.
