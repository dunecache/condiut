import { describe, expect, it } from 'vitest';
import { verifyCore } from './verify-core.js';

describe('conduit verify-core', () => {
  it('exits successfully on a fresh data dir', async () => {
    const result = await verifyCore();
    expect(result.ok).toBe(true);
    expect(result.groups).toBeGreaterThanOrEqual(16);
  });
});
