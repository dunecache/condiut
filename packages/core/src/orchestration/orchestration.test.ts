import { ValidationError } from '@conduit/shared';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  openDatabase,
  resolveDataLayout,
  closeDatabase,
  runMigrations,
} from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { ChildRegistry } from './children.js';
import { CancelCascade, assertBudget, assertDepth } from './limits.js';
import { ChildScheduler } from './scheduler.js';
import { aggregateOutcomes } from './aggregation.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('M4 orchestration primitives', () => {
  it('persists parent-child links', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-children-'));
    created.push(dir);
    const handle = openDatabase(resolveDataLayout(dir));
    runMigrations(handle.db, migrationsDir);
    const registry = new ChildRegistry(handle.db);
    const link = await registry.link({
      parentSessionId: 'sess_parent',
      childSessionId: 'sess_child',
      runId: 'run_1',
      depth: 1,
    });
    await registry.finish(link.id, 'completed', 'done');
    expect((await registry.byParent('sess_parent'))[0]).toMatchObject({
      status: 'completed',
      result: 'done',
    });
    expect((await registry.byChild('sess_child'))?.status).toBe('completed');
    closeDatabase(handle);
  });

  it('enforces depth and budget structurally', () => {
    expect(() => assertDepth(3, { maxDepth: 2, childTimeoutMs: 1000 })).toThrow(ValidationError);
    expect(() =>
      assertBudget(90, 20, { maxDepth: 2, childTimeoutMs: 1000, maxBudgetTokens: 100 }),
    ).toThrow(/budget/);
  });

  it('cascades cancellation to descendants', () => {
    const cascade = new CancelCascade();
    cascade.register('parent', 'child');
    cascade.register('child', 'grandchild');
    expect(cascade.cancel('parent')).toEqual(['child', 'grandchild']);
  });

  it('caps concurrency and drains FIFO', async () => {
    const scheduler = new ChildScheduler(2);
    const order: string[] = [];
    const tasks = ['a', 'b', 'c', 'd'].map((key) =>
      scheduler.run(key, async () => {
        order.push(`start:${key}`);
        await new Promise((resolve) => setTimeout(resolve, 10));
        order.push(`end:${key}`);
        return key;
      }),
    );
    expect(await Promise.all(tasks)).toEqual(['a', 'b', 'c', 'd']);
    expect(order.indexOf('start:c')).toBeGreaterThanOrEqual(order.indexOf('end:a'));
    expect(scheduler.status().completed).toBe(4);
  });

  it('keeps sibling results on partial failure', () => {
    const aggregate = aggregateOutcomes([
      { childSessionId: 'a', status: 'completed', result: 'ok' },
      { childSessionId: 'b', status: 'failed', error: 'boom' },
      { childSessionId: 'c', status: 'completed', result: 'ok' },
    ]);
    expect(aggregate.status).toBe('partial');
    expect(aggregate.outcomes[0]?.result).toBe('ok');
    expect(aggregate.outcomes[1]?.error).toBe('boom');
  });
});
