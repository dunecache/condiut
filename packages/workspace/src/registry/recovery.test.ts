import { describe, expect, it } from 'vitest';
import { detectConflicts, detectOrphans } from '../worktree/inspect.js';

describe('workspace recovery helpers', () => {
  it('detects orphans in both directions', () => {
    const result = detectOrphans(
      ['/repo/.agent-workspaces/a', '/repo/.agent-workspaces/b'],
      [
        { path: '/repo/.agent-workspaces/a' } as never,
        { path: '/repo/.agent-workspaces/missing' } as never,
      ],
      (path) => path !== '/repo/.agent-workspaces/missing',
    );
    expect(result.unregisteredPaths).toEqual(['/repo/.agent-workspaces/b']);
    expect(result.missingPaths).toEqual(['/repo/.agent-workspaces/missing']);
  });

  it('flags files touched by two workspaces', () => {
    const report = detectConflicts(
      [{ id: 'ws_a' } as never, { id: 'ws_b' } as never],
      new Map([
        ['ws_a', ['a.txt']],
        ['ws_b', ['a.txt', 'b.txt']],
      ]),
    );
    expect(report.contestedFiles).toEqual(['a.txt']);
    expect(report.workspaces.sort()).toEqual(['ws_a', 'ws_b']);
  });
});
