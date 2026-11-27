# Conduit TUI — design reference

This file records the screen/TUI design briefs supplied by the project owner. It is the reference
for building the TUI; `docs/milestones/M7.md` and `ROADMAP.md` §12/§15 remain the acceptance specs.
When they disagree, the brief wins for acceptance, and the owner resolves the conflict.

## Source of truth in this repository

| File | What it holds |
|---|---|
| `AGENTS.md` §2 | Boundaries: TUI → `@conduit/api` only; store outside React |
| `docs/ARCHITECTURE.md` §14 | Implemented projection + screen shape |
| `docs/milestones/M7.md` | M7 acceptance criteria + walkthrough transcript |
| `ROADMAP.md` §12, §15 | M7 task specs and the ten MVP criteria |
| `README.md` | Install/first-run + key table |
| `packages/api/src/contracts/` | Event envelope and service-surface contract |
| `apps/tui/src/store/state.ts` | Screen ring, state shape, pure event projection |
| `apps/tui/src/store/store.ts` | Idempotency/ordering/batching, API actions |
| `apps/tui/src/commands/registry.ts` | Single registry for keys, palette, slash commands |
| `apps/tui/src/theme/tokens.ts` | Matcha dark palette |
| `apps/tui/src/screens/`, `components/`, `overlays/` | Implemented screens and widgets |

---

# Design input A — Conduit TUI screen design (OpenCode-style)

Grounding: §14 of ARCHITECTURE.md fixes the mechanics (TuiStore outside React, useSyncExternalStore,
idempotent projection, one batched notification per microtask). The shape was unspecified.

## What to take from OpenCode, and what not

**Mirror:** one dominant chat screen; tool calls as inline collapsible cards in the transcript;
input box with slash commands; a model/provider picker overlay; a status line carrying model, token
count and cost; unified diffs rendered inline for edits; permission prompts that appear in-flow and
block the run.

**Diverge:** OpenCode is essentially one agent, one session. Conduit has six entities and concurrent
execution (`child.*`, `task.*`, `workspace.*`). A single column can't show "three team members are
running in three worktrees" — so a persistent right rail for the child/team tree is needed, and
`tab` must reach a few non-chat screens. Do not over-tab it: OpenCode's power is that you almost
never leave chat.

## Screen inventory — five-screen ring

Everything else is an overlay — pickers and settings are modals, not destinations.

| # | Screen | Primary events | Purpose |
|---|---|---|---|
| 1 | Chat | `stream.*`, `tool.*`, `permission.*`, `child.*` | Default; 90% of time |
| 2 | Sessions | `session.*` | Browse/resume; one definition → many sessions |
| 3 | Tasks | `task.*`, run lifecycle | Objectives and runs — not chat transcripts |
| 4 | Workspaces | `workspace.*` | Worktrees, branches, touched files, conflicts |
| 5 | Settings | — | Providers/connections, agents, tools, skills, usage |

Overlays: command palette (`ctrl+p`), model/connection picker, session switcher, help (`?`),
approval prompt, diff viewer. Teams, approvals-audit and usage live as sub-tabs inside Tasks and
Settings, not in the ring. A nine-item tab ring is where TUI designs go to die.

## Global chrome

Only the status line is always present; it reflects the focused session's real run state.

```
┌─ Conduit ─────────────────────────────── M7 · 3 runs · 2 waiting ──┐
│ ...screen content...                                              │
├────────────────────────────────────────────────────────────────────┤
│ ⏵ sess_a1b2 · agent:reviewer · openai/gpt-5 · 12.4k tok · $0.04    │
│ tab screens  ctrl+p commands  ? help  q quit                       │
└────────────────────────────────────────────────────────────────────┘
```

| Run state | Badge |
|---|---|
| CREATED / QUEUED | `⏸ queued` |
| RUNNING{STREAMING} | `⏵ streaming` (spinner) |
| RUNNING{WAITING_FOR_TOOL} | `⚙ tool` |
| RUNNING{WAITING_FOR_APPROVAL} | `⚠ approval` (amber) |
| RUNNING{WAITING_FOR_CHILD} | `⤷ child` |
| COMPLETED | `✔ done` |
| FAILED | `✘ failed` |
| CANCELLED | `⊘ cancelled` |

