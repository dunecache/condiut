import type { ConduitApi, ConduitEventEnvelope } from '@conduit/api';
import {
  initialState,
  projectEvent,
  type Overlay,
  type RailMode,
  type ScreenId,
  type Settings,
  type TuiState,
} from './state.js';

/** Store lives outside React: idempotent by event id, ordered by sequence, batched notifications. */
export class TuiStore {
  private state: TuiState;
  private readonly listeners = new Set<() => void>();
  private readonly seenIds = new Set<string>();
  private readonly seenObjects = new WeakSet<object>();
  private readonly perRunSequence = new Map<string, number>();
  private lastGlobalSequence = 0;
  private flushScheduled = false;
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
    this.state = projectEvent(this.state, event);
    this.scheduleFlush();
  }

  setScreen(screen: ScreenId): void {
    this.patch({ screen, overlay: null });
  }

  toggleRail(): void {
    this.patch({ railVisible: !this.state.railVisible });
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
    this.patch({ promptFocus: focused });
  }

  setPrompt(prompt: string): void {
    this.patch({ prompt });
  }

  selectAgent(id: string): void {
    this.patch({ selectedAgentId: id });
  }

  selectConnection(id: string, modelId?: string): void {
    this.patch({ selectedConnectionId: id, ...(modelId !== undefined ? { modelId } : {}) });
  }

  setDiff(text: string): void {
    this.patch({ diffText: text, overlay: 'diff' });
  }

  focusSession(id: string): void {
    this.patch({ focusedSessionId: id });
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

  private patch(partial: Partial<TuiState>): void {
    this.state = { ...this.state, ...partial };
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      for (const listener of this.listeners) listener();
    });
  }
}
