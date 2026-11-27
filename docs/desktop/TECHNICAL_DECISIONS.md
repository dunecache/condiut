# TECHNICAL_DECISIONS.md — Conduit Desktop

> Only non-trivial decisions are recorded. Each: **Context → Options → Selected → Reasoning →
> Trade-offs**. These decisions implemented the deferred ADR-006 spike
> (`ROADMAP.md:1037-1047`, `docs/milestones/M8.md:46-47`) and are approved; ADR-006 is recorded in
> `docs/ARCHITECTURE.md` §9 (ADR log) and the desktop MVP (D0–D8) is complete.

---

## TD-01 — Desktop shell

**Context:** the repository already has a mature Node/TypeScript core and a React Ink TUI. M8
explicitly deferred the shell decision (Tauri vs Electron) and forbade porting the engine to Rust.

**Options:** (a) Tauri v2 with a WebKitGTK webview; (b) Electron with direct Node reuse;
(c) browser-only app pointed at a local server.

**Selected:** Tauri v2. **Reasoning:** smaller runtime and native Linux window integration; the web
frontend is a genuine UI (Markdown, code blocks, responsive layout) rather than terminal text, so
Ink cannot be reused; the user explicitly asked for Tauri. **Trade-offs:** requires Rust glue and a
sidecar; WebKitGTK is a runtime dependency with distro-specific behaviour; webview CSP/permissions
must be configured carefully. (c) is rejected as not a desktop app.

## TD-02 — Engine location

**Context:** provider adapters, tools, permissions, event bus and persistence are TypeScript.

**Options:** port core to Rust; run core as a Node sidecar; reimplement chat in Rust.

**Selected:** run the existing core unchanged as a Node 24 sidecar. **Reasoning:** reuses all tested
utilities, honours "reuse before rebuilding" and the explicit ADR-006 constraint, and keeps one
source of truth for domain behaviour. **Trade-offs:** the packaged sidecar is a single bundled JS
file that requires Node ≥ 24 on PATH (migration SQL is embedded in it so no resource files are
needed); one extra process to supervise; inter-process protocol to maintain.

## TD-03 — Transport between webview and core

**Context:** the webview cannot import Node modules; the core is in-process only
(`packages/api/src/inprocess.ts:14-21`).

**Options:**
1. Frontend → loopback HTTP/SSE directly (plugin-http / webview fetch).
2. Frontend → Rust commands → loopback HTTP/SSE → sidecar (Rust as relay).
3. NDJSON over sidecar stdin/stdout with Rust request correlation.

**Selected:** **option 2**. **Reasoning:** keeps the only listening socket inside the process pair,
avoids webview CORS/CSP `connect-src` problems with a dynamic port, yields a tiny stable IPC surface
(2 commands + 1 event stream), and is easy to test at each seam. SSE decoded in Rust gives natural
`Emitter` → `listen` delivery. **Trade-offs:** slightly more Rust code than option 1; SSE reconnect
logic must live in Rust (mitigated by authoritative reload on reconnect). Fallback if loopback HTTP
is blocked in the target environment: option 3, same frontend IPC contract.

## TD-04 — API surface strategy

**Context:** the API contract is frozen and needs join review to extend (`services.ts:1-4`). The TUI
uses `approvals.execute` (full agent loop) for its "chat", which would pull tools into the MVP.

**Options:** (a) reuse `approvals.execute` and accept agent behaviour; (b) let the frontend call
`providers.stream` and write messages itself; (c) add a small `ChatService` in core plus narrow
session/secret methods.

**Selected:** **(c)**. **Reasoning:** (a) violates the explicit MVP exclusions and would expose the
tool/permission stack; (b) duplicates context assembly and persistence in the client, creating a
second source of truth; (c) keeps orchestration where persistence, usage and redaction already are,
and is a natural seam for V1 project context. **Trade-offs:** a contract change requiring docs and
review; one new core file and a few composition-root registrations.

## TD-05 — Frontend framework and build tool

**Context:** React 19 is already a workspace dependency (via Ink), but there is no web toolchain.

**Options:** React + Vite; Svelte + Vite; plain TS + DOM.

**Selected:** React 19 + Vite + TypeScript. **Reasoning:** React is already known and typed in the
repo; Vite is the standard Tauri frontend build; component tests with RTL + jsdom are straightforward.
Ink components are **not** reusable (terminal primitives, no DOM). **Trade-offs:** new dev
dependencies and a `jsdom` Vitest project; must keep React re-renders bounded (NFR-04).

## TD-06 — State management

**Context:** the TUI already solved stream-heavy state with an external store plus batched
notification (`apps/tui/src/store/store.ts:14-15,369-391`).

**Options:** Redux Toolkit; Zustand; external store + `useSyncExternalStore` (port TUI pattern).

**Selected:** external store + `useSyncExternalStore`, with a pure projection function. **Reasoning:**
proven in this codebase; no new state library; idempotent-by-event-id and ordered-by-sequence logic
is already designed and tested. **Trade-offs:** we must write the store plumbing ourselves; keep it
small and copy the *pattern*, not Ink-specific code (`stripControl` etc.).

