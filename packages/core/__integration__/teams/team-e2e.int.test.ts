import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AdapterCapabilities,
  AdapterStreamEvent,
  ChatInput,
  CompletionResult,
  ConnectionTestResult,
  ProviderAdapter,
} from '@conduit/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import { createConduitCore } from '../../src/index.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

const mcpServer = fileURLToPath(
  new URL('../../../tools/src/mcp/__fixtures__/server.mjs', import.meta.url),
);

function scriptedAdapter(intervals: Array<{ start: number; end: number }>): ProviderAdapter {
  const capabilities: AdapterCapabilities = { streaming: true, toolCalling: true, vision: false };
  const usage = { inputTokens: 4, outputTokens: 2, cachedTokens: 0 };
  const complete = async (input: ChatInput): Promise<CompletionResult> => {
    const system = input.messages.find((m) => m.role === 'system')?.content ?? '';
    const toolTurns = input.messages.filter((m) => m.role === 'tool').length;
    if (toolTurns === 0 && !system.includes('manager')) {
      intervals.push({ start: Date.now(), end: 0 });
    }
    const call = (name: string, args: Record<string, unknown>): CompletionResult => ({
      text: '',
      usage,
      finishReason: 'tool-calls',
      toolCalls: [{ id: `${name}-call`, name, arguments: args }],
    });
    if (system.includes('frontend')) {
      if (toolTurns === 0) return call('fixture.echo', { text: 'mcp-fixture' });
      if (toolTurns === 1) return call('fs.write', { path: 'result.txt', content: 'frontend' });
      return { text: 'frontend done', toolCalls: [], usage, finishReason: 'stop' };
    }
    if (system.includes('backend')) {
      if (toolTurns === 0) return call('fs.write', { path: 'result.txt', content: 'backend' });
      return { text: 'backend done', toolCalls: [], usage, finishReason: 'stop' };
    }
    return { text: 'manager done', toolCalls: [], usage, finishReason: 'stop' };
  };
  return {
    name: 'scripted',
    capabilities: () => capabilities,
    complete,
    stream: async function* (): AsyncIterableIterator<AdapterStreamEvent> {
      yield { type: 'done', finishReason: 'stop' };
    },
    listModels: async () => ['m'],
    testConnection: async (): Promise<ConnectionTestResult> => ({ ok: true, message: 'ok' }),
  };
}

