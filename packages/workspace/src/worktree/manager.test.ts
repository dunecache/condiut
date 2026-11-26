import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WorktreeManager, worktreeBranch } from './manager.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'conduit-worktree-'));
  created.push(root);
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  execFileSync('git', ['-C', root, 'config', 'user.email', 't@e.com']);
  execFileSync('git', ['-C', root, 'config', 'user.name', 'T']);
  writeFileSync(join(root, 'a.txt'), 'one\n');
  execFileSync('git', ['-C', root, 'add', 'a.txt']);
  execFileSync('git', ['-C', root, 'commit', '-q', '-m', 'init']);
  return root;
}

describe('worktree manager', () => {
  it('creates, lists, diffs and removes worktrees on dedicated branches', () => {
    const root = fixture();
    const manager = new WorktreeManager();
    const wt = manager.create(root, 'agent-a');
    expect(wt.branch).toBe(worktreeBranch('agent-a'));
    expect(manager.list(root).some((entry) => entry.path === wt.path)).toBe(true);
    writeFileSync(join(wt.path, 'a.txt'), 'two\n');
    expect(manager.diff(root, 'agent-a').files).toContain('a.txt');
    expect(manager.touchedFiles(root, 'agent-a')).toContain('a.txt');
    writeFileSync(join(wt.path, 'a.txt'), 'one\n');
    manager.remove(root, 'agent-a');
    expect(manager.list(root).some((entry) => entry.path === wt.path)).toBe(false);
    expect(manager.commits(root, 'agent-a')).toEqual([]);
  });

  it('refuses to remove a dirty worktree unless explicitly discarded', () => {
    const root = fixture();
    const manager = new WorktreeManager();
    const wt = manager.create(root, 'dirty');
    writeFileSync(join(wt.path, 'a.txt'), 'changed\n');
    expect(() => manager.remove(root, 'dirty')).toThrow(/uncommitted/);
    manager.remove(root, 'dirty', true);
    expect(existsCheck(wt.path)).toBe(false);
  });
});

function existsCheck(path: string): boolean {
  try {
    execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