## Screen 1 — Chat (centerpiece)

Three zones: scrolling transcript, pinned composer, collapsible right rail (`ctrl+b`).

```
┌─ Chat ─────────────────────────────────────┬─ Session tree ────┐
│ you  09:41                                 │ sess_a1b2         │
│ Refactor the auth middleware...            │  agent:reviewer   │
│ ▸ fs.search "auth middleware"    ✔ 38ms    │  ├ ⤷ child_01     │
│ ▾ fs.edit src/auth/middleware.ts ⚙ 1.2s    │  │   explorer      │
│   - const t = req.headers['x-token']       │  │   ✔ done        │
│   + const t = token.from(req)              │  └ ⤷ child_02     │
│ assistant 09:42 ▍                          │      implementer  │
├────────────────────────────────────────────┴───────────────────┤
│ > _                                                             │
│ / commands · tab screens · ctrl+p commands · x expand            │
└─────────────────────────────────────────────────────────────────┘
```

Composer: free text plus slash commands (`/model`, `/agent`, `/new`, `/resume`, `/tasks`,
`/worktree`, `/compact`). Enter submits through `api.sessions.prompt(...)`; TUI never touches
runtime. While the run is `WAITING_FOR_APPROVAL`, the composer is disabled with a hint to the card.

Transcript rules:
- `stream.text.delta` appends into the current assistant block; coalesce per microtask.
- `stream.toolcall.delta` → provisional card; `toolcall.end` / `tool.call.completed` finalizes it.
- `stream.error` → red inline block on the run, not a toast (association with the failed run matters).
- Cards collapsed by default; `x` expands the focused card. Expanded state is local UI state, never store state.
- Cap scrollback per session with a ring buffer; older content paginates on demand.

Tool-card vocabulary:

| Family | Collapsed | Expanded |
|---|---|---|
| `fs.read` / `fs.list` / `fs.search` | `▸ fs.search "auth middleware" ✔ 38ms` | matched paths, result count |
| `fs.edit` / `fs.write` | `▾ fs.edit src/auth/middleware.ts ⚙` | unified diff, colored |
| `term.exec` | `▸ term.exec pnpm test ✘ exit 1` | command, stdout/stderr tails, timeout note |
| `git.*` | `▸ git.diff HEAD ✔` | diff or branch/status table |
| `code.grep` / `code.globs` | `▸ code.grep token ✔ 12 hits` | hit list grouped by file |

Tool output is untrusted: render inert text/diff, never interpret ANSI escapes, truncate with
`… 4.2k more` rather than flooding the pane.

Approval prompt — the one interaction that must be right; timeout-deny is the safe default.

```
├────────────────────────────────────────────────────────────────┤
│ ⚠ approval required                              deny in 0:27  │
│ term.exec  →  "git push origin agent/reviewer-4f2a"            │
│ tool: term.exec · rule: ask (commands: git push) · run: run_9f3c│
│ [a] approve   [d] deny                                         │
└────────────────────────────────────────────────────────────────┘
```

Driven by events, not a local promise. Countdown from request deadline; on expiry flip to
`⊘ denied (timeout)` and keep the card visible. Stack multiple pending approvals; only the top
responds to `a`/`d`.

Children and teams: `child.spawned` grows the rail (depth capped at 2). Selecting a child replaces
the central transcript with that child's conversation while keeping a breadcrumb `reviewer / explorer`;
`esc` returns to the parent at its previous scroll position. `c` cancels the parent and the runtime
cascades; the rail marks descendants cancelled as events arrive. Teams render as manager + member
cards reading shared task records; the TUI never brokers messages.

## Screen 2 — Sessions

Terminal-native conversation browser; group by agent definition to teach Agent ≠ Session.
Selecting a session returns to Chat, not a detail page.

```
┌─ Sessions ─────────────────────────────────────────────────────┐
│ > filter…                                                      │
│ ● sess_a1b2 reviewer  Refactor auth middleware ⏵ streaming 2m  │
│ ● sess_7c11 explorer  Find auth call sites     ✔ done      9m  │
│ ⊘ sess_0d44 implementer migrate token tests  ⊘ cancelled 1h   │
└────────────────────────────────────────────────────────────────┘
```