describe('M6-J1 team gate', () => {
  it('runs parallel members in separate worktrees with a skill and an MCP tool', async () => {
    const root = mkdtempSync(join(tmpdir(), 'conduit-m6-repo-'));
    const dataDir = mkdtempSync(join(tmpdir(), 'conduit-m6-data-'));
    created.push(root, dataDir);
    execFileSync('git', ['init', '-q', '-b', 'main', root]);
    execFileSync('git', ['-C', root, 'config', 'user.email', 't@e.com']);
    execFileSync('git', ['-C', root, 'config', 'user.name', 'T']);
    writeFileSync(join(root, 'note.txt'), 'base\n');
    execFileSync('git', ['-C', root, 'add', 'note.txt']);
    execFileSync('git', ['-C', root, 'commit', '-q', '-m', 'base']);
    const skillDir = join(root, 'skills', 'review');
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(
      join(skillDir, 'SKILL.md'),
      '---\nname: review\ndescription: reviews code\n---\nFULL SKILL BODY\n',
    );

    const intervals: Array<{ start: number; end: number }> = [];
    const core = createConduitCore({
      dataDir,
      workspaceRoot: root,
      adapterFactory: () => scriptedAdapter(intervals),
    });

    const definitions = core.services.definitions as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const definition = await definitions.create({ type: 'scripted', name: 'Scripted' });
    const providers = core.services.providers as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const connection = await providers.create({
      providerDefinitionId: definition.id,
      name: 'primary',
      baseUrl: 'http://fixture',
      modelIds: ['m'],
    });
    const agents = core.services.agents as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const makeAgent = (name: string, prompt: string, tools: string[], permissions: unknown[]) =>
      agents.create({
        name,
        description: '',
        prompt,
        providerConnectionId: connection.id,
        model: { providerType: 'scripted', modelId: 'm' },
        tools,
        permissions,
      });
    const manager = await makeAgent('manager', 'you are the manager', [], []);
    const frontend = await makeAgent(
      'frontend',
      'you are the frontend worker',
      ['fixture.echo', 'fs.write'],
      [
        { tool: 'fixture.echo', effect: 'allow', resources: ['*'] },
        { tool: 'fs.write', effect: 'allow', resources: ['*'] },
      ],
    );
    const backend = await makeAgent(
      'backend',
      'you are the backend worker',
      ['fs.write'],
      [{ tool: 'fs.write', effect: 'allow', resources: ['*'] }],
    );

    const teams = core.services.teams as {
      create(input: {
        name: string;
        managerAgentId: string;
        memberAgentIds: string[];
      }): Promise<{ id: string }>;
      status(id: string): Promise<unknown[]>;
    };
    const team = await teams.create({
      name: 'feature',
      managerAgentId: manager.id,
      memberAgentIds: [manager.id, frontend.id, backend.id],
    });

    const projects = core.services.projects as { create(path: string): Promise<{ id: string }> };
    const project = await projects.create(root);
    const sessions = core.services.sessions as {
      create(input: { agentId: string }): Promise<{ id: string }>;
    };
    const workspaces = core.services.workspaces as {
      assign(input: {
        projectId: string;
        worktreeName: string;
        projectPath: string;
        sessionId: string;
      }): Promise<{ path: string }>;
    };
    const sessionsByAgent = new Map<string, string>();
    const assignments: Array<[string, string]> = [
      [manager.id, 'manager-wt'],
      [frontend.id, 'frontend-wt'],
      [backend.id, 'backend-wt'],
    ];
    for (const [agentId, name] of assignments) {
      const session = await sessions.create({ agentId });
      sessionsByAgent.set(agentId, session.id);
      await workspaces.assign({
        projectId: project.id,
        worktreeName: name,
        projectPath: root,
        sessionId: session.id,
      });
    }

    const skills = core.services.skills as {
      summaries(): Promise<Array<{ name: string; description: string }>>;
      load(name: string): Promise<{ body: string }>;
    };
    const summaries = await skills.summaries();
    expect(summaries).toContainEqual({ name: 'review', description: 'reviews code' });
    expect((await skills.load('review')).body).toContain('FULL SKILL BODY');

    const mcp = core.services.mcp as {
      start(config: { name: string; command: string; args: string[] }): Promise<unknown>;
    };
    await mcp.start({ name: 'fixture', command: process.execPath, args: [mcpServer] });
    expect(core.engine.tools.names()).toContain('fixture.echo');

    const teamRuns = core.services.teams as {
      run(
        id: string,
        objective: string,
        constraints?: string[],
        sessions?: ReadonlyMap<string, string>,
      ): Promise<{ taskId: string; status: string }>;
    };
    const run = await teamRuns.run(team.id, 'ship the feature', [], sessionsByAgent);
    expect(run.status).toBe('completed');
    expect(core.teamRuns.context(run.taskId)?.objective).toBe('ship the feature');
    expect(await teams.status(team.id)).toHaveLength(3);

    expect(sessionsByAgent.size).toBe(3);
    const frontendSession = sessionsByAgent.get(frontend.id) as string;
    const backendSession = sessionsByAgent.get(backend.id) as string;
    const frontendWorkspace = await core.workspaces.registry.bySession(frontendSession);
    const backendWorkspace = await core.workspaces.registry.bySession(backendSession);
    expect(frontendWorkspace?.path).not.toBe(backendWorkspace?.path);
    expect(readFileSync(join(frontendWorkspace?.path as string, 'result.txt'), 'utf8')).toBe(
      'frontend',
    );
    expect(readFileSync(join(backendWorkspace?.path as string, 'result.txt'), 'utf8')).toBe(
      'backend',
    );
    expect(existsSync(join(root, 'result.txt'))).toBe(false);
    expect(intervals.length).toBeGreaterThanOrEqual(2);
    await core.close();
  });
});
