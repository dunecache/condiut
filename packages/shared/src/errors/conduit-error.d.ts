import type { ErrorCode } from './codes.js';
import type { SerializedError } from './schemas.js';
export interface ConduitErrorOptions {
  cause?: unknown;
  details?: Record<string, unknown>;
}
/** Base class for every error thrown by Conduit. Never throw strings or plain objects. */
export declare class ConduitError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, options?: ConduitErrorOptions);
  /** Structured serialization; no stack traces or credentials are included. */
  toJSON(): SerializedError;
}
//# sourceMappingURL=conduit-error.d.ts.map
