import { ValidationError } from '@conduit/shared';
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
import { afterEach, describe, expect, it } from 'vitest';
import { TeamManager } from './manager.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-teams-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  const repo = createAgentsRepository(handle.db);
  for (const id of ['agent_m', 'agent_w']) {
    await repo.create({
      id,
      name: id,
      description: '',
      prompt: 'p',
      providerConnectionId: 'conn_1',
      model: '{}',
      tools: '[]',
      skills: '[]',
      permissions: '[]',
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
  }
  return handle;
}

describe('team configuration', () => {
  it('rejects a manager who is not a member', async () => {
    const handle = await boot();
    const teams = new TeamManager(handle.db);
    await expect(
      teams.create({ name: 'bad', managerAgentId: 'agent_m', memberAgentIds: ['agent_w'] }),
    ).rejects.toBeInstanceOf(ValidationError);
    closeDatabase(handle);
  });

  it('creates a reusable team with a live status snapshot', async () => {
    const handle = await boot();
    const teams = new TeamManager(handle.db);
    const team = await teams.create({
      name: 'crew',
      managerAgentId: 'agent_m',
      memberAgentIds: ['agent_m', 'agent_w'],
    });
    expect((await teams.membersOf(team.id)).map((m) => m.role).sort()).toEqual([
      'manager',
      'member',
    ]);
    const status = await teams.status(team.id);
    expect(status.map((s) => s.agentId).sort()).toEqual(['agent_m', 'agent_w']);
    closeDatabase(handle);
  });
});
