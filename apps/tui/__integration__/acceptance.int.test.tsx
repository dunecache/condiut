import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render } from 'ink-testing-library';
import { createConduitCore } from '@conduit/api';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/app/app.js';
import { TuiStore } from '../src/store/store.js';

interface FixtureCapabilities {
  streaming: boolean;
  toolCalling: boolean;
  vision: boolean;
}
interface FixtureChatInput {
  model: string;
  messages: Array<{ role: string; content: string }>;
  parameters?: Record<string, unknown>;
}
interface FixtureUsage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}
interface FixtureCompletion {
  text: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  usage: FixtureUsage;
  finishReason: string;
}
interface FixtureAdapter {
  name: string;
  capabilities(): FixtureCapabilities;
  complete(input: FixtureChatInput): Promise<FixtureCompletion>;
  stream(): AsyncIterableIterator<{ type: 'done'; finishReason: string }>;
  listModels(): Promise<string[]>;
  testConnection(): Promise<{ ok: boolean; message: string }>;
}

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

/** Manager delegates; child edits a file with two approval-gated tools. */
function scriptedAdapter(childConnection: string): FixtureAdapter {
  const capabilities: FixtureCapabilities = { streaming: true, toolCalling: true, vision: false };
  const usage = { inputTokens: 10, outputTokens: 4, cachedTokens: 0 };
  const complete = async (input: FixtureChatInput): Promise<FixtureCompletion> => {
    const system = input.messages.find((m) => m.role === 'system')?.content ?? '';
    const turns = input.messages.filter((m) => m.role === 'tool').length;
    const call = (name: string, args: Record<string, unknown>): FixtureCompletion => ({
      text: '',
      usage,
      finishReason: 'tool-calls',
      toolCalls: [{ id: `${name}-${turns}`, name, arguments: args }],
    });
    if (system.includes('manager')) {
      if (turns === 0)
        return call('agent.spawn', {
          name: 'developer',
          systemPrompt: 'you are the developer',
          prompt: 'edit the note',
          providerConnectionId: childConnection,
          model: { providerType: 'fixture', modelId: 'developer-model' },
          tools: ['fs.read', 'fs.edit', 'term.exec'],
          parentSessionId: 'parent',
          depth: 0,
          background: false,
          permissions: [
            { tool: 'fs.read', effect: 'allow', resources: ['*'] },
            { tool: 'fs.edit', effect: 'ask', resources: ['*'] },
            { tool: 'term.exec', effect: 'ask', resources: ['*'] },
          ],
        });
      return { text: 'manager done', toolCalls: [], usage, finishReason: 'stop' };
    }
    if (turns === 0) return call('fs.read', { path: 'note.txt' });
    if (turns === 1) return call('fs.edit', { path: 'note.txt', find: 'base', replace: 'edited' });
    if (turns === 2)
      return call('term.exec', {
        argv: ['sh', '-c', 'cat note.txt'],
        timeoutMs: 1000,
        maxOutputBytes: 200,
      });
    return { text: 'developer done', toolCalls: [], usage, finishReason: 'stop' };
  };
  return {
    name: 'fixture',
    capabilities: () => capabilities,
    complete,
    stream: async function* (): AsyncIterableIterator<{ type: 'done'; finishReason: string }> {
      yield { type: 'done', finishReason: 'stop' };
    },
    listModels: async () => ['manager-model', 'developer-model'],
    testConnection: async (): Promise<{ ok: boolean; message: string }> => ({
      ok: true,
      message: 'fixture ready',
    }),
  };
}

