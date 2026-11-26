import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closeDatabase,
  createAgentsRepository,
  createSessionsRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { UsageTracker } from './tracker.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-usage-'));
  created.push(dir);
  return openDatabase(resolveDataLayout(dir));
}

describe('usage tracker', () => {
  it('persists usage and aggregates to exactly the sum of rows', async () => {
    const handle = boot();
    runMigrations(handle.db, migrationsDir);
    const now = '2026-01-01T00:00:00.000Z';
    await createAgentsRepository(handle.db).create({
      id: 'agent_1',
      name: 'writer',
      description: '',
      prompt: 'write',
      providerConnectionId: 'conn_1',
      model: '{}',
      tools: '[]',
      permissions: '[]',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    await createSessionsRepository(handle.db).create({
      id: 'sess_1',
      agentId: 'agent_1',
      label: null,
      workspaceId: null,
      state: 'idle',
      createdAt: now,
      updatedAt: now,
    });
    const tracker = new UsageTracker(handle.db, {
      'gpt-5': { inputMicros: 1_000_000, outputMicros: 2_000_000 },
    });
    for (let i = 0; i < 5; i += 1) {
      await tracker.record({
        sessionId: 'sess_1',
        connectionId: 'conn_1',
        model: 'gpt-5',
        usage: { inputTokens: 10, outputTokens: 4, cachedTokens: 1 },
        durationMs: 12,
        retryCount: i > 0 ? 1 : 0,
      });
    }
    const totals = await tracker.totals({ sessionId: 'sess_1', agentId: 'agent_1' });
    expect(totals).toEqual({
      requests: 5,
      inputTokens: 50,
      outputTokens: 20,
      cachedTokens: 5,
      costMicros: 90,
    });
    expect(await tracker.assertAppendOnly('does-not-exist')).toBe(true);
    closeDatabase(handle);
  });
});
