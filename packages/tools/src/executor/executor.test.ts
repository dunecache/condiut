import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { ToolRegistry } from '../registry/registry.js';
import { ToolExecutor } from './executor.js';

function setup(toolExecute: (input: { value: number }) => unknown, timeoutMs = 500) {
  const registry = new ToolRegistry();
  const history: Array<{ ok: boolean; toolName: string }> = [];
  registry.register({
    name: 'fixture.tool',
    description: 'test tool',
    inputSchema: z.object({ value: z.number().min(1) }),
    execute: toolExecute,
  });
  const executor = new ToolExecutor({
    registry,
    history: async (record) => {
      history.push({ ok: record.ok, toolName: record.toolName });
    },
    defaultTimeoutMs: timeoutMs,
  });
  return { registry, executor, history };
}

describe('tool registry + executor', () => {
  it('validates input, executes, and records history', async () => {
    let calls = 0;
    const { executor, history } = setup((input) => {
      calls += 1;
      return { doubled: input.value * 2 };
    });
    const result = await executor.execute('fixture.tool', { value: 3 }, { workspaceRoot: '/' });
    expect(result.ok).toBe(true);
    expect(result.output).toEqual({ doubled: 6 });
    expect(calls).toBe(1);
    expect(history).toEqual([{ ok: true, toolName: 'fixture.tool' }]);
  });

  it('rejects invalid input before execute is called', async () => {
    let calls = 0;
    const { executor, history } = setup(() => {
      calls += 1;
    });
    const result = await executor.execute('fixture.tool', { value: -1 }, { workspaceRoot: '/' });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('tool');
    expect(calls).toBe(0);
    expect(history[0]?.ok).toBe(false);
  });

  it('bounds a hanging tool with a typed error', async () => {
    const { executor } = setup(() => new Promise(() => undefined), 30);
    const result = await executor.execute('fixture.tool', { value: 1 }, { workspaceRoot: '/' });
    expect(result.ok).toBe(false);
    expect(result.error?.message).toMatch(/timed out/);
  });
});
