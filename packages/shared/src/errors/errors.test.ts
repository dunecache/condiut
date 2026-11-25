import { describe, expect, it } from 'vitest';
import {
  CancellationError,
  ConduitError,
  DomainError,
  PermissionError,
  ProviderAuthError,
  ProviderNetworkError,
  ProviderRateLimitError,
  ToolError,
  err,
  isOk,
  ok,
  serializedErrorSchema,
} from './index.js';

const cases: ConduitError[] = [
  new DomainError('bad state'),
  new ProviderAuthError('bad key'),
  new ProviderRateLimitError('slow down'),
  new ProviderNetworkError('offline'),
  new ToolError('tool failed'),
  new PermissionError('denied'),
  new CancellationError(),
];

describe('error model', () => {
  it('round-trips every error class through its Zod schema', () => {
    for (const error of cases) {
      expect(serializedErrorSchema.parse(error.toJSON())).toEqual(error.toJSON());
    }
  });

  it('distinguishes cancellation from failure', () => {
    const cancelled = new CancellationError().toJSON();
    const failed = new ToolError('boom').toJSON();
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.code).toBe('cancelled');
    expect(failed.cancelled).toBe(false);
  });

  it('uses structured result envelopes', () => {
    const success = ok(42);
    const failure = err(new ToolError('nope'));
    expect(isOk(success)).toBe(true);
    expect(isOk(failure)).toBe(false);
    if (!isOk(failure)) expect(failure.error.code).toBe('tool');
  });
});
