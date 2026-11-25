# Conduit — Principles

> Status: seeded at Phase 0 from the technical product reference. Binding for all implementation
> work. Proposed deviations require an ADR in `docs/ARCHITECTURE.md`.

## 1. Design principles (binding)

1. **Runtime independent of UI.** The agent runtime must run headless; the TUI and any future
   desktop app are clients of the application API, never owners of execution state.
2. **Agents independent of sessions.** An agent is a reusable configuration; sessions are live
   instances. One definition, many concurrent sessions.
3. **Tasks independent of conversations.** A task is an objective with states and runs — not a
   chat transcript. A chat message may create a task; they are not the same thing.
4. **Providers independent of connections.** Provider definitions describe protocols; connections
   are named configured instances. Multiple connections of one type are normal, not exceptional.
5. **Tools independent of agents.** Tools are registered capabilities with their own contracts and
   permissions; agents are granted access, they do not own tools.
6. **Explicit permissions and execution boundaries.** `allow / ask / deny` per agent per tool with
   resource-specific rules. Defaults are safe; sensitive operations require approval.
7. **Event-driven execution.** All cross-module state changes flow through the typed event bus so
   any client can observe the same runtime.
8. **Local-first persistence.** SQLite + filesystem artifacts on the user's machine. No cloud
   dependency for core operation.
9. **Extensible integrations.** Custom TypeScript tools, Markdown skills, and MCP servers are
   first-class extension points, not afterthoughts.
10. **No premature distributed infrastructure.** One Node.js process, an in-process event bus, and
    a local database until a real boundary forces otherwise.

## 2. Working principles (how we build)

- **Vertical slice first.** Prove the hardest loop — configure two provider connections, spawn a
  subagent with a different model, execute a tool, persist the run — before polishing any UI.
- **Contract-first concurrency.** Types, schemas, and API contracts are built before parallel
  lanes start; lanes code against contracts, not against each other's work in progress.
- **Explicit over implicit.** No hidden inheritance, no implicit state, no magic defaults in
  domain semantics. Omission is meaningful only where the schema says so.
- **The UI is a projection.** Screens render runtime state received through the event stream;
  they never mutate it directly.
- **Acceptance criteria are contracts.** Every roadmap task's criteria are testable; tests are
  written in the same PR as the implementation.
- **Observability is foundational.** Record what each agent did: model/provider used, tool
  invocations, approvals, token usage, costs, and failure reasons.
- **Skills describe, tools execute.** A skill is reusable instructions and material; a tool is an
  executable operation. Never blur the two.
- **OpenCode is a reference, not a spec.** Study its patterns, verify current documentation and
  source before adopting behavior; never copy wholesale.
- **Docs are interfaces.** `AGENTS.md`, `ARCHITECTURE.md`, and `ROADMAP.md` are updated in the
  same PR as the change they describe.
- **Fresh context for children.** Spawned subagents start with clean context by default; anything
  inherited is inherited because the spawn request omitted a field, never by surprise.
