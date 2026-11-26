import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DomainError, ValidationError } from '@conduit/shared';

export interface WorktreeInfo {
  name: string;
  path: string;
  branch: string;
}

export interface WorktreeDiff {
  files: string[];
  diff: string;
  truncated: boolean;
}

function git(cwd: string, args: string[]): string {
  try {
    return execFileSync('git', ['-C', cwd, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const stderr =
      error instanceof Error && 'stderr' in error
        ? String((error as { stderr: unknown }).stderr)
        : '';
    throw new DomainError(`git ${args[0] ?? ''} failed`, {
      cause: error,
      details: { stderr: stderr.slice(0, 500) },
    });
  }
}

/** Deterministic, collision-safe branch name for a worktree name. */
export function worktreeBranch(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const hash = createHash('sha256').update(name).digest('hex').slice(0, 8);
  return `agent/${slug || 'workspace'}-${hash}`;
}

/** Native-CLI Git worktree lifecycle. Worktrees are NOT a security boundary (AGENTS.md §12.3). */
export class WorktreeManager {
  /** Create a worktree under <project>/.agent-workspaces/<name> with a dedicated branch. */
  create(projectPath: string, name: string): WorktreeInfo {
    const root = resolve(projectPath);
    if (!existsSync(root)) throw new ValidationError('project path does not exist');
    const base = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    const branch = worktreeBranch(name);
    const path = join(root, '.agent-workspaces', name);
    mkdirSync(join(root, '.agent-workspaces'), { recursive: true });
    git(root, ['worktree', 'add', '-b', branch, path, base]);
    return { name, path, branch };
  }

  list(projectPath: string): WorktreeInfo[] {
    const root = resolve(projectPath);
    const output = git(root, ['worktree', 'list', '--porcelain']);
    const info: WorktreeInfo[] = [];
    let current: Partial<WorktreeInfo> = {};
    for (const line of output.split('\n')) {
      if (line.startsWith('worktree ')) current = { path: line.slice('worktree '.length) };
      else if (line.startsWith('branch '))
        current.branch = line.slice('branch '.length).replace('refs/heads/', '');
      else if (line.trim() === '') {
        if (current.path !== undefined) {
          info.push({
            name: current.path.split('/').pop() as string,
            path: current.path,
            branch: current.branch ?? '',
          });
        }
        current = {};
      }
    }
    return info.filter((entry) => entry.path.includes('.agent-workspaces'));
  }

  status(projectPath: string, name: string): string[] {
    const path = this.pathFor(projectPath, name);
    return git(path, ['status', '--porcelain']).split('\n').filter(Boolean);
  }

  /** Refuse to remove a dirty worktree unless explicitly discarded. */
  remove(projectPath: string, name: string, discard = false): void {
    const path = this.pathFor(projectPath, name);
    const dirty = git(path, ['status', '--porcelain']).trim().length > 0;
    if (dirty && !discard) {
      throw new DomainError('worktree has uncommitted work; refusing to remove', {
        details: { name, path },
      });
    }
    git(resolve(projectPath), ['worktree', 'remove', ...(discard ? ['--force'] : []), path]);
    rmSync(path, { recursive: true, force: true });
  }

  diff(projectPath: string, name: string): WorktreeDiff {
    const path = this.pathFor(projectPath, name);
    const raw = git(path, ['diff', '--no-color']);
    const truncated = raw.length > 20_000;
    return {
      files: git(path, ['diff', '--name-only']).split('\n').filter(Boolean),
      diff: raw.slice(0, 20_000),
      truncated,
    };
  }

  touchedFiles(projectPath: string, name: string): string[] {
    return this.status(projectPath, name)
      .map((line) => line.slice(3).trim())
      .filter(Boolean);
  }

  commits(projectPath: string, name: string, limit = 20): string[] {
    const path = this.pathFor(projectPath, name);
    if (!existsSync(path)) return [];
    return git(path, ['log', '--oneline', `-n${limit}`])
      .split('\n')
      .filter(Boolean);
  }

  private pathFor(projectPath: string, name: string): string {
    return join(resolve(projectPath), '.agent-workspaces', name);
  }
}
