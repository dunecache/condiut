import { createId, NotFoundError, ValidationError, type Project } from '@conduit/shared';
import {
  createProjectsRepository,
  createWorkspacesRepository,
  projects as projectsTable,
  workspaces as workspacesTable,
  type ConduitDatabase,
} from '@conduit/persistence';
import { detectGitProject } from '@conduit/workspace';

/** Project registration backed by the persistence layer. No worktree logic (M5). */
export class ProjectService {
  private readonly repo: ReturnType<typeof createProjectsRepository>;
  private readonly workspaces: ReturnType<typeof createWorkspacesRepository>;

  constructor(private readonly db: ConduitDatabase) {
    this.repo = createProjectsRepository(db);
    this.workspaces = createWorkspacesRepository(db);
  }

  /** Detect and register (or idempotently update) a project from a path. */
  async register(path: string): Promise<Project> {
    const detected = detectGitProject(path);
    const existing = (await this.repo.listBy(projectsTable.path, detected.path))[0];
    const now = new Date().toISOString();
    if (existing !== undefined) {
      return (await this.repo.update(existing.id, {
        name: detected.name,
        defaultBranch: detected.defaultBranch,
      })) as Project;
    }
    return (await this.repo.create({
      id: createId('project'),
      name: detected.name,
      path: detected.path,
      defaultBranch: detected.defaultBranch,
      createdAt: now,
      updatedAt: now,
    })) as Project;
  }

  async list(): Promise<Project[]> {
    return (await this.repo.list({ limit: 1000 })) as Project[];
  }

  async unregister(id: string): Promise<boolean> {
    const active = await this.workspaces.listBy(workspacesTable.projectId, id, { limit: 1 });
    if (active.length > 0) {
      throw new ValidationError('cannot unregister a project with active workspaces', {
        details: { id },
      });
    }
    return this.repo.remove(id);
  }

  async get(id: string): Promise<Project> {
    const found = await this.repo.findById(id);
    if (found === undefined) throw new NotFoundError('project not found', { details: { id } });
    return found as Project;
  }
}