## TD-07 — Markdown and code highlighting

**Context:** assistant output is untrusted; `docs/ARCHITECTURE.md` §8 treats tool/model content as
data, never executable.

**Options:** `react-markdown` + custom `code` component + `rehype-highlight`; a UI library that
permits raw HTML; hand-rolled renderer.

**Selected:** `react-markdown` (safe by default: no `dangerouslySetInnerHTML`, raw HTML escaped,
URLs sanitised) with `remark-gfm` and local `rehype-highlight`. **Explicitly forbidden:**
`rehype-raw`, `dangerouslySetInnerHTML`, remote CSS/assets. **Reasoning:** official react-markdown
documentation confirms the safety properties; minimal dependencies. **Trade-offs:** highlight.js
theme must be bundled locally; very large code blocks need a size cap (UX spec).

## TD-08 — Persistence and deletion semantics

**Context:** SQLite + Drizzle repositories already handle conversations and messages; FKs from
`messages`/`runs` to `sessions` have no cascade and FK enforcement is on.

**Options:** hard delete with a cascading transaction + migration; soft delete via existing
`state='closed'` and filter.

**Selected:** **soft delete** for MVP. **Reasoning:** satisfies the user-visible requirement
("delete conversation") with zero migration and no risk to execution history; uses existing
`SessionManager.close()`. **Trade-offs:** rows remain on disk; a "deleted" flag is not literally
removed. Revisit with an explicit retention policy in V1.

## TD-09 — Permission posture / capability surface

**Context:** Tauri grants nothing by default; the core has powerful tools, approvals, MCP and
delegation already implemented.

**Options:** expose the whole `ConduitApi` through a generic bridge; allowlist only chat methods;
separate Rust command per service method.

**Selected:** one generic `conduit_call` command with an **allowlist enforced in both Rust and the
sidecar** (list in `ARCHITECTURE.md` §3.3). No `fs`, `shell`, `dialog` or `http` permission for the
webview; `core:default` + specific window/event permissions only. **Reasoning:** least privilege,
and it makes "no agent capabilities in the MVP" an automated check (AC-13). **Trade-offs:** each new
feature requires an allowlist edit (intentional friction); generic command args must be validated
in the sidecar with Zod where schemas exist.

## TD-10 — Cancellation and stale streams

**Context:** a webview cannot pass a Node `AbortSignal`; `providers.stream` accepts one but the API
contract does not expose it; `stream.*` events carry `sessionId` but not a request id.

**Options:** cancel by session id; cancel by opaque `requestId` registered in the sidecar; kill the
whole sidecar.

**Selected:** client-minted `requestId` → sidecar `AbortController` registry → `chat.cancel` → core
abort; store ignores deltas with no active request for that session and drops out-of-order
sequences. **Reasoning:** precise cancellation, no new signal type in the contract, matches the
existing abort chain. **Trade-offs:** concurrent streams in one session are disallowed in MVP; if
allowed later, add `requestId` to `stream.*` payloads (small event-map change).

## TD-11 — Credential handling

**Context:** the vault exists but has no API write path; credentials must never appear in prompts,
I/O, events, logs, API responses or DB rows (`AGENTS.md` §12.1).

**Options:** store the key in webview localStorage; send it through a narrow `secrets.put` command
that returns only `cred_…`; write the vault file directly from Rust.

**Selected:** `secrets.put` via the core vault, returning only the opaque reference; the bridge and
Rust must never log command arguments or request bodies. **Reasoning:** single vault implementation,
no secret in the webview at rest, existing redaction continues to work. **Trade-offs:** the secret
travels through IPC memory once (unavoidable for setup); require an explicit test that it never
reappears in events, logs or rendered output (AC-10).

## TD-12 — Packaging target

**Context:** first target is Linux; Tauri v2 requires WebKitGTK 4.1 at build and runtime.

**Options:** AppImage only; deb only; deb + AppImage.

**Selected:** **deb + AppImage**, x86_64 first, GTK/WebKitGTK 4.1 declared as runtime dependencies.
**Reasoning:** deb covers Debian/Ubuntu CI and installs; AppImage covers other distros without a
package-manager install. **Trade-offs:** two bundle pipelines; AppImage cannot bundle a matching
WebKitGTK, so host compatibility still matters. rpm and aarch64 are deferred.

## TD-13 — Repo governance for a new app package

**Context:** `scripts/boundary-check.mjs` has a hardcoded `ALLOWED_DEPENDENCIES` map; every new
workspace package must be registered or `pnpm lint` fails; API contract changes require join review.

**Options:** make the desktop code a new `@conduit/desktop` package; put it inside `@conduit/cli`;
skip the boundary check for apps.

**Selected:** new `@conduit/desktop` package registered in the boundary checker with
`['@conduit/api']`, plus a M9 milestone entry in `ROADMAP.md` and the API contract update documented
in `docs/ARCHITECTURE.md` §5. **Reasoning:** keeps the dependency rule intact and makes the
contract change reviewable. **Trade-offs:** a docs/config PR must land before or with D1; the sidecar
lives inside the desktop package (not a second workspace package) to avoid a second allowlist entry.