describe('M7-J1 MVP acceptance walkthrough', () => {
  it('exercises all ten criteria through the TUI and API', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'conduit-mvp-data-'));
    const workspace = mkdtempSync(join(tmpdir(), 'conduit-mvp-repo-'));
    created.push(dataDir, workspace);
    execFileSync('git', ['init', '-q', '-b', 'main', workspace]);
    execFileSync('git', ['-C', workspace, 'config', 'user.email', 't@e.com']);
    execFileSync('git', ['-C', workspace, 'config', 'user.name', 'T']);
    writeFileSync(join(workspace, 'note.txt'), 'base\n');
    execFileSync('git', ['-C', workspace, 'add', 'note.txt']);
    execFileSync('git', ['-C', workspace, 'commit', '-q', '-m', 'base']);

    let childConnection = '';
    const core = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(childConnection) as never,
    });
    const store = new TuiStore();
    store.attach(core);
    const app = render(<App store={store} />);

    // 1. two named connections; 2. manager/developer on different models
    const definition = await (
      core.services.definitions as {
        create(input: Record<string, unknown>): Promise<{ id: string }>;
      }
    ).create({ type: 'fixture', name: 'Fixture' });
    const providers = core.services.providers as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const connectionA = await providers.create({
      providerDefinitionId: definition.id,
      name: 'manager-connection',
      baseUrl: 'http://fixture',
      modelIds: ['manager-model'],
    });
    const connectionB = await providers.create({
      providerDefinitionId: definition.id,
      name: 'developer-connection',
      baseUrl: 'http://fixture',
      modelIds: ['developer-model'],
    });
    childConnection = connectionB.id;
    expect(connectionA.id).not.toBe(connectionB.id);
    const agents = core.services.agents as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const manager = await agents.create({
      name: 'manager',
      description: '',
      prompt: 'you are the manager',
      providerConnectionId: connectionA.id,
      model: { providerType: 'fixture', modelId: 'manager-model' },
      tools: ['agent.spawn'],
      permissions: [{ tool: 'agent.spawn', effect: 'allow', resources: ['*'] }],
    });

    // 3, 6. project + independent worktree on a real Git repo
    const project = await (
      core.services.projects as { create(path: string): Promise<{ id: string }> }
    ).create(workspace);
    const managerSession = await (
      core.services.sessions as { create(input: { agentId: string }): Promise<{ id: string }> }
    ).create({ agentId: manager.id });
    await (
      core.services.workspaces as { assign(input: Record<string, unknown>): Promise<unknown> }
    ).assign({
      projectId: project.id,
      worktreeName: 'manager-wt',
      projectPath: workspace,
      sessionId: managerSession.id,
    });
    expect(
      (
        await (
          core.services.workspaces as {
            orphans(id: string): Promise<{ unregisteredPaths: string[] }>;
          }
        ).orphans(project.id)
      ).unregisteredPaths,
    ).toEqual([]);

    // 9. TUI approval prompts: simulate the user pressing approve for each ask request.
    const approvals: string[] = [];
    const listener = (async () => {
      const handled = new Set<string>();
      for (;;) {
        const pending = store
          .getSnapshot()
          .approvals.filter((item) => item.status === 'pending' && !handled.has(item.id));
        for (const item of pending) {
          handled.add(item.id);
          approvals.push(item.id);
          await (core.services.approvals as { approve(id: string): Promise<boolean> }).approve(
            item.id,
          );
        }
        if (approvals.length >= 2) break;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    })();

    // 4, 5, 7, 8. manager spawns child; both run tools; result returns to manager.
    const result = await (
      core.services.approvals as {
        execute(input: {
          agentId: string;
          sessionId: string;
          prompt: string;
        }): Promise<{ state: string; text: string; sessionId: string }>;
      }
    ).execute({ agentId: manager.id, sessionId: managerSession.id, prompt: 'ship the feature' });
    await listener;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.state).toBe('COMPLETED');
    expect(result.text).toBe('manager done');
    expect(readFileSync(join(workspace, 'note.txt'), 'utf8').trim()).toBe('edited');
    expect(approvals.length).toBe(2);
    expect(app.lastFrame()).toContain('conduit · chat');
    expect(store.getSnapshot().rows.some((row) => row.kind === 'tool')).toBe(true);
    expect(store.getSnapshot().approvals.length).toBe(2);
    expect(store.getSnapshot().rows.length).toBeGreaterThan(0);
    app.unmount();

    // 10. restart preserves history + workspace records
    await core.close();
    const restarted = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(childConnection) as never,
    });
    const sessions = restarted.services.sessions as { list(): Promise<unknown[]> };
    expect((await sessions.list()).length).toBeGreaterThanOrEqual(2);
    expect(
      (await (restarted.services.workspaces as { list(): Promise<unknown[]> }).list()).length,
    ).toBeGreaterThanOrEqual(1);
    expect(existsSync(join(workspace, '.git'))).toBe(true);
    await restarted.close();
  });
});
