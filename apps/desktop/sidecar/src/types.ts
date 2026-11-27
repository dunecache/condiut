/**
 * Local wire types for the Node sidecar bridge.
 *
 * Deliberately self-contained: the sidecar must compile before the extended core
 * types are built, and must never import core or AI SDK types across the boundary.
 */

/** The six error codes the bridge is allowed to surface to the desktop client. */
export type ApiErrorCode =
  'forbidden' | 'validation' | 'not_found' | 'provider' | 'cancelled' | 'internal';

/** JSON-safe error payload: no stack traces, details, arguments, or credentials. */
export interface ApiErrorPayload {
  name: 'ApiError';
  code: ApiErrorCode;
  message: string;
  cancelled: boolean;
}

/** Typed error raised by the bridge itself or mapped from a thrown core error. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }

  /** Structured form for the wire; never includes cause, details, or stack. */
  toJSON(): ApiErrorPayload {
    return {
      name: 'ApiError',
      code: this.code,
      message: this.message,
      cancelled: this.code === 'cancelled',
    };
  }
}

/** Parsed `/call` request payload. */
export interface CallRequest {
  id?: string;
  service: string;
  method: string;
  args?: unknown;
}

/** `/call` reply. Exactly one of `result` / `error` is present. */
export interface CallResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: ApiErrorPayload;
}

/** Minimal shape of a core event envelope as forwarded over SSE. */
export interface ConduitEventEnvelope {
  id?: string;
  sequence?: number;
  type: string;
  payload: unknown;
  timestamp: string;
}

/**
 * The slice of the application API the bridge depends on. Kept local so tests can
 * inject a fake core and so no unbuilt package types leak into this entrypoint.
 */
export interface ConduitApiLike {
  services: Record<string, Record<string, unknown>>;
  events: AsyncIterable<ConduitEventEnvelope>;
  close(): Promise<void>;
}

/** Dispatch function returned by `createHandler`. */
export type HandleCall = (
  service: string,
  method: string,
  args?: unknown,
  id?: string,
) => Promise<CallResponse>;
