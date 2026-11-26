import { describe, expect, it } from 'vitest';
import { testConnection } from './test-connection.js';

describe('conduit test-connection', () => {
  it('reports an actionable error when no connection exists', async () => {
    const result = await testConnection();
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/no provider connection configured/);
  });
});
