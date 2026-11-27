# PRODUCT_SPEC.md — Conduit Desktop MVP (AI Chat)

> Product reference for the implemented desktop MVP (D0–D8 approved and complete); ADR-006 is
> recorded in `docs/ARCHITECTURE.md` §9.
> Related: [CODEBASE_ANALYSIS.md](./CODEBASE_ANALYSIS.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) ·
> [UX_SPEC.md](./UX_SPEC.md) · [MVP_ROADMAP.md](./MVP_ROADMAP.md) ·
> [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md) · [RISKS.md](./RISKS.md) ·
> [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

## 1. Product vision

A Linux desktop application that is the smallest excellent foundation for an AI development
environment: a focused, fast, local-first AI chat client built on Conduit's existing, already
working agent/execution core. It should feel like a serious developer tool from the first launch —
not a chatbot in a window — and it must leave a clean path to project awareness, agents, tools and
workflows in later milestones.

The existing repository is **not** a blank slate. It is a complete multi-agent orchestration
platform with a UI-independent application core, typed API, event bus, SQLite persistence, provider
adapters and a React Ink TUI. The desktop app is a **new client** of that core, not a new framework.

## 2. Target users

- **Primary:** a developer on Linux who wants a native, keyboard-friendly AI chat surface with
  local history and their own provider/model, before they need agentic coding features.
- **Secondary:** an existing Conduit user who prefers a GUI to the TUI for conversation management
  and provider configuration.
- **Not a target for MVP:** teams, administrators, multi-user setups, cloud-sync users, or anyone
  expecting autonomous coding agents on day one.

## 3. MVP scope

A usable AI chat application, delivered as a Tauri v2 desktop window on Linux:

- Create, list, switch, rename, delete and restore conversations.
- Send messages and receive streamed Markdown responses with syntax-highlighted code.
- Copy messages and code blocks; stop generation; retry a failed/stopped generation.
- Configure one or more provider connections (base URL, model, API key, generation settings) and
  test them.
- Persist everything locally in the existing Conduit data directory.
- Provide a calm, minimal application shell: conversation sidebar, central chat, bottom composer,
  settings view, keyboard shortcuts.

## 4. Core user journeys

**J1 — First launch (no connection configured).**
App opens to a clean empty state. The sidebar shows "No conversations yet" with a New Chat action.
Sending a message opens a short inline hint: "Configure a model connection in Settings". Settings
lets the user create an OpenAI-compatible connection (name, base URL, API key, model id), test it,
and set it as default. Returning to chat, the user sends a message successfully.

**J2 — Everyday conversation.**
User presses `Ctrl+N`, types a prompt, presses `Enter`. A user bubble appears; an assistant row
appears streaming token batches. A "Stop" button is active during streaming. The user can switch
conversations mid-stream without losing the stream (it continues and is attributed to its session).
On completion, the full response is persisted and re-rendered as Markdown with code blocks.

**J3 — Error and retry.**
A provider/network error produces an inline error block attached to that assistant turn with an
explicit **Retry** action — not a generic toast. Retry reuses the same user message, issues a new
request id, and never duplicates the prompt in history. Stopping generation keeps the partial text
visible with a "Stopped" marker and does not persist a half-finished assistant message.

**J4 — Restore after restart.**
User quits the app, relaunches it, and the conversation list and full histories are present. The
selected conversation is restored. No credentials are displayed; only opaque connection metadata.

**J5 — Conversation management.**
User renames a conversation inline, deletes one after a confirmation, and switches between several.
Deleting hides it from the list immediately (soft delete) and removes it from startup restore.

## 5. Functional requirements

| ID | Requirement | Traces to |
|---|---|---|
| FR-01 | Create a new conversation bound to a selected connection/model. | J1, J2 |
| FR-02 | List conversations with title, last-updated time and streaming indicator. | J2, J4 |
| FR-03 | Switch active conversation; restore its full message history from SQLite. | J2, J4 |
| FR-04 | Rename a conversation (persist `session.label`). | J5 |
| FR-05 | Delete a conversation with confirmation; hide it immediately and after restart. | J5 |
| FR-06 | Send a user message; stream the assistant response incrementally into the active transcript. | J2 |
| FR-07 | Render assistant content as Markdown (GFM) with fenced-code syntax highlighting and copy controls. | J2 |
| FR-08 | Copy a message; copy an individual code block. | J2 |
| FR-09 | Stop an in-flight generation and mark it stopped without corrupting history. | J2, J3 |
| FR-10 | Retry the last generation without duplicating the user message. | J3 |
| FR-11 | Show distinct states: empty, loading, streaming, complete, error, stopped. | J1–J3 |
| FR-12 | Configure connections: name, base URL, API key (stored in existing vault), model id(s), default flag, basic generation parameters. | J1 |
| FR-13 | Test a connection and surface the existing actionable failure classes. | J1 |
| FR-14 | Persist conversations and messages locally; survive restart without cloud dependency. | J4 |
| FR-15 | Provide a native Linux window with sidebar, chat area, bottom composer, settings view. | all |
| FR-16 | Keyboard shortcuts for new chat, send, stop, focus composer, settings. | J2 |
| FR-17 | Keep all agent/tool/MCP/delegation capabilities unreachable from the MVP UI. | scope |

## 6. Non-functional requirements

| ID | Requirement | Notes |
|---|---|---|
| NFR-01 | Linux x86_64, GNOME/KDE/Xfce on X11 or Wayland (Wayland via XWayland initially). | See RISKS R2; no claim of universal DE parity. |
| NFR-02 | Usable from 1024×640 upward; sidebar collapses on narrow windows. | `UX_SPEC.md` §7. |
| NFR-03 | Window paints promptly; sidecar/core ready asynchronously with visible status. | Target, not a hard gate: first paint < 2 s, core ready < 5 s warm. Measure before claiming. |
| NFR-04 | Streaming UI updates batched to ≤ ~30 fps; no per-token full-list re-render. | Pattern already proven in `apps/tui/src/store/store.ts:14-15,374-391`. |
| NFR-05 | No secret value in events, logs, API responses, rendered UI, or persisted DB. | Existing redaction at `create-core.ts:147-163`; add a test for the new credential write path. |
| NFR-06 | Assistant Markdown/HTML rendered inert; no `dangerouslySetInnerHTML`, no `rehype-raw`, no remote content. | `react-markdown` is safe by default (official docs). |
| NFR-07 | Cancellation propagates to the provider stream; no orphaned stream on app exit. | Existing `AbortSignal` chain; bridge adds a request registry. |
| NFR-08 | All UI actions reachable by keyboard; visible focus; no colour-only state signals. | `UX_SPEC.md` §8–9. |
| NFR-09 | `pnpm verify` and Rust checks green; every AC below traces to a test. | Repo operating rules. |
| NFR-10 | Local-first: app works without internet once a provider is reachable; no telemetry. | Conduit principle 8. |

## 7. Explicit exclusions (deferred, not hidden MVP features)

Autonomous coding agents · agent execution via `approvals.execute` · file editing · terminal
execution · codebase indexing · semantic search / RAG · multi-agent orchestration · MCP integration ·
agent marketplace · browser automation · complex permission UI · Git operations · IDE/editor
functionality · advanced project management · model-management CRUD UI (`models` is still
`emptyCrud()`) · desktop packaging for macOS/Windows.

These remain available in the core for V1–V4; the desktop MVP simply must not surface them. The
bridge method allowlist is the enforcement point (`ARCHITECTURE.md` §6, TD-09).

## 8. Acceptance criteria

Each criterion is written to be testable; `IMPLEMENTATION_PLAN.md` maps it to a milestone and test.

| ID | Acceptance criterion | Test type |
|---|---|---|
| AC-01 | On a fresh data dir, the app opens, shows the empty state, and no conversation is present. | frontend component test + sidecar integration test |
| AC-02 | Creating a conversation adds one sidebar entry and makes it active; it survives a core restart. | integration test (`core` restart) + component test |
| AC-03 | Switching, renaming and deleting conversations persist; a deleted conversation is absent after restart. | API/core unit tests + store test |
| AC-04 | Sending a prompt produces a persisted user message and an assistant message with the fixture provider's exact text. | sidecar integration test with recorded fixture |
| AC-05 | During a fixture stream, the transcript shows incremental text and stops updating after completion; updates are batched. | store projection unit test + component test |
| AC-06 | Markdown renders as elements (headings, lists, links, fenced code); raw HTML in a response is displayed as inert text, never as DOM. | component test (security assertion) |
| AC-07 | Copy message and copy code block produce the exact source text. | component test with clipboard stub |
| AC-08 | Stop cancels the in-flight request; the row is marked "Stopped"; no assistant message is persisted for the partial output. | sidecar cancellation test + store test |
| AC-09 | Retry after an error/stop reuses the same user message id, creates a new request id, and leaves exactly one user message in history. | core chat service unit test + store test |
| AC-10 | A connection can be created with an API key, tested against a fixture, and persisted across restart; the key never appears in any event, log, response or DB row (only `cred_` ref). | core/sidecar test + redaction assertion |
| AC-11 | Provider errors surface as an inline error on the failed assistant turn with a Retry action; distinct failure classes keep distinct messages. | component test + fixture test |
| AC-12 | After app restart, conversation list and full histories are identical. | restart integration test |
| AC-13 | The Rust bridge exposes only the allowlisted methods; `approvals.execute`, tool, MCP, team and workspace methods are rejected. | Rust unit test + sidecar allowlist test |
| AC-14 | No frontend code imports `@conduit/core`, `@conduit/providers`, `ai` or `@ai-sdk/*`; boundary check passes. | `pnpm boundary:check` (existing check) |
| AC-15 | Keyboard-only flow completes: new chat → configure → send → stop → retry → settings → back. | component/integration test with keyboard events |
| AC-16 | At 1024×640 and 1440×900 the composer remains visible and the sidebar collapses below the defined breakpoint. | layout component test |
| AC-17 | `pnpm verify` and `cargo test`/`cargo check` pass; docs (`docs/ARCHITECTURE.md` §5, ADR-006, ROADMAP) are updated in the implementation PR. | CI-style gate |

## 9. Open questions requiring approval

See [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) §8. The two that affect this spec most:
whether the loopback HTTP/SSE bridge is acceptable (TD-03) and whether a new M9 milestone track in
`ROADMAP.md` is the right governance home for the desktop work.
