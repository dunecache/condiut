import { CancellationError, type SerializedError } from '@conduit/shared';

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  jitter: boolean;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 200,
  maxDelayMs: 5_000,
  jitter: true,
};

export interface RetryDecision {
  retry: boolean;
  delayMs: number;
  reason: string;
}

/** Retry on rate-limit/network, never on auth, validation, permission, or cancellation. */
export function retryDecision(
  error: SerializedError,
  attempt: number,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY,
  retryAfterMs?: number,
): RetryDecision {
  const retryable = error.code === 'provider_rate_limit' || error.code === 'provider_network';
  if (!retryable) return { retry: false, delayMs: 0, reason: `non-retryable ${error.code}` };
  if (attempt >= policy.maxAttempts) {
    return { retry: false, delayMs: 0, reason: 'max attempts reached' };
  }
  const exponential = Math.min(policy.baseDelayMs * 2 ** (attempt - 1), policy.maxDelayMs);
  const delayMs =
    retryAfterMs ??
    (policy.jitter ? Math.round(exponential * (0.5 + Math.random() / 2)) : exponential);
  return { retry: true, delayMs, reason: `retryable ${error.code}` };
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new CancellationError());
      return;
    }
    const cleanup = (): void => signal?.removeEventListener('abort', onAbort);
    const onAbort = (): void => {
      cleanup();
      clearTimeout(timer);
      reject(new CancellationError());
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface RetryResult<T> {
  value: T;
  attempts: number;
}

/** Run an operation with bounded retries; returned attempt count feeds usage attribution. */
export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: {
    policy?: RetryPolicy;
    signal?: AbortSignal;
    onError?: (error: SerializedError, attempt: number) => void;
    retryAfterMs?: number;
    toError: (error: unknown) => SerializedError;
  },
): Promise<RetryResult<T>> {
  const policy = options.policy ?? DEFAULT_RETRY_POLICY;
  let lastError: SerializedError | undefined;
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    try {
      return { value: await operation(attempt), attempts: attempt };
    } catch (cause) {
      const error = options.toError(cause);
      lastError = error;
      options.onError?.(error, attempt);
      const decision = retryDecision(error, attempt, policy, options.retryAfterMs);
      if (!decision.retry) break;
      await wait(decision.delayMs, options.signal);
    }
  }
  throw lastError;
}