## Screen 3 — Tasks & runs

Different feel from Sessions: objectives → execution attempts → sessions.

```
┌─ Tasks ──[ tasks │ runs │ teams │ approvals ]──────────────────┐
│ task_a1 pending   Add rate limiting to auth routes              │
│ task_b2 running   Migrate token interface       run_9f3c ⏵     │
│   run_9f3c RUNNING{WAITING_FOR_TOOL} 12 turns $0.04 sess_a1b2 → │
│   run_8e11 FAILED provider 429 after 3 retries    sess_7c11 →  │
│ task_c3 completed Bump esbuild to 0.25                          │
└─────────────────────────────────────────────────────────────────┘
```

`task.state.changed` drives states; runs sub-tab renders the lifecycle verbatim; `→` jumps to the
run's session in Chat. Approvals sub-tab is the read-only audit of the append-only table.

## Screen 4 — Workspaces

Git worktree browser. Conflict flag is detection only — no merge button (MVP has no auto-merge).
Enter opens the worktree diff in a full-screen viewer (same component as the edit card).

```
┌─ Workspaces ────────────────────────────────────────────────────┐
│ proj_conduit  /home/u/conduit                                   │
│  manager      agent/manager-9c1d   3 files  clean              │
│  reviewer     agent/reviewer-4f2a  5 files  ⚠ conflict with impl│
│  implementer  agent/implementer-77b 5 files ⚠ conflict with rev │
│ touched by both: src/auth/middleware.ts, src/token/index.ts      │
└─────────────────────────────────────────────────────────────────┘
```

## Screen 5 — Settings

Sub-tabs: Connections (definition × instance split visible, `cred_` refs only, never secrets),
Agents, Tools (builtins + MCP with allow/ask/deny matrix), Skills, Usage. `[t]` tests a connection
via `api.providers.testConnection`, the same path as the headless CLI command.

## Overlays and keys

Palette (`ctrl+p`) is universal navigation/action: fuzzy commands and navigation targets, contextual
commands first (`model` in chat → Switch model first). Model/connection picker picks connection first,
then model, because multiple connections per type are normal. Help (`?`) lists the live keymap.

| Key | Action |
|---|---|
| `tab` / `shift+tab` | cycle five screens |
| `ctrl+p` | palette |
| `?` | help |
| `x` | expand focused tool card |
| `a` / `d` | approve / deny top pending |
| `c` | cancel focused run (runtime cascades) |
| `ctrl+b` | toggle right rail |
| `enter` | submit composer / open focused item / full diff |
| `esc` | back / close overlay |
| `q` | quit |

All keys except text entry route through one keymap module; `?` renders it and the palette lists it.

## Projection notes that matter

- Idempotency by **event ID**, not `(type, payload)` — identical deltas are legitimate.
- Ordering: per-run sequence; ignore stale `tool.call.completed` after a later `started`.
- Batching is per store; transcript rows are memoized so a delta touches only the tail row.
- No optimistic state: no "sent" until API returns; approvals stay until `permission.request.resolved`.
- Wait states visible in Chat (`WAITING_FOR_CHILD`) so users don't cancel a healthy run.

---

# Design input B — OpenCode with a control room behind it

The most important decision: don't make Conduit look like an orchestration dashboard that happens
to have a chat. Make it an exceptionally good coding-agent terminal where orchestration becomes
visible naturally when needed.

## Visual direction

Focused terminal · quiet orchestration · information density.

- Chat is the workspace — not a dashboard or collection of widgets.
- Execution is visible — tools, children, approvals, worktrees appear in context.
- Complexity is progressive — default screen is simple; power-user info one shortcut away.

Avoid: dashboards of status cards, too many borders/boxes, persistent statistics everywhere, large
ASCII logos, separate screens for every entity, making every child look like another chat window.

## Main screen (default even with no children)

