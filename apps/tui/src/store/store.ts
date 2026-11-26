import type { ConduitApi, ConduitEventEnvelope } from '@conduit/api';
import {
  initialState,
  projectEvent,
  type ScreenId,
  type Settings,
  type TuiState,
} from './state.js';

/** Store lives outside React; notifications are batched to one per microtask. */
export class TuiStore {
  private state: TuiState;
  private readonly listeners = new Set<() => void>();
  private readonly seen = new WeakSet<object>();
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
    if (this.seen.has(event)) return;
    this.seen.add(event);
    this.state = projectEvent(this.state, event);
    this.scheduleFlush();
  }

  setScreen(screen: ScreenId): void {
    this.state = { ...this.state, screen };
    this.scheduleFlush();
  }

  updateSettings(patch: Partial<Settings>): void {
    this.state = { ...this.state, settings: { ...this.state.settings, ...patch } };
    this.scheduleFlush();
  }

  setData(screen: string, rows: unknown[]): void {
    this.state = { ...this.state, data: { ...this.state.data, [screen]: rows } };
    this.scheduleFlush();
  }

  dismissToast(id: string): void {
    this.state = { ...this.state, toasts: this.state.toasts.filter((toast) => toast.id !== id) };
    this.scheduleFlush();
  }

  async resolveApproval(id: string, decision: 'approved' | 'denied'): Promise<void> {
    if (this.api === undefined) return;
    if (decision === 'approved') await this.api.services.approvals.approve(id);
    else await this.api.services.approvals.deny(id);
  }

  setPromptFocus(focused: boolean): void {
    this.state = { ...this.state, promptFocus: focused };
    this.scheduleFlush();
  }

  setPrompt(prompt: string): void {
    this.state = { ...this.state, prompt };
    this.scheduleFlush();
  }

  selectAgent(id: string): void {
    this.state = { ...this.state, selectedAgentId: id };
    this.scheduleFlush();
  }

  /** Hydrate sidebar data from the API on startup. */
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
    this.setData('agents', agents);
    this.setData('sessions', sessions);
    this.setData('providers', providers);
    this.setData('projects', projects);
    this.setData('workspaces', workspaces);
    if (this.state.selectedAgentId === undefined && agents.length > 0) {
      this.selectAgent((agents[0] as { id: string }).id);
    }
  }

  /** Send a prompt through the API; streamed events will project into the store. */
  async runPrompt(prompt: string): Promise<void> {
    if (this.api === undefined || this.state.selectedAgentId === undefined) return;
    const controller = this.startRun();
    try {
      await this.api.services.approvals.execute({
        agentId: this.state.selectedAgentId,
        prompt,
        signal: controller.signal,
      });
    } catch (error) {
      this.consume({
        type: 'error',
        payload: { message: error instanceof Error ? error.message : 'run failed' },
        timestamp: new Date().toISOString(),
      });
    } finally {
      this.setPrompt('');
    }
  }

  startRun(): AbortController {
    this.abort = new AbortController();
    this.state = { ...this.state, runState: 'RUNNING' };
    this.scheduleFlush();
    return this.abort;
  }

  cancelRun(): void {
    this.abort?.abort();
    this.state = { ...this.state, runState: 'CANCELLED' };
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
