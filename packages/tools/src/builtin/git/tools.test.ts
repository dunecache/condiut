import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { gitBranchTool, gitDiffTool, gitLogTool, gitStatusTool } from './tools.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'conduit-git-'));
  created.push(root);
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  execFileSync('git', ['-C', root, 'config', 'user.email', 'test@example.com']);
  execFileSync('git', ['-C', root, 'config', 'user.name', 'Test']);
  writeFileSync(join(root, 'a.txt'), 'one\n');
  execFileSync('git', ['-C', root, 'add', 'a.txt']);
  execFileSync('git', ['-C', root, 'commit', '-q', '-m', 'initial']);
  writeFileSync(join(root, 'a.txt'), 'two\n');
  return root;
}

describe('git tools', () => {
  it('returns structured, bounded results from a fixture repo', async () => {
    const root = fixture();
    const ctx = { workspaceRoot: root };
    expect((await gitStatusTool.execute({ path: '.' }, ctx)).entries[0]).toContain('a.txt');
    expect((await gitDiffTool.execute({ path: '.' }, ctx)).diff).toContain('two');
    expect((await gitLogTool.execute({ path: '.', limit: 5 }, ctx)).commits[0]).toContain(
      'initial',
    );
    expect((await gitBranchTool.execute({ path: '.' }, ctx)).branch).toBe('main');
  });

  it('maps git failures to typed errors', async () => {
    const root = mkdtempSync(join(tmpdir(), 'conduit-notgit-'));
    created.push(root);
    expect(() => gitStatusTool.execute({ path: '.' }, { workspaceRoot: root })).toThrow(
      expect.objectContaining({ details: expect.objectContaining({ stderr: expect.any(String) }) }),
    );
  });
});
