import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createSessionsRepository,
  createTasksRepository,
  createUsageRecordsRepository,
} from '@conduit/persistence';
import type {
  AdapterCapabilities,
  AdapterStreamEvent,
  ChatInput,
  CompletionResult,
  ConnectionTestResult,
  ProviderAdapter,
} from '@conduit/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import { createConduitCore, type ConduitCore } from '../../src/index.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function fixture() {
  const dataDir = mkdtempSync(join(tmpdir(), 'conduit-m3-data-'));
  const workspace = mkdtempSync(join(tmpdir(), 'conduit-m3-workspace-'));
  created.push(dataDir, workspace);
  writeFileSync(join(workspace, 'note.txt'), 'hello');
  execFileSync('git', ['init', '-q', '-b', 'main', workspace]);
  return { dataDir, workspace };
}

/** Scripted provider: read → edit → shell → final text. No network. */
function scriptedAdapter(controllerRef: { current?: AbortController }): ProviderAdapter {
  const capabilities: AdapterCapabilities = { streaming: true, toolCalling: true, vision: false };
  const next = (input: ChatInput): CompletionResult => {
    if (controllerRef.current !== undefined) controllerRef.current.abort();
    const toolCalls = input.messages.filter((message) => message.role === 'tool').length;
    const usage = { inputTokens: 10, outputTokens: 2, cachedTokens: 0 };
    if (toolCalls === 0)
      return {
        text: '',
        toolCalls: [{ id: 'c1', name: 'fs.read', arguments: { path: 'note.txt' } }],
        usage,
        finishReason: 'tool-calls',
      };
    if (toolCalls === 1)
      return {
        text: '',
        toolCalls: [
          {
            id: 'c2',
            name: 'fs.edit',
            arguments: { path: 'note.txt', find: 'hello', replace: 'world' },
          },
        ],
        usage,
        finishReason: 'tool-calls',
      };
    if (toolCalls === 2)
      return {
        text: '',
        toolCalls: [
          {
            id: 'c3',
            name: 'term.exec',
            arguments: { argv: ['sh', '-c', 'cat note.txt'], timeoutMs: 1000, maxOutputBytes: 100 },
          },
        ],
        usage,
        finishReason: 'tool-calls',
      };
    return { text: 'done', toolCalls: [], usage, finishReason: 'stop' };
  };
  return {
    name: 'scripted',
    capabilities: () => capabilities,
    complete: async (input) => next(input),
    stream: async function* (): AsyncIterableIterator<AdapterStreamEvent> {
      yield { type: 'done', finishReason: 'stop' };
    },
    listModels: async () => ['gpt-5'],
    testConnection: async (): Promise<ConnectionTestResult> => ({
      ok: true,
      message: 'scripted adapter ready',
    }),
  };
}

/** Simulated client: auto-approve every raised permission request. */
function autoApprove(core: ConduitCore): { close: () => void; ids: string[] } {
  const ids: string[] = [];
  const subscriber = core.events.subscribe('permission.request.raised', { capacity: 100 });
  const listener = (async () => {
    for await (const event of subscriber) {
      ids.push(event.payload.requestId);
      core.engine.resolveApproval({
        requestId: event.payload.requestId,
        decision: 'approved',
        scope: 'once',
      });
    }
  })();
  return {
    ids,
    close() {
      subscriber.close();
      return listener;
    },
  };
}

describe('M3-J1 single-agent end-to-end', () => {
  it('reads, edits behind approvals, runs a command, persists, restarts and cancels', async () => {
    const { dataDir, workspace } = fixture();
    const controllerRef: { current?: AbortController } = {};
    const core = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(controllerRef),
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
    const connection = await providers.create({
      providerDefinitionId: definition.id,
      name: 'primary',
      baseUrl: 'http://fixture.local',
      modelIds: ['gpt-5'],
    });
    const agents = core.services.agents as {
      create(input: Record<string, unknown>): Promise<{ id: string }>;
    };
    const agent = await agents.create({
      name: 'coder',
      description: '',
      prompt: 'you are a coder',
      providerConnectionId: connection.id,
      model: { providerType: 'scripted', modelId: 'gpt-5' },
      tools: ['fs.read', 'fs.edit', 'term.exec', 'git.status'],
      permissions: [
        { tool: 'fs.read', effect: 'allow', resources: ['*'] },
        { tool: 'fs.edit', effect: 'ask', resources: ['*'] },
        { tool: 'term.exec', effect: 'ask', resources: ['*'] },
      ],
    });

    const client = autoApprove(core);
    await createTasksRepository(core.handle.db).create({
      id: 'task_e2e',
      objective: 'edit note',
      agentId: agent.id,
      teamId: null,
      state: 'pending',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const approvals = core.services.approvals as {
      execute(input: { agentId: string; taskId: string; prompt: string }): Promise<{
        state: string;
        text: string;
        sessionId: string;
        runId: string;
      }>;
    };
    const result = await approvals.execute({
      agentId: agent.id,
      taskId: 'task_e2e',
      prompt: 'edit the note',
    });
    await client.close();

    expect(result.state).toBe('COMPLETED');
    expect(result.text).toBe('done');
    expect(readFileSync(join(workspace, 'note.txt'), 'utf8')).toBe('world');
    expect(client.ids).toHaveLength(2);
    const usage = await createUsageRecordsRepository(core.handle.db).list();
    expect(usage.length).toBeGreaterThan(0);
    await core.close();

    // Restart: history survives a fresh composition root.
    const restarted = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(controllerRef),
    });
    const sessions = createSessionsRepository(restarted.handle.db);
    expect((await sessions.findById(result.sessionId))?.id).toBe(result.sessionId);
    expect(await sessions.list()).toHaveLength(1);
    await restarted.close();

    // Cancellation mid-run lands CANCELLED (with an approval client present).
    const controller = new AbortController();
    controllerRef.current = controller;
    const cancelCore = createConduitCore({
      dataDir,
      workspaceRoot: workspace,
      adapterFactory: () => scriptedAdapter(controllerRef),
    });
    const cancelClient = autoApprove(cancelCore);
    const cancelApprovals = cancelCore.services.approvals as {
      execute(input: {
        agentId: string;
        taskId: string;
        prompt: string;
        signal?: AbortSignal;
      }): Promise<{
        state: string;
      }>;
    };
    const cancelled = await cancelApprovals.execute({
      agentId: agent.id,
      taskId: 'task_e2e',
      prompt: 'cancel me',
      signal: controller.signal,
    });
    await cancelClient.close();
    expect(cancelled.state).toBe('CANCELLED');
    await cancelCore.close();
  });
});
