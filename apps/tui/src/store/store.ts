import type { ConduitApi, ConduitEventEnvelope } from '@conduit/api';
import { stripControl } from '../render/text.js';
import { isActiveRun } from './run-status.js';
import {
  initialState,
  projectEvent,
  type Overlay,
  type RailMode,
  type ScreenId,
  type Settings,
  type TuiState,
} from './state.js';

/** Cap stream-driven repaints at ~30 fps in addition to microtask coalescing. */
const FRAME_MS = 33;

/** Store lives outside React: idempotent by event id, ordered by sequence, batched notifications. */
export class TuiStore {
  private state: TuiState;
  private readonly listeners = new Set<() => void>();
  private readonly seenIds = new Set<string>();
  private readonly seenObjects = new WeakSet<object>();
  private readonly perRunSequence = new Map<string, number>();
  private lastGlobalSequence = 0;
  private flushScheduled = false;
  private lastFlushAt = 0;
  private draftBeforeHistory?: string;
  private viewportLocked = false;
  private abort?: AbortController;
  private api?: ConduitApi;

  constructor(settings?: Settings) {
    this.state = initialState(settings);
  }

  getSnapshot = (): TuiState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  attach(api: ConduitApi): void {
    this.api = api;
    void (async () => {
      for await (const event of api.events) this.consume(event);
    })();
  }

  consume(event: ConduitEventEnvelope): void {
    if (event.id !== undefined) {
      if (this.seenIds.has(event.id)) return;
      this.seenIds.add(event.id);
    } else if (this.seenObjects.has(event)) {
      return;
    } else {
      this.seenObjects.add(event);
    }
    if (event.sequence !== undefined && event.sequence < this.lastGlobalSequence) return;
    if (event.sequence !== undefined) this.lastGlobalSequence = event.sequence;
    const runId = (event.payload as { runId?: string } | null)?.runId;
    if (event.sequence !== undefined && runId !== undefined) {
      const last = this.perRunSequence.get(runId) ?? 0;
      if (event.sequence < last) return;
      this.perRunSequence.set(runId, event.sequence);
    }
    const before = new Set(
      this.state.approvals.filter((item) => item.status === 'pending').map((item) => item.id),
    );
    this.state = projectEvent(this.state, event);
    if (event.type === 'permission.request.raised' && this.state.overlay === null) {
      const fresh = this.state.approvals.find(
        (item) => item.status === 'pending' && !before.has(item.id),
      );
      if (fresh !== undefined) {
        // Focus follows the card; the typing guard still protects the decision keys.
        this.state = {
          ...this.state,
          focusedApprovalId: fresh.id,
          focusArea: 'approval',
          promptFocus: false,
        };
      }
    }
    this.scheduleFlush();
  }

  setScreen(screen: ScreenId): void {
    this.patch({ screen, overlay: null });
  }

  /** Wide layouts dock the rail; mid-width layouts open it as a transient overlay. */
  toggleRail(): void {
    const width = this.state.viewport.width;
    if (width >= 100) this.patch({ railVisible: !this.state.railVisible });
    else if (width >= 60) this.patch({ overlay: this.state.overlay === 'rail' ? null : 'rail' });
  }

  setRailMode(mode: RailMode): void {
    this.patch({ railMode: mode, railVisible: true });
  }

  setOverlay(overlay: Overlay): void {
    this.patch({ overlay });
  }

  setTaskSubTab(tab: TuiState['taskSubTab']): void {
    this.patch({ taskSubTab: tab });
  }

  setSettingsSubTab(tab: TuiState['settingsSubTab']): void {
    this.patch({ settingsSubTab: tab });
  }

  setPromptFocus(focused: boolean): void {
    this.patch({ promptFocus: focused, focusArea: focused ? 'composer' : 'transcript' });
  }

  /** Focus is explicit — an approval never steals the composer's keys. */
  setFocusArea(area: TuiState['focusArea']): void {
    this.patch({ focusArea: area, promptFocus: area === 'composer' });
  }

  /** Every keystroke refreshes the typing guard, so approvals cannot be hit by accident. */
  noteTyping(): void {
    this.patch({ lastTypingAt: Date.now() });
  }

