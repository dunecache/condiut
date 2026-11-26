import type { ConflictReport, WorkspaceAssignment } from '../registry/types.js';
import type { WorktreeManager } from './manager.js';

/** Files touched by more than one workspace — detection only, no automatic merge (M5). */
export function detectConflicts(
  assignments: readonly WorkspaceAssignment[],
  touched: ReadonlyMap<string, readonly string[]>,
): ConflictReport {
  const owners = new Map<string, string[]>();
  for (const assignment of assignments) {
    for (const file of touched.get(assignment.id) ?? []) {
      const list = owners.get(file) ?? [];
      list.push(assignment.id);
      owners.set(file, list);
    }
  }
  const contested = [...owners.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([file, list]) => ({ file, list }));
  return {
    contestedFiles: contested.map((entry) => entry.file),
    workspaces: [...new Set(contested.flatMap((entry) => entry.list))],
  };
}

/** Orphans in both directions: git worktree without registry row, and vice versa. */
export function detectOrphans(
  gitPaths: readonly string[],
  assignments: readonly WorkspaceAssignment[],
  exists: (path: string) => boolean,
): { unregisteredPaths: string[]; missingPaths: string[] } {
  const known = new Set(assignments.map((assignment) => assignment.path));
  return {
    unregisteredPaths: gitPaths.filter((path) => !known.has(path)),
    missingPaths: assignments
      .filter((assignment) => !exists(assignment.path))
      .map((assignment) => assignment.path),
  };
}

export type { WorktreeManager };
