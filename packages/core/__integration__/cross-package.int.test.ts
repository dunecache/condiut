import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentsRepository } from '@conduit/persistence';
import { EventBus } from '@conduit/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import { createConduitCore } from '../src/index.js';
import { SessionManager } from '../src/sessions/manager.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('M1-J2 cross-package integration', () => {
  it('wires services, repositories, and the event stream together', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-cross-'));
    created.push(dir);
    const core = createConduitCore({ dataDir: dir });
    const now = '2026-01-01T00:00:00.000Z';
    await createAgentsRepository(core.handle.db).create({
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

    const types: string[] = [];
    const reader = (async () => {
      for await (const event of core.eventStream) {
        types.push(event.type);
        if (types.length >= 2) break;
      }
    })();
    await Promise.resolve();

    const manager = new SessionManager(core.handle.db, core.events as EventBus);
    const session = await manager.create({ agentId: 'agent_1' });
    await manager.appendMessage(session.id, 'user', 'cross-package');

    await reader;
    expect(types).toContain('session.created');
    expect(types).toContain('message.appended');
    expect((await manager.history(session.id))[0]?.content).toBe('cross-package');
    await core.close();
  });
});