  setPrompt(prompt: string): void {
    this.patch({ prompt, historyIndex: undefined, lastTypingAt: Date.now() });
  }

  setViewport(width: number, height: number): void {
    if (this.viewportLocked) return;
    if (width === this.state.viewport.width && height === this.state.viewport.height) return;
    this.patch({ viewport: { width, height } });
  }

  /** Test hook: pin the viewport so frame assertions stay deterministic under resize events. */
  lockViewport(width: number, height: number): void {
    this.viewportLocked = true;
    this.patch({ viewport: { width, height } });
  }

  isViewportLocked(): boolean {
    return this.viewportLocked;
  }

  /** Follow mode is a view concern only — it never changes the transcript. */
  setFollow(follow: boolean): void {
    this.patch({
      follow,
      ...(follow
        ? { scrollOffset: 0 }
        : {
            followAnchor: this.state.rows.length,
            scrollOffset: Math.max(0, this.state.rows.length - 1),
          }),
    });
  }

  scrollBy(delta: number): void {
    const wasFollowing = this.state.follow;
    this.patch({
      scrollOffset: Math.max(0, this.state.scrollOffset + delta),
      follow: false,
      ...(wasFollowing ? { followAnchor: this.state.rows.length } : {}),
    });
  }

  focusApproval(id?: string): void {
    const pending = this.state.approvals.find((item) => item.status === 'pending');
    const target = id ?? pending?.id;
    this.patch({
      focusedApprovalId: target,
      focusArea: target === undefined ? 'transcript' : 'approval',
      promptFocus: false,
    });
  }

  selectAgent(id: string): void {
    this.patch({ selectedAgentId: id });
  }

  selectConnection(id: string, modelId?: string): void {
    this.patch({ selectedConnectionId: id, ...(modelId !== undefined ? { modelId } : {}) });
  }

  setDiff(text: string): void {
    this.patch({ diffText: stripControl(text), overlay: 'diff' });
  }

  focusSession(id: string): void {
    this.patch({ focusedSessionId: id });
  }

  async newSession(): Promise<void> {
    if (this.api === undefined || this.state.selectedAgentId === undefined) return;
    const created = await this.api.services.sessions.create({
      agentId: this.state.selectedAgentId as Parameters<
        typeof this.api.services.sessions.create
      >[0]['agentId'],
      state: 'idle' as const,
    });
    this.patch({ focusedSessionId: created.id });
    await this.loadInitial();
  }

  focusChild(id?: string): void {
    this.patch({ focusedChildId: id });
  }

  updateSettings(patch: Partial<Settings>): void {
    this.patch({ settings: { ...this.state.settings, ...patch } });
  }

  setData(screen: string, rows: unknown[]): void {
    this.patch({ data: { ...this.state.data, [screen]: rows } });
  }

  setSelection(screen: string, index: number): void {
    this.patch({ selection: { ...this.state.selection, [screen]: Math.max(0, index) } });
  }

  setFilter(screen: string, filter: string): void {
    this.patch({ filters: { ...this.state.filters, [screen]: filter } });
  }

  /** Notices stay in the status line briefly; errors stay until acted on. */
  noteCommand(id: string): void {
    this.patch({
      recentCommands: [id, ...this.state.recentCommands.filter((item) => item !== id)].slice(0, 10),
    });
  }

  notify(message: string): void {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.patch({ toasts: [...this.state.toasts, { id, message }] });
    setTimeout(() => {
      this.patch({ toasts: this.state.toasts.filter((toast) => toast.id !== id) });
    }, 3000);
  }

  async testConnection(id: string): Promise<void> {
    if (this.api === undefined) return;
    const result = await this.api.services.providers.testConnection(id);
    this.notify(
      result.ok ? `connection ok: ${result.message}` : `connection failed: ${result.message}`,
    );
  }

