/**
 * The only boundary between the webview and the Rust host. Every call is a value-returning RPC:
 * failures come back as `{ ok: false, error }` rather than raw thrown strings, and no request
 * arguments (which may contain secrets) are ever logged.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Core lifecycle state reported by `conduit_status`. */
export type CoreStatusState = 'starting' | 'ready' | 'error' | 'closing';

/** Result of `conduit_status`. */
export interface ConduitStatus {
  state: 'starting' | 'ready' | 'error';
  version: string;
  dataDir?: string;
}

/** Push notification on `conduit://status`. */
export interface StatusNotification {
  state: CoreStatusState;
  message?: string;
}

/** Structured error forwarded from the sidecar; never contains a credential literal. */
export interface ApiErrorInfo {
  name: string;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/** Wire envelope on `conduit://event`. `sequence` is monotonic, `id` is stable. */
export interface EventEnvelope {
  id?: string;
  sequence?: number;
  type: string;
  payload: unknown;
  timestamp: string;
}

/** Errors are data so callers can render them without exception plumbing. */
export type CallResult<T> = { ok: true; value: T } | { ok: false; error: ApiErrorInfo };

/** Minimal surface the store needs from the IPC bridge. */
export interface ApiClient {
  status(): Promise<ConduitStatus>;
  call<T>(
    service: string,
    method: string,
    args?: Record<string, unknown>,
  ): Promise<CallResult<T>>;
  cancel(requestId: string): Promise<boolean>;
  onEvent(listener: (envelope: EventEnvelope) => void): Promise<() => void>;
  onStatus(listener: (status: StatusNotification) => void): Promise<() => void>;
}

/** Test-double surface: the real client plus deterministic emitters for pushed events. */
export interface FakeApiClient extends ApiClient {
  emitEvent(envelope: EventEnvelope): void;
  emitStatus(status: StatusNotification): void;
}

/** Return the host-reported status without leaking its data directory into logs. */
async function readStatus(): Promise<ConduitStatus> {
  return invoke<ConduitStatus>('conduit_status');
}

/** Convert an unknown listener payload into an envelope, ignoring malformed frames. */
function asEnvelope(value: unknown): EventEnvelope | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const candidate = value as Partial<EventEnvelope>;
  if (typeof candidate.type !== 'string' || typeof candidate.timestamp !== 'string') {
    return undefined;
  }
  return {
    ...(candidate.id === undefined ? {} : { id: candidate.id }),
    ...(candidate.sequence === undefined ? {} : { sequence: candidate.sequence }),
    type: candidate.type,
    payload: candidate.payload,
    timestamp: candidate.timestamp,
  };
}

/** Convert an unknown listener payload into a status notification. */
function asStatus(value: unknown): StatusNotification | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const candidate = value as Partial<StatusNotification>;
  if (
    candidate.state !== 'starting' &&
    candidate.state !== 'ready' &&
    candidate.state !== 'closing' &&
    candidate.state !== 'error'
  ) {
    return undefined;
  }
  return {
    state: candidate.state,
    ...(typeof candidate.message === 'string' ? { message: candidate.message } : {}),
  };
}

/** Build the real Tauri IPC client. */
export function createApiClient(): ApiClient {
  return {
    status: readStatus,

    async call<T>(
      service: string,
      method: string,
      args: Record<string, unknown> = {},
    ): Promise<CallResult<T>> {
      const response = await invoke<
        { ok: true; result: T } | { ok: false; error: ApiErrorInfo }
      >('conduit_call', { service, method, args });
      return response.ok
        ? { ok: true, value: response.result }
        : { ok: false, error: response.error };
    },

    async cancel(requestId): Promise<boolean> {
      const response = await invoke<{ ok: boolean }>('conduit_cancel', { requestId });
      return response.ok;
    },

    async onEvent(listener): Promise<() => void> {
      return listen('conduit://event', (event) => {
        const envelope = asEnvelope(event.payload);
        if (envelope !== undefined) listener(envelope);
      });
    },

    async onStatus(listener): Promise<() => void> {
      return listen('conduit://status', (event) => {
        const status = asStatus(event.payload);
        if (status !== undefined) listener(status);
      });
    },
  };
}
