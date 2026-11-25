import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closeDatabase,
  createAgentsRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { EventBus } from '@conduit/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import { SessionManager } from './manager.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-core-session-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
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
  return { handle, events: new EventBus() };
}

describe('session manager', () => {
  it('persists history across manager instances', async () => {
    const { handle, events } = await boot();
    const manager = new SessionManager(handle.db, events);
    const session = await manager.create({ agentId: 'agent_1', label: 'first' });
    await manager.appendMessage(session.id, 'user', 'hello');
    await manager.appendMessage(session.id, 'assistant', 'hi');

    const reloaded = new SessionManager(handle.db, events);
    expect((await reloaded.history(session.id)).map((m) => m.content)).toEqual(['hello', 'hi']);
    expect((await reloaded.get(session.id)).label).toBe('first');
    closeDatabase(handle);
  });

  it('keeps two sessions of one agent independent', async () => {
    const { handle, events } = await boot();
    const manager = new SessionManager(handle.db, events);
    const a = await manager.create({ agentId: 'agent_1' });
    const b = await manager.create({ agentId: 'agent_1' });
    await manager.appendMessage(a.id, 'user', 'only-a');
    expect(await manager.history(a.id)).toHaveLength(1);
    expect(await manager.history(b.id)).toHaveLength(0);
    expect(await manager.list('agent_1')).toHaveLength(2);
    closeDatabase(handle);
  });

  it('emits session.* events during operations', async () => {
    const { handle, events } = await boot();
    const manager = new SessionManager(handle.db, events);
    const seen: string[] = [];
    const reader = (async () => {
      for await (const event of events.stream('session.created')) {
        seen.push(event.type);
        break;
      }
    })();
    const session = await manager.create({ agentId: 'agent_1' });
    expect(await manager.state(session.id)).toBe('idle');
    await manager.close(session.id);
    expect(await manager.state(session.id)).toBe('closed');
    await manager.resume(session.id);
    expect(await manager.state(session.id)).toBe('idle');
    await reader;
    expect(seen).toEqual(['session.created']);
    await events.dispose();
    closeDatabase(handle);
  });
});
