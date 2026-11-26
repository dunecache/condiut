import { ProviderAuthError, ProviderNetworkError, ProviderRateLimitError } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RETRY_POLICY, retryDecision, withRetry } from './retry.js';

const policy = { ...DEFAULT_RETRY_POLICY, jitter: false, baseDelayMs: 1, maxDelayMs: 2 };

describe('retry policy', () => {
  it('follows the decision matrix', () => {
    expect(retryDecision(new ProviderRateLimitError('slow').toJSON(), 1, policy).retry).toBe(true);
    expect(retryDecision(new ProviderNetworkError('offline').toJSON(), 1, policy).retry).toBe(true);
    expect(retryDecision(new ProviderAuthError('bad key').toJSON(), 1, policy).retry).toBe(false);
    expect(retryDecision(new ProviderRateLimitError('slow').toJSON(), 3, policy).retry).toBe(false);
    expect(retryDecision(new ProviderRateLimitError('slow').toJSON(), 1, policy, 7).delayMs).toBe(
      7,
    );
  });

  it('records retry attribution in the result', async () => {
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw new ProviderNetworkError('temporary');
        return 'ok';
      },
      { policy, toError: (error) => (error as ProviderNetworkError).toJSON() },
    );
    expect(result.value).toBe('ok');
    expect(result.attempts).toBe(3);
  });

  it('aborts a pending retry promptly', async () => {
    const controller = new AbortController();
    const slowPolicy = { ...policy, maxAttempts: 5, baseDelayMs: 5000, maxDelayMs: 5000 };
    const pending = withRetry(
      async () => {
        throw new ProviderRateLimitError('slow');
      },
      {
        policy: slowPolicy,
        signal: controller.signal,
        toError: (error) => (error as ProviderRateLimitError).toJSON(),
      },
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  });
});
