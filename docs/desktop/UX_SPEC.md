# UX_SPEC.md — Conduit Desktop MVP

> Product reference: [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) · technical basis:
> [ARCHITECTURE.md](./ARCHITECTURE.md). Cursor is a reference for interaction quality, not a
> layout to clone. No mockups are generated at this stage; geometry is specified in text.

## 1. Layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Conduit        [ active conversation title ]              ⚙  ▢  –  ×     │  ← 40 px header
├──────────────────┬───────────────────────────────────────────────────────┤
│ + New chat       │                                                       │
│ ┌ search ──────┐ │  conversation transcript (scrollable)                  │
│ │ Filter…      │ │                                                       │
│ └──────────────┘ │  user message                                          │
│ ● Project plan   │  assistant message (Markdown, code blocks)             │
│   Refactor auth  │  ▸ thinking / streaming row                            │
│   Token review   │                                                       │
│                  │                                                       │
│                  ├───────────────────────────────────────────────────────┤
│                  │  composer (text area, auto-grow, max ~8 lines)          │
│                  │  [Attach model ▾]                    [Send] [Stop]      │
│                  │  Enter to send · Shift+Enter newline · Ctrl+N new       │
├──────────────────┴───────────────────────────────────────────────────────┤
│ ● ready   openai-compatible / gpt-4o-mini            Ctrl+, settings     │  ← 28 px status
└──────────────────────────────────────────────────────────────────────────┘
```

- Sidebar: 240–280 px, resizable with a persisted width, collapsible below 900 px window width.
- Main area: transcript fills remaining height; composer is anchored to the bottom and never
  scrolls away. Auto-grow text area, max ~8 lines, then internal scroll.
- Header: minimal — app name, active title, window controls (native decorations by default on
  Linux; no custom titlebar in MVP).
- Status line: connection/model, state (`ready`, `streaming`, `error`), and one shortcut hint.
- Settings: a full main-area view (not a floating modal), reachable from the header gear or
  `Ctrl+,`; the sidebar stays visible so switching back is one click.

## 2. Component hierarchy

```
App
├── TitleBar                  // native decorations; app identity + settings entry
├── Sidebar
│   ├── NewChatButton
│   ├── ConversationFilter
│   └── ConversationList
│       └── ConversationItem  // title, relative time, streaming dot, rename/delete actions
├── MainPane
│   ├── ChatScreen
│   │   ├── Transcript
│   │   │   ├── MessageRow (user | assistant | error)
│   │   │   ├── Markdown
│   │   │   │   └── CodeBlock (language label, copy button, inert highlighted text)
│   │   │   ├── StreamingRow
│   │   │   └── ErrorBlock (message + Retry)
│   │   └── Composer (textarea, model selector, Send / Stop)
│   └── SettingsScreen
│       ├── ConnectionsPanel (list + form + Test)
│       └── PreferencesPanel (theme, default model)
└── StatusLine
```

`DesktopStore` sits outside React; components subscribe via `useSyncExternalStore`. Only view-local
concerns (draft text, expanded code block, hovered row) live in component state. Everything that
can be derived from events or persisted data lives in the store.

## 3. Navigation

| Action | Result |
|---|---|
| New chat | Creates a conversation, selects it, focuses composer. Empty state shown until first message. |
| Select conversation | Loads `sessions.history` and replaces transcript; streaming in another conversation is unaffected. |
| Rename | Inline editable title in the sidebar; `Enter` saves, `Esc` cancels. |
| Delete | Confirmation popover ("Delete this conversation? This cannot be undone."); confirm hides it and selects the next. |
| Settings | Replaces main pane; sidebar remains. `Esc` returns to chat. |
| Back from settings | Restores previous conversation and scroll position. |

No command palette in MVP: one registry of three shortcuts is enough, and the palette can be added
in V1 without changing the layout.

## 4. Chat interactions

### 4.1 Submit

- `Enter` submits; `Shift+Enter` inserts a newline. Empty/whitespace-only input is ignored.
- The composer is disabled (but retains the draft) while a stream is active for that conversation.
- A new `requestId` is minted per submission. The user message appears immediately from the
  `chat.request.started` event — **no optimistic local insert** (the core persists it first).
- While the request is in flight, the composer shows **Stop** in place of **Send**.

### 4.2 Streaming

- `stream.text.delta` events append into the single trailing assistant row for the active session.
- Deltas are batched in the store and flushed at most ~30 fps; only the tail row re-renders.
- A subtle text cursor marks the streaming row; it disappears on `chat.request.completed`.
- If the user switches conversations mid-stream, that conversation's sidebar item keeps a streaming
  dot; returning to it shows the live tail.

### 4.3 Completion, stop and retry

- `chat.request.completed` finalises the row and persists the assistant message in core.
- `chat.request.cancelled` marks the row **"Stopped"**, removes the cursor, and keeps the partial
  text visible for that session only (not persisted).
- `chat.request.failed` replaces the assistant row with an `ErrorBlock` carrying the provider's
  actionable message and a **Retry** button.
- **Retry** calls `chat.send` with the original `userMessageId` and a fresh `requestId`; the user
  message is reused, so history never contains two copies of the same prompt.

### 4.4 Restore and long conversations

- Selecting a conversation loads its full history from `sessions.history`; the transcript is
  rendered newest-last and scrolled to the bottom.
- The store caps in-memory rows (e.g. 500) with older rows available via an explicit "Load earlier
  messages" action backed by a paged history call. MVP may implement a simple full load if the
  measured cost is acceptable — do not add pagination machinery speculatively.
- Streaming rows are never restored as streaming.

### 4.5 Code blocks

- Fenced code renders as a `CodeBlock` with a language label, a monospace highlighted body, and a
  **Copy** button that copies the raw source (no added line numbers or prompt characters).
- Highlighting is local (built into the bundle); no remote assets, no runtime network fetch.
- Code and Markdown are inert: raw HTML in an assistant message is shown as text; links render as
  plain anchors with `target="_blank"` and `rel="noopener noreferrer"` (opened only after an explicit
  click, with no shell permission or Tauri command and no in-app navigation).

## 5. UI states

| State | Visual | Exit condition |
|---|---|---|
| Empty (no conversations) | Short heading, two actions: "New chat", "Configure a model" | conversation created |
| Empty (conversation, no messages) | Centred prompt suggestions (3 static examples) | first message sent |
| Loading (boot) | Status line "starting core"; sidebar skeleton | `conduit://status ready` |
| Streaming | Streaming row with cursor, Stop enabled, sidebar dot | completed/cancelled/failed |
| Complete | Normal Markdown rows, Send enabled | next message |
| Error (request) | Inline `ErrorBlock` + Retry; no toast | retry succeeds or dismissed |
| Error (boot/data) | Full-pane "Could not open local data" + Retry | core boot succeeds |
| No connection | Inline hint with link to Settings | connection created |
| Stopped | Assistant row with muted "Stopped" marker | next send |