  async loadInitial(): Promise<void> {
    if (this.api === undefined) return;
    const services = this.api.services;
    const [agents, sessions, providers, projects, workspaces] = await Promise.all([
      services.agents.list(),
      services.sessions.list(),
      services.providers.list(),
      services.projects.list(),
      services.workspaces.list(),
    ]);
    this.patch({
      data: {
        ...this.state.data,
        agents,
        sessions,
        connections: providers,
        projects,
        workspaces,
      },
      ...(this.state.selectedAgentId === undefined && agents.length > 0
        ? { selectedAgentId: (agents[0] as { id: string }).id }
        : {}),
      ...(this.state.selectedConnectionId === undefined && providers.length > 0
        ? { selectedConnectionId: (providers[0] as { id: string }).id }
        : {}),
    });
  }

  /** No optimistic state: only events update the run state and approval status. */
  async runPrompt(prompt: string): Promise<void> {
    if (this.api === undefined || this.state.selectedAgentId === undefined) return;
    if (isActiveRun(this.state.runState)) {
      this.patch({ queued: [...this.state.queued, stripControl(prompt)] });
      return;
    }
    this.abort = new AbortController();
    try {
      await this.api.services.approvals.execute({
        agentId: this.state.selectedAgentId,
        prompt,
        signal: this.abort.signal,
      });
    } catch (error) {
      this.consume({
        type: 'error',
        payload: { message: error instanceof Error ? error.message : 'run failed' },
        timestamp: new Date().toISOString(),
      });
    }
  }

  cancelRun(): void {
    this.abort?.abort();
  }

  async resolveApproval(id: string, decision: 'approved' | 'denied'): Promise<void> {
    if (this.api === undefined) return;
    if (decision === 'approved') {
      const approval = this.state.approvals.find((item) => item.id === id);
      await this.api.services.approvals.approve(
        id,
        (approval?.scope ?? 'once') as 'once' | 'always-for-session',
      );
    } else {
      await this.api.services.approvals.deny(id);
    }
  }

  /**
   * Approval keys are ignored while the composer has focus and for 500 ms after typing. The card
   * holds focus until `esc`; typing anywhere else must never approve a sensitive operation.
   */
  async decideApproval(decision: 'approved' | 'denied'): Promise<boolean> {
    const state = this.state;
    if (state.focusArea !== 'approval' || Date.now() - state.lastTypingAt < 500) return false;
    const focused = state.approvals.find(
      (item) => item.id === state.focusedApprovalId && item.status === 'pending',
    );
    const pending = focused ?? state.approvals.find((item) => item.status === 'pending');
    if (pending === undefined) return false;
    await this.resolveApproval(pending.id, decision);
    return true;
  }

  recordHistory(text: string): void {
    this.draftBeforeHistory = undefined;
    this.patch({
      history: [text, ...this.state.history.filter((item) => item !== text)].slice(0, 100),
      historyIndex: undefined,
    });
  }

  /** Browse history only at the draft boundary; leaving history restores the unsent draft. */
  browseHistory(delta: number): void {
    const history = this.state.history;
    if (history.length === 0) return;
    if (this.draftBeforeHistory === undefined) this.draftBeforeHistory = this.state.prompt;
    const current = this.state.historyIndex ?? -1;
    const next = Math.max(-1, Math.min(history.length - 1, current + delta));
    this.patch({
      historyIndex: next,
      prompt: next === -1 ? this.draftBeforeHistory : (history[next] ?? ''),
    });
  }

  /** Bring a queued message back into the draft rather than dropping it. */
  editQueued(index: number): void {
    const queued = this.state.queued;
    const text = queued[index];
    if (text === undefined) return;
    this.patch({
      prompt: text,
      queued: queued.filter((_, position) => position !== index),
      promptFocus: true,
    });
  }

  private patch(partial: Partial<TuiState>): void {
    this.state = { ...this.state, ...partial };
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      const elapsed = Date.now() - this.lastFlushAt;
      if (elapsed >= FRAME_MS) {
        this.flush();
        return;
      }
      setTimeout(() => this.flush(), FRAME_MS - elapsed);
    });
  }

  private flush(): void {
    this.flushScheduled = false;
    this.lastFlushAt = Date.now();
    for (const listener of this.listeners) listener();
  }
}
