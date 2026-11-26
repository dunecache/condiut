import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ValidationError } from '@conduit/shared';
import {
  closeDatabase,
  createSessionsRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { BUILTIN_TOOL_NAMES } from '@conduit/tools';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentManager, type NewAgent } from './manager.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

const base: NewAgent = {
  name: 'writer',
  description: '',
  prompt: 'write',
  providerConnectionId: 'conn_1',
  model: { providerType: 'openai', modelId: 'gpt-5' },
  tools: ['fs.read'],
  permissions: [],
};

function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-agents-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  return handle;
}

function manager(handle: ReturnType<typeof boot>) {
  return new AgentManager({
    db: handle.db,
    knownConnection: async (id) => id === 'conn_1',
    knownTool: (name) => (BUILTIN_TOOL_NAMES as readonly string[]).includes(name),
  });
}

describe('agent definitions', () => {
  it('rejects invalid config with field-level errors', async () => {
    const handle = boot();
    const m = manager(handle);
    await expect(m.create({ ...base, providerConnectionId: 'conn_unknown' })).rejects.toMatchObject(
      {
        details: expect.objectContaining({ providerConnectionId: 'unknown provider connection' }),
      },
    );
    await expect(m.create({ ...base, tools: ['bogus.tool'] })).rejects.toBeInstanceOf(
      ValidationError,
    );
    closeDatabase(handle);
  });

  it('duplicates into an independent definition and serves concurrent sessions', async () => {
    const handle = boot();
    const m = manager(handle);
    const agent = await m.create(base);
    const copy = await m.duplicate(agent.id);
    expect(copy.id).not.toBe(agent.id);
    expect(copy.name).toContain('(copy)');

    const sessions = createSessionsRepository(handle.db);
    for (const label of ['a', 'b']) {
      await sessions.create({
        id: `sess_${label}`,
        agentId: agent.id,
        label,
        workspaceId: null,
        state: 'idle',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    }
    expect(await m.listSessionsOf(agent.id)).toHaveLength(2);
    await m.remove(agent.id);
    expect((await m.get(agent.id)).status).toBe('deleted');
    closeDatabase(handle);
  });
});