Toasts are reserved for non-blocking confirmations (e.g. "Connection saved"). Errors that belong
to a turn stay attached to that turn.

## 6. Keyboard shortcuts (Linux first: Ctrl, not Cmd)

| Shortcut | Action |
|---|---|
| `Ctrl+N` | New chat |
| `Enter` (composer) | Send |
| `Shift+Enter` (composer) | Newline |
| `Escape` (streaming) | Stop generation |
| `Escape` (settings) | Back to chat |
| `Ctrl+,` | Open Settings |
| `Ctrl+F` | Focus conversation filter |
| `Ctrl+Shift+C` | Copy last assistant message |
| `Tab` / `Shift+Tab` | Next / previous focusable control |

All shortcuts are registered in one small map shared by the UI and the help text; no duplicate
definitions. Text inputs always win over global shortcuts except `Ctrl+N` / `Ctrl+,` / `Escape`.

## 7. Responsiveness

| Window width | Behaviour |
|---|---|
| ≥ 1200 px | Sidebar 280 px, full composer, status hints visible |
| 900–1199 px | Sidebar 240 px, status hints reduced to state + model |
| < 900 px | Sidebar becomes a slide-over toggled by a header button; transcript and composer fill width |
| < 1024×640 | Unsupported but usable: composer stays anchored, transcript scrolls; no horizontal overflow |

Layout is driven by CSS container/media queries; no JS measurement of the webview is needed.

## 8. Visual principles

- **Calm, professional, quiet.** Flat surfaces, no gradients, no glowing borders, no oversized
  cards, no decorative illustration. One accent colour (the existing matcha `#9BB99B`) used only
  for active/selected state.
- **Density with air.** One blank line between message blocks; compact metadata; borders only where
  they separate regions (sidebar/main, transcript/composer).
- **Dark default, light later.** Start with a dark token set adapted conceptually from
  `apps/tui/src/theme/tokens.ts`; environment (`prefers-color-scheme`) can override the default
  once a light set exists. Do not build a theme editor in MVP.
- **Semantic colour:** success, warning, error and active states are distinguishable without hue
  alone (icon/label/text weight). Respect `prefers-reduced-motion`.
- **Typography:** system UI for chrome, system monospace for code and IDs; consistent tabular
  numerals for timestamps. No remote fonts.
- **Discoverability:** primary actions are labelled, not icon-only; tooltips explain secondary
  icon buttons.

## 9. Accessibility

- Semantic elements (`button`, `textarea`, `nav`, `main`), visible focus rings, logical tab order.
- Streaming region uses `aria-live="polite"` with `aria-busy` on the row; errors use `role="alert"`.
- Rename and delete confirmations are keyboard reachable and announce their state.
- Colour is never the only signal (streaming dot has a text label; error has an icon + text).
- Minimum 4.5:1 contrast for body text in both themes; target 44×44 px touch targets where
  practical (desktop pointer use makes this advisory).
