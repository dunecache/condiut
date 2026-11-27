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

## First run (TUI)

```sh
pnpm install
pnpm build
node apps/cli/dist/index.js            # starts the React Ink TUI
node apps/cli/dist/index.js verify-core
node apps/cli/dist/index.js test-connection --connection <id>
node apps/cli/dist/index.js migrate
```

The TUI stores settings under `~/.conduit/tui-settings.json`; set `CONDUIT_DATA_DIR` to choose a
different core data directory. Keyboard: `tab` cycles the five screens (Chat, Sessions, Tasks,
Workspaces, Settings), `ctrl+p` opens the command palette, `ctrl+b` toggles the contextual rail,
`m` opens the model/connection picker, `?` shows shortcuts, `i` focuses the composer (type `/` for
commands), `j/k` then `x` expands a tool card, `a`/`d` approve or deny, `c` cancels a run, `q` quits.

On Termux, the npm-provided esbuild binary cannot be linked — set
`export ESBUILD_BINARY_PATH="$(command -v esbuild)"` before installing or running tests.

## Linux desktop app (M9 — AI chat MVP)

```sh
pnpm install
pnpm --filter @conduit/desktop build   # frontend + sidecar
pnpm dev:desktop                      # Vite dev server (UI work only)
```

The desktop app is a Tauri v2 client of the same core. Native builds and packaging are performed by
CI (`cargo tauri build` → deb + AppImage on `ubuntu-24.04`) and published on `v*` tags; see
[`.github/workflows/release.yml`](./.github/workflows/release.yml). Build prerequisites are
WebKitGTK 4.1 and a Rust toolchain ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).
Design and scope: [`docs/desktop/`](./docs/desktop/).
