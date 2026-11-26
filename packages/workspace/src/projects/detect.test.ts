import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectGitProject } from './detect.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

function fixtureRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-project-'));
  dirs.push(dir);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  return dir;
}

describe('project detection', () => {
  it('detects a fixture repository', () => {
    const detected = detectGitProject(fixtureRepo());
    expect(detected.name).toMatch(/^conduit-project-/);
    expect(detected.defaultBranch).toBe('main');
  });

  it('throws a typed error for a non-Git directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-notgit-'));
    dirs.push(dir);
    expect(() => detectGitProject(dir)).toThrow();
  });
});

describe('project registry hardening', () => {
  it('rejects bare repositories with a typed error', () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-bare-'));
    dirs.push(dir);
    execFileSync('git', ['init', '-q', '--bare', dir]);
    expect(() => detectGitProject(dir)).toThrow();
  });
});
