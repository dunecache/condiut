import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

/** Parent delegates once; child edits a file with its own model/prompt. */
function scriptedAdapter(childConnectionId: string): ProviderAdapter {
  const capabilities: AdapterCapabilities = { streaming: true, toolCalling: true, vision: false };
  const usage = { inputTokens: 5, outputTokens: 2, cachedTokens: 0 };
  const complete = async (input: ChatInput): Promise<CompletionResult> => {
    const system = input.messages.find((message) => message.role === 'system')?.content ?? '';
    const toolTurns = input.messages.filter((message) => message.role === 'tool').length;
    if (system.includes('manager')) {
      if (toolTurns === 0) {
        return {
          text: '',
          usage,
          finishReason: 'tool-calls',
          toolCalls: [
            {
              id: 'spawn_1',
              name: 'agent.spawn',
              arguments: {
                name: 'developer',
                systemPrompt: 'you are a developer',
                prompt: 'edit the note',
                providerConnectionId: childConnectionId,
                model: { providerType: 'scripted', modelId: 'child-model' },
                tools: ['fs.edit'],
                permissions: [{ tool: 'fs.edit', effect: 'allow', resources: ['*'] }],
                parentSessionId: 'parent-session',
                depth: 0,
                background: false,
              },
            },
          ],
        };
      }
      return { text: 'manager done', toolCalls: [], usage, finishReason: 'stop' };
    }
    if (toolTurns === 0) {
      return {
        text: '',
        usage,
        finishReason: 'tool-calls',
        toolCalls: [
          {
            id: 'edit_1',
            name: 'fs.edit',
            arguments: { path: 'note.txt', find: 'hello', replace: 'child' },
          },
        ],
      };
    }
    return { text: 'child done', toolCalls: [], usage, finishReason: 'stop' };
  };
  return {
    name: 'scripted',
    capabilities: () => capabilities,
    complete,
    stream: async function* (): AsyncIterableIterator<AdapterStreamEvent> {
      yield { type: 'done', finishReason: 'stop' };
    },
    listModels: async () => ['manager-model', 'child-model'],
    testConnection: async (): Promise<ConnectionTestResult> => ({ ok: true, message: 'ok' }),
  };
}

describe('M4-J1 delegation gate', () => {
  it('manager spawns a differently-configured child that edits a file and persists the link', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'conduit-m4-data-'));
    const workspace = mkdtempSync(join(tmpdir(), 'conduit-m4-ws-'));
    created.push(dataDir, workspace);
    writeFileSync(join(workspace, 'note.txt'), 'hello');

    let childConnectionId = '';
    const core = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(childConnectionId),
    });

    const definition = await core.registry.createDefinition({ type: 'scripted', name: 'Scripted' });
    const providers = core.services.providers as {
      create(input: {
        providerDefinitionId: string;
        name: string;
        baseUrl: string;
        modelIds: string[];
      }): Promise<{ id: string }>;
    };
    const managerConnection = await providers.create({
      providerDefinitionId: definition.id,
      name: 'manager',
      baseUrl: 'http://fixture',
      modelIds: ['manager-model'],
    });
    const childConnection = await providers.create({
      providerDefinitionId: definition.id,
      name: 'child',
      baseUrl: 'http://fixture',
      modelIds: ['child-model'],
    });
    childConnectionId = childConnection.id;
    const agents = core.services.agents as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const agent = await agents.create({
      name: 'manager',
      description: '',
      prompt: 'you are a manager',
      providerConnectionId: managerConnection.id,
      model: { providerType: 'scripted', modelId: 'manager-model' },
      tools: ['agent.spawn', 'agent.wait'],
      permissions: [{ tool: 'agent.spawn', effect: 'allow', resources: ['*'] }],
    });

    const events: string[] = [];
    const sub = core.events.subscribe('child.spawned', { capacity: 100 });
    const listener = (async () => {
      for await (const event of sub) events.push(event.payload.childSessionId);
    })();

    const approvals = core.services.approvals as {
      execute(input: {
        agentId: string;
        prompt: string;
      }): Promise<{ state: string; text: string; sessionId: string }>;
    };
    const result = await approvals.execute({ agentId: agent.id, prompt: 'delegate the edit' });
    await sub.close();
    await listener;

    expect(result.state).toBe('COMPLETED');
    expect(result.text).toBe('manager done');
    const links = await core.engine.children.byParent(result.sessionId);
    expect(readFileSync(join(workspace, 'note.txt'), 'utf8')).toBe('child');
    expect(events).toHaveLength(1);
    expect(links).toHaveLength(1);
    expect(links[0]?.depth).toBe(1);
    await core.close();

    const restarted = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(childConnectionId),
    });
    expect(await restarted.engine.children.byParent(result.sessionId)).toHaveLength(1);
    await restarted.close();
  });
});
