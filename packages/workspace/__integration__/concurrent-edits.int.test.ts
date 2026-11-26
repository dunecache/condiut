import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConduitCore } from '@conduit/core';
import { afterEach, describe, expect, it } from 'vitest';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'conduit-m5-repo-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'conduit-m5-data-'));
  created.push(root, dataDir);
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  execFileSync('git', ['-C', root, 'config', 'user.email', 't@e.com']);
  execFileSync('git', ['-C', root, 'config', 'user.name', 'T']);
  writeFileSync(join(root, 'note.txt'), 'base\n');
  execFileSync('git', ['-C', root, 'add', 'note.txt']);
  execFileSync('git', ['-C', root, 'commit', '-q', '-m', 'base']);
  return { root, dataDir };
}

describe('M5-J1 concurrent-edit gate', () => {
  it('isolates two worktrees, reports conflicts, refuses dirty cleanup, and preserves work', async () => {
    const { root, dataDir } = fixture();
    const core = createConduitCore({ dataDir, workspaceRoot: root });

    const definition = await core.registry.createDefinition({ type: 'fixture', name: 'Fixture' });
    const providers = core.services.providers as {
      create(input: { providerDefinitionId: string; name: string }): Promise<{ id: string }>;
    };
    const connection = await providers.create({
      providerDefinitionId: definition.id,
      name: 'fixture',
    });
    const agents = core.services.agents as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const agent = await agents.create({
      name: 'worker',
      description: '',
      prompt: 'work',
      providerConnectionId: connection.id,
      model: { providerType: 'fixture', modelId: 'm' },
      tools: [],
      permissions: [],
    });
    const sessions = core.services.sessions as {
      create(input: { agentId: string }): Promise<{ id: string }>;
    };
    const sessionA = await sessions.create({ agentId: agent.id });
    const sessionB = await sessions.create({ agentId: agent.id });

    const projects = core.services.projects as {
      create(path: string): Promise<{ id: string }>;
      unregister(id: string): Promise<boolean>;
    };
    const project = await projects.create(root);
    const workspaces = core.services.workspaces as {
      assign(input: {
        projectId: string;
        worktreeName: string;
        projectPath: string;
        sessionId: string;
      }): Promise<{ id: string; path: string; branch: string }>;
      info(sessionId: string): Promise<{ path: string; branch: string; status: string[] }>;
      orphans(projectId: string): Promise<{ unregisteredPaths: string[]; missingPaths: string[] }>;
      conflicts(projectId: string): Promise<{ contestedFiles: string[] }>;
      remove(id: string, discard?: boolean): Promise<boolean>;
    };
    const a = await workspaces.assign({
      projectId: project.id,
      worktreeName: 'agent-a',
      projectPath: root,
      sessionId: sessionA.id,
    });
    const b = await workspaces.assign({
      projectId: project.id,
      worktreeName: 'agent-b',
      projectPath: root,
      sessionId: sessionB.id,
    });
    expect(a.branch).not.toBe(b.branch);

    writeFileSync(join(a.path, 'note.txt'), 'from A\n');
    writeFileSync(join(b.path, 'note.txt'), 'from B\n');
    expect(core.workspaces.worktrees.diff(root, 'agent-a').files).toContain('note.txt');
    expect(core.workspaces.worktrees.diff(root, 'agent-a').diff).toContain('from A');
    expect(core.workspaces.worktrees.diff(root, 'agent-b').diff).toContain('from B');
    expect(
      (await workspaces.info(sessionA.id)).status.some((line) => line.includes('note.txt')),
    ).toBe(true);

    const conflicts = await workspaces.conflicts(project.id);
    expect(conflicts.contestedFiles).toContain('note.txt');
    const orphans = await workspaces.orphans(project.id);
    expect(orphans.unregisteredPaths).toEqual([]);
    expect(orphans.missingPaths).toEqual([]);

    await expect(core.workspaces.cleanup(a.id)).rejects.toThrow(/uncommitted/);
    expect((await workspaces.info(sessionA.id)).status.length).toBeGreaterThan(0);
    await workspaces.remove(a.id, true);
    await workspaces.remove(b.id, true);
    await expect(projects.unregister(project.id)).resolves.toBe(true);
    await core.close();
  });
});
