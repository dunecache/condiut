import type { ErrorCode } from './codes.js';
import type { SerializedError } from './schemas.js';

export interface ConduitErrorOptions {
  cause?: unknown;
  details?: Record<string, unknown>;
}

/** Base class for every error thrown by Conduit. Never throw strings or plain objects. */
export class ConduitError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, options: ConduitErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    this.details = options.details ?? {};
  }

  /** Structured serialization; no stack traces or credentials are included. */
  toJSON(): SerializedError {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      cancelled: this.code === 'cancelled',
      details: this.details,
    };
  }
}
