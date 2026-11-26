import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { NotFoundError, ValidationError } from '@conduit/shared';

/** Detected Git project facts (no worktree logic — that is M5). */
export interface DetectedProject {
  path: string;
  name: string;
  defaultBranch: string;
}

function git(root: string, ...args: string[]): string {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/** Detect a Git repository and its default branch from a filesystem path. */
export function detectGitProject(inputPath: string): DetectedProject {
  const path = resolve(inputPath);
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new NotFoundError('path is not a directory', { details: { path } });
  }
  try {
    const bare = git(path, 'rev-parse', '--is-bare-repository').trim() === 'true';
    if (bare)
      throw new ValidationError('bare repositories cannot be registered as projects', {
        details: { path },
      });
    const root = git(path, 'rev-parse', '--show-toplevel');
    // symbolic-ref works on an empty repo with no commits; rev-parse handles detached HEAD.
    let defaultBranch: string;
    try {
      defaultBranch = git(root, 'symbolic-ref', '--short', 'HEAD');
    } catch {
      const head = git(root, 'rev-parse', '--abbrev-ref', 'HEAD').trim();
      defaultBranch = head === 'HEAD' ? 'detached' : head;
    }
    return { path: root, name: basename(root), defaultBranch };
  } catch (error) {
    if (error instanceof ValidationError) throw error;
    throw new NotFoundError('path is not a Git repository', {
      cause: error,
      details: { path },
    });
  }
}
