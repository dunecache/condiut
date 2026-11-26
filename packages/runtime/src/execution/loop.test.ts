import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closeDatabase,
  createAgentsRepository,
  createSessionsRepository,
  createTasksRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { EventBus } from '../events/bus.js';
import type { CompletionResult } from '../llm/adapter.js';
import { RunLifecycle } from './lifecycle.js';
import { runAgentLoop } from './loop.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-loop-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  const now = '2026-01-01T00:00:00.000Z';
  await createAgentsRepository(handle.db).create({
    id: 'agent_1',
    name: 'a',
    description: '',
    prompt: 'p',
    providerConnectionId: 'conn_1',
    model: '{}',
    tools: '[]',
    skills: '[]',
    permissions: '[]',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });
  await createSessionsRepository(handle.db).create({
    id: 'sess_1',
    agentId: 'agent_1',
    label: null,
    workspaceId: null,
    state: 'idle',
    createdAt: now,
    updatedAt: now,
  });
  await createTasksRepository(handle.db).create({
    id: 'task_1',
    objective: 'do',
    agentId: 'agent_1',
    teamId: null,
    state: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  return { handle, events: new EventBus(), lifecycle: new RunLifecycle(handle.db, new EventBus()) };
}

const completion = (toolCall?: CompletionResult['toolCalls'][number]): CompletionResult => ({
  text: toolCall === undefined ? 'done' : '',
  toolCalls: toolCall === undefined ? [] : [toolCall],
  usage: { inputTokens: 1, outputTokens: 1, cachedTokens: 0 },
  finishReason: toolCall === undefined ? 'stop' : 'tool-calls',
});

describe('agent execution loop', () => {
  it('completes a two-step tool loop with full message history', async () => {
    const { handle, events } = await boot();
    const lifecycle = new RunLifecycle(handle.db, events);
    let calls = 0;
    const recorded: string[] = [];
    const result = await runAgentLoop(
      {
        sessionId: 'sess_1',
        taskId: 'task_1',
        systemPrompt: 'sys',
        prompt: 'go',
        model: 'gpt-5',
      },
      {
        events,
        lifecycle,
        complete: async () => {
          calls += 1;
          return calls === 1
            ? completion({ id: 'call_1', name: 'fs.read', arguments: { path: 'a.txt' } })
            : completion();
        },
        executeTool: async () => ({ ok: true, output: { content: 'file body' } }),
        recordMessage: async (_sid, role, content) => {
          recorded.push(`${role}:${content}`);
        },
      },
    );
    expect(result.state).toBe('COMPLETED');
    expect(result.messages.map((m) => m.role)).toEqual(['system', 'user', 'tool', 'assistant']);
    expect(recorded).toHaveLength(3);
    expect(result.usage.inputTokens).toBe(2);
    await events.dispose();
    closeDatabase(handle);
  });

  it('stops on max iterations', async () => {
    const { handle, events } = await boot();
    const lifecycle = new RunLifecycle(handle.db, events);
    const result = await runAgentLoop(
      {
        sessionId: 'sess_1',
        taskId: 'task_1',
        systemPrompt: 'sys',
        prompt: 'go',
        model: 'gpt-5',
      },
      {
        events,
        lifecycle,
        maxIterations: 2,
        complete: async () => completion({ id: 'c', name: 'fs.read', arguments: {} }),
        executeTool: async () => ({ ok: true, output: {} }),
        recordMessage: async () => undefined,
      },
    );
    expect(result.state).toBe('FAILED');
    expect(result.failureReason).toMatch(/max iterations/);
    closeDatabase(handle);
  });

  it('cancels promptly and preserves partial history', async () => {
    const { handle, events } = await boot();
    const lifecycle = new RunLifecycle(handle.db, events);
    const controller = new AbortController();
    const partial: string[] = [];
    const result = await runAgentLoop(
      {
        sessionId: 'sess_1',
        taskId: 'task_1',
        systemPrompt: 'sys',
        prompt: 'go',
        model: 'gpt-5',
        signal: controller.signal,
      },
      {
        events,
        lifecycle,
        complete: async () => {
          controller.abort();
          return completion();
        },
        executeTool: async () => ({ ok: true, output: {} }),
        recordMessage: async (_sid, _role, content) => {
          partial.push(content);
        },
      },
    );
    expect(result.state).toBe('CANCELLED');
    expect(partial).toContain('go');
    closeDatabase(handle);
  });
});
