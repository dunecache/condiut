import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveInside } from './paths.js';
import { fsEditTool, fsListTool, fsReadTool, fsSearchTool, fsWriteTool } from './tools.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'conduit-fs-'));
  created.push(root);
  writeFileSync(join(root, 'a.txt'), 'hello world\n');
  return root;
}

describe('filesystem tools', () => {
  it('reads, writes, edits, lists, and searches inside the root', async () => {
    const root = fixture();
    const context = { workspaceRoot: root };
    expect((await fsReadTool.execute({ path: 'a.txt' }, context)).content).toContain('hello');
    await fsWriteTool.execute({ path: 'b.txt', content: 'second file' }, context);
    expect((await fsListTool.execute({ path: '.' }, context)).entries).toContain('b.txt');
    const edit = await fsEditTool.execute(
      { path: 'a.txt', find: 'world', replace: 'there' },
      context,
    );
    expect(edit.replacements).toBe(1);
    expect(JSON.parse(edit.diff)).toMatchObject({ path: 'a.txt' });
    const search = await fsSearchTool.execute({ path: '.', pattern: 'second' }, context);
    expect(search.matches[0]?.path).toBe('b.txt');
  });

  it('rejects lexical, absolute, and symlink path escapes', () => {
    const root = fixture();
    expect(() => resolveInside(root, '../outside')).toThrow(/escapes/);
    expect(() => resolveInside(root, '/etc/passwd')).toThrow(/escapes/);
    const outside = mkdtempSync(join(tmpdir(), 'conduit-outside-'));
    created.push(outside);
    writeFileSync(join(outside, 'secret.txt'), 'secret');
    symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'));
    expect(() => resolveInside(root, 'link.txt')).toThrow(/escapes/);
  });

  it('keeps edit diffs machine-readable', async () => {
    const root = fixture();
    const result = await fsEditTool.execute(
      { path: 'a.txt', find: 'hello', replace: 'hi' },
      { workspaceRoot: root },
    );
    expect(result.diff.startsWith('{')).toBe(true);
    expect(result.replacements).toBe(1);
    expect(execFileSync('git', ['--version']).toString()).toContain('git');
  });
});
