import { DomainError } from '@conduit/shared';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closeDatabase,
  createAgentsRepository,
  createSessionsRepository,
  createTasksRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { EventBus } from '../events/bus.js';
import { assertTransition, RunLifecycle } from './lifecycle.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-lifecycle-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  const now = '2026-01-01T00:00:00.000Z';
  await createAgentsRepository(handle.db).create({
    id: 'agent_1',
    name: 'a',
    description: '',
    prompt: 'p',
    providerConnectionId: 'conn_1',
    model: '{}',
    tools: '[]',
    skills: '[]',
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
  await createTasksRepository(handle.db).create({
    id: 'task_1',
    objective: 'do',
    agentId: 'agent_1',
    teamId: null,
    state: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  return { handle, events: new EventBus() };
}

describe('run lifecycle', () => {
  it('rejects illegal transitions from a table', () => {
    expect(() => assertTransition('CREATED', 'COMPLETED')).toThrow(DomainError);
    expect(() => assertTransition('COMPLETED', 'RUNNING')).toThrow(DomainError);
    expect(() => assertTransition('RUNNING', 'STREAMING')).not.toThrow();
  });

  it('persists and publishes every transition', async () => {
    const { handle, events } = await boot();
    const lifecycle = new RunLifecycle(handle.db, events);
    const seen: string[] = [];
    const reader = (async () => {
      for await (const event of events.stream('run.state.changed')) {
        seen.push(event.payload.state);
        if (event.payload.state === 'COMPLETED') break;
      }
    })();
    const run = await lifecycle.create('sess_1', 'task_1');
    await lifecycle.transition(run.id, 'QUEUED');
    await lifecycle.transition(run.id, 'RUNNING');
    await lifecycle.transition(run.id, 'STREAMING');
    await lifecycle.transition(run.id, 'COMPLETED');
    await reader;
    expect(seen).toEqual(['QUEUED', 'RUNNING', 'STREAMING', 'COMPLETED']);
    expect((await lifecycle.get(run.id)).state).toBe('COMPLETED');
    await events.dispose();
    closeDatabase(handle);
  });

  it('records a failure reason on failed runs', async () => {
    const { handle, events } = await boot();
    const lifecycle = new RunLifecycle(handle.db, events);
    const run = await lifecycle.create('sess_1', 'task_1');
    await lifecycle.transition(run.id, 'QUEUED');
    await lifecycle.transition(run.id, 'RUNNING');
    await lifecycle.transition(run.id, 'FAILED', 'boom');
    expect(await lifecycle.get(run.id)).toMatchObject({ state: 'FAILED', failureReason: 'boom' });
    closeDatabase(handle);
  });
});
