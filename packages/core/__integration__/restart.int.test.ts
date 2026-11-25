import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentsRepository, createTasksRepository } from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { createConduitCore } from '../src/index.js';

interface SessionsLike {
  create(input: { agentId: string; label?: string }): Promise<{ id: string; label?: string }>;
  get(id: string): Promise<{ id: string; label?: string } | undefined>;
  list(): Promise<unknown[]>;
}

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('M1-J1 composition root', () => {
  it('keeps agent/session/task state across a fresh boot (MVP criterion 10)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-restart-'));
    created.push(dir);
    const now = '2026-01-01T00:00:00.000Z';

    const first = createConduitCore({ dataDir: dir });
    await createAgentsRepository(first.handle.db).create({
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
    await createTasksRepository(first.handle.db).create({
      id: 'task_1',
      objective: 'build',
      agentId: 'agent_1',
      teamId: null,
      state: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    const sessions = first.services.sessions as SessionsLike;
    const session = await sessions.create({ agentId: 'agent_1', label: 'persisted' });
    first.close();

    // A new composition root on the same data dir simulates a process restart.
    const second = createConduitCore({ dataDir: dir });
    const reloaded = second.services.sessions as SessionsLike;
    expect((await reloaded.get(session.id))?.label).toBe('persisted');
    expect(await reloaded.list()).toHaveLength(1);
    expect(await createTasksRepository(second.handle.db).findById('task_1')).toBeDefined();
    await second.close();
  });
});
