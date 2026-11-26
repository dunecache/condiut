import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { enabledTools, loadCustomTools } from './loader.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('custom tool loading', () => {
  it('discovers, validates, and executes a project tool', async () => {
    const root = mkdtempSync(join(tmpdir(), 'conduit-custom-'));
    created.push(root);
    writeFileSync(
      join(root, 'conduit.tools.mjs'),
      `
      export default [{
        name: 'custom.hello',
        description: 'greets',
        inputSchema: { safeParse: (v) => ({ success: true, data: v }) },
        execute: (input) => ({ hello: input.name }),
      }];
    `,
    );
    const result = await loadCustomTools(root);
    expect(result.errors).toEqual([]);
    expect(result.tools).toHaveLength(1);
    const output = await result.tools[0]?.execute({ name: 'world' }, { workspaceRoot: root });
    expect(output).toEqual({ hello: 'world' });
    expect(enabledTools(result.tools, [])).toEqual([]);
  });

  it('skips a broken tool with an actionable error', async () => {
    const root = mkdtempSync(join(tmpdir(), 'conduit-broken-'));
    created.push(root);
    writeFileSync(join(root, 'conduit.tools.mjs'), 'export default [{ name: 42 }];');
    const result = await loadCustomTools(root);
    expect(result.tools).toHaveLength(0);
    expect(result.errors[0]).toMatch(/failed validation/);
  });
});
