# Conduit

A local-first, extensible multi-agent orchestration platform for coding work. A React Ink TUI
drives a UI-independent application core that runs agent sessions, delegates to subagents,
coordinates manager-led teams, executes tools behind explicit permissions, and isolates
concurrent agents in Git worktrees.

**Start here → [AGENTS.md](./AGENTS.md)** — the operating manual: stack, layout, conventions,
and domain invariants. Read it before writing any code.

- **[ROADMAP.md](./ROADMAP.md)** — phased implementation plan and task specs.
- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)** — module boundaries, entity model, ADRs.
- **[docs/PRINCIPLES.md](./docs/PRINCIPLES.md)** — design and working principles.
- **[docs/milestones/](./docs/milestones/)** — one-page briefs for M1–M8.

## Requirements

Node.js ≥ 24, pnpm ≥ 9, git ≥ 2.40. See `AGENTS.md` §6 for the full command reference.

```sh
pnpm install
pnpm verify   # typecheck + lint + boundary check + tests
```

On Termux the npm-provided esbuild native binary cannot be linked; point esbuild at the system one
before installing or running tests:

```sh
export ESBUILD_BINARY_PATH="$(command -v esbuild)"
```
