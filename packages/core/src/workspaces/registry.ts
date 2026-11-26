import { createId, NotFoundError, ValidationError } from '@conduit/shared';
import {
  createWorkspacesRepository,
  workspaces as workspacesTable,
  type ConduitDatabase,
} from '@conduit/persistence';
import { WorktreeManager, type WorkspaceAssignment } from '@conduit/workspace';

interface Row {
  id: string;
  projectId: string;
  path: string;
  branch: string;
  agentId: string | null;
  sessionId: string | null;
  readOnly: boolean;
  createdAt: string;
  updatedAt: string;
}

function toAssignment(row: Row): WorkspaceAssignment {
  return {
    id: row.id,
    projectId: row.projectId,
    path: row.path,
    branch: row.branch,
    ...(row.agentId !== null ? { agentId: row.agentId } : {}),
    ...(row.sessionId !== null ? { sessionId: row.sessionId } : {}),
    readOnly: row.readOnly,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Persisted binding of project ↔ worktree ↔ branch ↔ agent ↔ session. */
export class WorkspaceRegistry {
  private readonly repo: ReturnType<typeof createWorkspacesRepository>;

  constructor(
    db: ConduitDatabase,
    private readonly worktrees = new WorktreeManager(),
  ) {
    this.repo = createWorkspacesRepository(db);
  }

  async assign(input: {
    projectId: string;
    worktreeName: string;
    projectPath: string;
    agentId?: string;
    sessionId?: string;
    readOnly?: boolean;
  }): Promise<WorkspaceAssignment> {
    const worktree = this.worktrees.create(input.projectPath, input.worktreeName);
    const existing = (await this.repo.list({ limit: 1000 })).find(
      (row) => row.path === worktree.path,
    );
    if (existing !== undefined) {
      throw new ValidationError('worktree already assigned', { details: { path: worktree.path } });
    }
    const now = new Date().toISOString();
    return toAssignment(
      await this.repo.create({
        id: createId('workspace'),
        projectId: input.projectId,
        path: worktree.path,
        branch: worktree.branch,
        agentId: input.agentId ?? null,
        sessionId: input.sessionId ?? null,
        readOnly: input.readOnly ?? false,
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  async bySession(sessionId: string): Promise<WorkspaceAssignment | undefined> {
    const rows = await this.repo.listBy(workspacesTable.sessionId, sessionId, { limit: 1 });
    return rows[0] === undefined ? undefined : toAssignment(rows[0]);
  }

  async byAgent(agentId: string): Promise<WorkspaceAssignment | undefined> {
    const rows = await this.repo.listBy(workspacesTable.agentId, agentId, { limit: 1 });
    return rows[0] === undefined ? undefined : toAssignment(rows[0]);
  }

  async forProject(projectId: string): Promise<WorkspaceAssignment[]> {
    return (await this.repo.listBy(workspacesTable.projectId, projectId, { limit: 1000 })).map(
      toAssignment,
    );
  }

  async list(): Promise<WorkspaceAssignment[]> {
    return (await this.repo.list({ limit: 1000 })).map(toAssignment);
  }

  async unassign(id: string): Promise<boolean> {
    return this.repo.remove(id);
  }

  async require(id: string): Promise<WorkspaceAssignment> {
    const row = await this.repo.findById(id);
    if (row === undefined) throw new NotFoundError('workspace not found', { details: { id } });
    return toAssignment(row);
  }
}

export { WorktreeManager };
