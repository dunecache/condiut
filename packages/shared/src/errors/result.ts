import type { ConduitError } from './conduit-error.js';
import type { SerializedError } from './schemas.js';

/** Structured result envelope for tool outcomes — failures are values, not exceptions. */
export type Result<T, E = SerializedError> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err(error: ConduitError): Result<never> {
  return { ok: false, error: error.toJSON() };
}

export function isOk<T, E>(result: Result<T, E>): result is { ok: true; value: T } {
  return result.ok;
}