```
◈ conduit          / reviewer          ● Running          2 agents

Conversation                              sess_a1b2 · 4 turns
YOU · 09:41
Refactor the auth middleware to use the new token interface. Make sure the tests pass.
REVIEWER · 09:41
I'll inspect the authentication flow and delegate the test coverage investigation.
  ⌄ fs.search "auth middleware"     ✓ 38ms    12 matching files · src/auth/
  ▸ child.spawn    Running    explorer   Investigating test coverage
REVIEWER · 09:42  Streaming
I've found the old token extraction logic. I'm checking the new interface before changing it. ▍

› Refactor the middleware...                    ↵ Send
/ commands · @ agents            openai / gpt-5 · 12.4k tokens · $0.04
tab screens · ctrl+p commands · ? help · q quit
```

Deliberate choices: user/assistant distinct without cards; tools get subtle backgrounds; tool output
is secondary to conversation; composer has a clear boundary; model/usage at the bottom, not a header;
active execution state always visible.

## Right rail — contextual, not permanent tree

Three modes: `Session` (parent/children), `Workspace` (branch, worktree, changed files), `Activity`
(recent events, approvals, execution). Switch with `ctrl+b` or a small selector. Rail ≈25–30% width;
hide automatically on narrow terminals. Selecting a child replaces only the central transcript and
keeps a breadcrumb (`reviewer / explorer`), `esc` returns to parent at previous scroll position.

Tool cards: name primary, arguments muted, status right-aligned, duration subtle, output collapsible,
diff inline syntax-colored, failure red directly associated. Color semantically: green success,
amber waiting/approval, red failure/denied, cyan active/navigation, grey secondary. Consistency over
per-tool colors.

## Other screens (same language)

- **Sessions**: terminal-native browser; `18 total`, search, Active/All/Archived, grouped by agent;
  selecting returns to Chat.
- **Tasks**: Objectives / Runs / Teams / Approvals hierarchy; `task → run → session`; teams stay here.
- **Workspaces**: worktree browser with `Clean` / `Conflict` states and shared-modification list;
  no merge action until runtime supports it.
- **Settings**: left nav + right detail when wide; Connections shows definition vs instance;
  agent fields grouped into identity/prompt, connection/model, tool permissions, skills, execution defaults.

## Command palette

Universal fuzzy navigation/action with categories (NAVIGATION, ACTIONS), contextual ordering, and
the same registry as slash commands and keybindings.

## Approval screen

Own visual treatment as a security boundary: deadline, exact command/resource, tool/rule/agent/run,
`[a] Approve [d] Deny`, "Approval expires automatically · denial on timeout". Never optimistically
remove; keep resolved approvals in transcript; identify which pending request receives keys.

## Visual system

Dark initial default with optional light theme.

| Token | Hex |
|---|---|
| Background | `#17191A` |
| Surface | `#222725` |
| Elevated | `#303832` |
| Border | `#383D3A` |
| Primary text | `#E8E9E5` |
| Secondary text | `#A5AAA6` |
| Matcha | `#9BB99B` |
| Warning | `#D6AD70` |

Typography: terminal monospace; muted secondary; consistent-width IDs/models/paths; no decorative
fonts. Spacing: 1 char between related metadata, 1 blank line between conversation blocks, 1–2
chars horizontal card padding, borders only for meaningful grouping.

## Suggested structure (owner's proposal)

```
apps/tui/src/
├── app/{App,Layout,ScreenRouter}.tsx
├── screens/chat/{ChatScreen,Transcript,Message,ToolCard,Composer,SessionRail}.tsx
├── screens/{sessions,tasks,workspaces,settings}/
├── overlays/{CommandPalette,ModelPicker,SessionPicker,ApprovalPrompt,DiffViewer,Help}.tsx
├── components/{StatusLine,ToolCard,RunStatus,AgentBadge,EmptyState,ScrollArea}.tsx
├── store/{TuiStore,projection,selectors}.ts
├── commands/{registry,keymap,slashCommands}.ts
└── theme/{tokens,themes}.ts
```

## Prototype first

Build one polished vertical slice: Chat with realistic conversation, streaming assistant, three
visually distinct tool cards (filesystem, terminal, edit), approval prompt, child rail, composer
with slash commands, command palette, status line. Then bring the other screens into the same visual
language. North star: one agent should feel as simple as OpenCode; ten agents should feel like a
capable orchestration environment without becoming a monitoring dashboard.
