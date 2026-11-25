import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, resolveDataLayout, runMigrations } from '../db/index.js';
import {
  createAgentsRepository,
  createApprovalsRepository,
  createArtifactsRepository,
  createMessagesRepository,
  createProjectsRepository,
  createProviderConnectionsRepository,
  createProviderDefinitionsRepository,
  createRunsRepository,
  createSessionsRepository,
  createTasksRepository,
  createTeamMembersRepository,
  createTeamsRepository,
  createToolExecutionsRepository,
  createUsageRecordsRepository,
  createWorkspacesRepository,
} from './index.js';

const migrationsDir = fileURLToPath(new URL('../../drizzle', import.meta.url));
const now = '2026-01-01T00:00:00.000Z';
const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-repos-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  return handle;
}

describe('repositories', () => {
  it('round-trips CRUD for every aggregate', async () => {
    const { db } = boot();

    const providers = createProviderDefinitionsRepository(db);
    const provider = await providers.create({
      id: 'prov_1',
      type: 'openai',
      name: 'OpenAI',
      createdAt: now,
      updatedAt: now,
    });
    expect((await providers.findById('prov_1'))?.name).toBe('OpenAI');

    const connections = createProviderConnectionsRepository(db);
    await connections.create({
      id: 'conn_1',
      providerDefinitionId: provider.id,
      name: 'default',
      config: '{}',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });

    const projects = createProjectsRepository(db);
    await projects.create({
      id: 'proj_1',
      name: 'repo',
      path: '/repo',
      defaultBranch: 'main',
      createdAt: now,
      updatedAt: now,
    });

    const agents = createAgentsRepository(db);
    await agents.create({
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

    const sessions = createSessionsRepository(db);
    await sessions.create({
      id: 'sess_1',
      agentId: 'agent_1',
      label: null,
      workspaceId: null,
      state: 'idle',
      createdAt: now,
      updatedAt: now,
    });

    const messages = createMessagesRepository(db);
    await messages.create({
      id: 'msg_1',
      sessionId: 'sess_1',
      role: 'user',
      content: 'hi',
      metadata: '{}',
      createdAt: now,
      updatedAt: now,
    });

    const tasks = createTasksRepository(db);
    await tasks.create({
      id: 'task_1',
      objective: 'build',
      agentId: 'agent_1',
      teamId: null,
      state: 'pending',
      createdAt: now,
      updatedAt: now,
    });

    const runs = createRunsRepository(db);
    await runs.create({
      id: 'run_1',
      taskId: 'task_1',
      sessionId: 'sess_1',
      state: 'CREATED',
      createdAt: now,
      updatedAt: now,
    });

    const teams = createTeamsRepository(db);
    await teams.create({
      id: 'team_1',
      name: 'crew',
      managerAgentId: 'agent_1',
      createdAt: now,
      updatedAt: now,
    });

    const members = createTeamMembersRepository(db);
    await members.create({
      teamId: 'team_1',
      agentId: 'agent_1',
      role: 'manager',
      createdAt: now,
      updatedAt: now,
    });

    const workspaces = createWorkspacesRepository(db);
    await workspaces.create({
      id: 'ws_1',
      projectId: 'proj_1',
      path: '/repo/.worktrees/a',
      branch: 'a',
      createdAt: now,
      updatedAt: now,
    });

    expect((await projects.update('proj_1', { path: '/repo2' }))?.path).toBe('/repo2');
    expect((await sessions.update('sess_1', { state: 'running' }))?.state).toBe('running');
    expect((await messages.update('msg_1', { content: 'hello' }))?.content).toBe('hello');
    expect((await tasks.update('task_1', { state: 'assigned' }))?.state).toBe('assigned');
    expect((await runs.update('run_1', { state: 'QUEUED' }))?.state).toBe('QUEUED');
    expect((await teams.update('team_1', { name: 'renamed' }))?.name).toBe('renamed');
    expect((await workspaces.update('ws_1', { branch: 'b' }))?.branch).toBe('b');
    expect((await projects.list()).some((row) => row.id === 'proj_1')).toBe(true);

    expect((await agents.findById('agent_1'))?.status).toBe('active');
    await agents.remove('agent_1');
    expect((await agents.findById('agent_1'))?.status).toBe('deleted');
    await connections.remove('conn_1');
    expect((await connections.findById('conn_1'))?.status).toBe('deleted');
  });

  it('rejects orphaned rows through foreign keys', async () => {
    const { sqlite } = boot();
    expect(() =>
      sqlite.exec(
        `INSERT INTO sessions (id,agent_id,state,created_at,updated_at) VALUES ('sess_bad','agent_missing','idle','${now}','${now}')`,
      ),
    ).toThrow();
  });

  it('guards append-only tables against update and delete', async () => {
    const { db } = boot();
    const toolExecutions = createToolExecutionsRepository(db);
    const usage = createUsageRecordsRepository(db);
    const approvals = createApprovalsRepository(db);
    const artifacts = createArtifactsRepository(db);

    await toolExecutions.create({
      id: 'tool_1',
      sessionId: 'sess_free',
      toolName: 'fs.read',
      input: '{}',
      output: null,
      outcome: 'ok',
      durationMs: 1,
      createdAt: now,
      updatedAt: now,
    });
    await usage.create({
      id: 'usage_1',
      sessionId: 'sess_free',
      runId: null,
      providerConnectionId: 'conn_free',
      inputTokens: 1,
      outputTokens: 2,
      createdAt: now,
      updatedAt: now,
    });
    await approvals.create({
      id: 'approval_1',
      sessionId: 'sess_free',
      toolName: 'shell',
      decision: 'approved',
      requestedAt: now,
      resolvedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await artifacts.create({
      id: 'art_1',
      sha256: 'a'.repeat(64),
      path: 'aa/bb',
      size: 1,
      mime: 'text/plain',
      ownerSessionId: null,
      ownerRunId: null,
      createdAt: now,
      updatedAt: now,
    });

    for (const repo of [toolExecutions, usage, approvals]) {
      await expect(repo.update('x', {})).rejects.toThrow('append-only');
      await expect(repo.remove('x')).rejects.toThrow('append-only');
    }
    expect((await artifacts.findById('art_1'))?.size).toBe(1);
  });
});
