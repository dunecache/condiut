import { existsSync } from 'node:fs';
import { createProjectsRepository, type ConduitDatabase } from '@conduit/persistence';
import {
  detectConflicts,
  detectOrphans,
  WorktreeManager,
  type ConflictReport,
  type WorkspaceInfoView,
} from '@conduit/workspace';
import { WorkspaceRegistry } from './registry.js';

/** Orphan recovery, safe cleanup, live info, and conflict detection (no auto-merge). */
export class WorkspaceRecovery {
  constructor(
    private readonly db: ConduitDatabase,
    readonly worktrees = new WorktreeManager(),
    readonly registry = new WorkspaceRegistry(db, worktrees),
  ) {}

  async orphans(
    projectId: string,
  ): Promise<{ unregisteredPaths: string[]; missingPaths: string[] }> {
    const project = await createProjectsRepository(this.db).findById(projectId);
    if (project === undefined) throw new Error(`project not found: ${projectId}`);
    const gitPaths = this.worktrees.list(project.path).map((entry) => entry.path);
    const assignments = await this.registry.forProject(projectId);
    return detectOrphans(gitPaths, assignments, existsSync);
  }

  /** Dirty worktrees are refused and reported unless the caller explicitly discards. */
  async cleanup(id: string, discard = false): Promise<void> {
    const assignment = await this.registry.require(id);
    const project = await createProjectsRepository(this.db).findById(assignment.projectId);
    if (project === undefined) throw new Error(`project not found: ${assignment.projectId}`);
    const name = assignment.path.split('/').pop() as string;
    this.worktrees.remove(project.path, name, discard);
    await this.registry.unassign(id);
  }

  async info(sessionIdOrWorkspaceId: string): Promise<WorkspaceInfoView> {
    const assignment =
      (await this.registry.bySession(sessionIdOrWorkspaceId)) ??
      (await this.registry.require(sessionIdOrWorkspaceId));
    const project = await createProjectsRepository(this.db).findById(assignment.projectId);
    if (project === undefined) throw new Error(`project not found: ${assignment.projectId}`);
    const name = assignment.path.split('/').pop() as string;
    return {
      path: assignment.path,
      branch: assignment.branch,
      status: this.worktrees.status(project.path, name),
      readOnly: assignment.readOnly,
    };
  }

  async conflicts(projectId: string): Promise<ConflictReport> {
    const assignments = await this.registry.forProject(projectId);
    const project = await createProjectsRepository(this.db).findById(projectId);
    const touched = new Map<string, readonly string[]>();
    for (const assignment of assignments) {
      if (project === undefined) break;
      const name = assignment.path.split('/').pop() as string;
      touched.set(assignment.id, this.worktrees.touchedFiles(project.path, name));
    }
    return detectConflicts(assignments, touched);
  }
}

export function createWorkspaceRecovery(db: ConduitDatabase): WorkspaceRecovery {
  return new WorkspaceRecovery(db);
}
