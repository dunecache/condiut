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
