import type { ConduitError } from './conduit-error.js';
import type { SerializedError } from './schemas.js';
/** Structured result envelope for tool outcomes — failures are values, not exceptions. */
export type Result<T, E = SerializedError> =
  | {
      ok: true;
      value: T;
    }
  | {
      ok: false;
      error: E;
    };
export declare function ok<T>(value: T): Result<T>;
export declare function err(error: ConduitError): Result<never>;
export declare function isOk<T, E>(
  result: Result<T, E>,
): result is {
  ok: true;
  value: T;
};
//# sourceMappingURL=result.d.ts.map
