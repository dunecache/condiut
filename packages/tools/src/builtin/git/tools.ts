import { execFileSync } from 'node:child_process';
import { ToolError } from '@conduit/shared';
import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';

const pathInput = z.object({ path: z.string().default('.') });
const logInput = pathInput.extend({ limit: z.number().int().positive().default(20) });

function git(root: string, args: string[]): string {
  try {
    return execFileSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const stderr =
      error instanceof Error && 'stderr' in error
        ? String((error as { stderr: unknown }).stderr)
        : '';
    throw new ToolError(`git ${args[0] ?? ''} failed`, {
      cause: error,
      details: { stderr: stderr.slice(0, 500) },
    });
  }
}

function tool<I, O>(
  name: string,
  description: string,
  inputSchema: z.ZodType<I>,
  run: (root: string, input: I) => O,
): ToolDefinition<I, O> {
  return {
    name,
    description,
    inputSchema,
    execute: (input, context) => run(context.workspaceRoot, input),
  };
}

/** Read-only Git tools; mutations arrive with worktrees in M5. */
export const gitStatusTool = tool(
  'git.status',
  'Porcelain status of the workspace repository.',
  pathInput,
  (root, input) => ({
    entries: git(root, ['status', '--porcelain', '--', input.path])
      .split('\n')
      .filter(Boolean)
      .slice(0, 200),
  }),
);

export const gitDiffTool = tool(
  'git.diff',
  'Unified diff of tracked changes.',
  pathInput,
  (root) => ({
    diff: git(root, ['diff', '--no-color']).slice(0, 20_000),
  }),
);

export const gitLogTool = tool('git.log', 'Recent commit subjects.', logInput, (root, input) => ({
  commits: git(root, ['log', '--oneline', `-n${input.limit}`])
    .split('\n')
    .filter(Boolean),
}));

export const gitBranchTool = tool('git.branch', 'Current branch name.', pathInput, (root) => ({
  branch: git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
}));

export const gitTools = [gitStatusTool, gitDiffTool, gitLogTool, gitBranchTool];
