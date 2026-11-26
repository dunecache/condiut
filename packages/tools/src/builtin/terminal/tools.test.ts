import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { termExecTool } from './tools.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function context() {
  const root = mkdtempSync(join(tmpdir(), 'conduit-term-'));
  created.push(root);
  return { workspaceRoot: root };
}

describe('terminal tool', () => {
  it('captures output and exit codes', async () => {
    const output = await termExecTool.execute(
      { argv: ['sh', '-c', 'printf hello; exit 3'], timeoutMs: 1000, maxOutputBytes: 1000 },
      context(),
    );
    expect(output.output).toBe('hello');
    expect(output.exitCode).toBe(3);
    expect(output.truncated).toBe(false);
  });

  it('kills a long-running process at timeout', async () => {
    const output = await termExecTool.execute(
      { argv: ['sh', '-c', 'sleep 10'], timeoutMs: 100, maxOutputBytes: 1000 },
      context(),
    );
    expect(output.killed).toBe(true);
    expect(output.exitCode).toBe(137);
  });

  it('truncates bounded output', async () => {
    const output = await termExecTool.execute(
      { argv: ['sh', '-c', 'printf abcdefghij'], timeoutMs: 1000, maxOutputBytes: 4 },
      context(),
    );
    expect(output.truncated).toBe(true);
    expect(output.output.length).toBe(4);
  });

  it('propagates abort', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    const output = await termExecTool.execute(
      { argv: ['sh', '-c', 'sleep 10'], timeoutMs: 2000, maxOutputBytes: 1000 },
      { ...context(), signal: controller.signal },
    );
    expect(output.killed).toBe(true);
  });
});
