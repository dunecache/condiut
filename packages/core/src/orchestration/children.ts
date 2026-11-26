import { createId, NotFoundError } from '@conduit/shared';
import {
  agentChildren as childrenTable,
  createAgentChildrenRepository,
  type ConduitDatabase,
} from '@conduit/persistence';

export interface ChildLink {
  id: string;
  parentSessionId: string;
  childSessionId: string;
  runId: string;
  depth: number;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  result?: string;
  error?: string;
}

interface Row {
  id: string;
  parentSessionId: string;
  childSessionId: string;
  runId: string;
  depth: number;
  status: string;
  result: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

function toLink(row: Row): ChildLink {
  return {
    id: row.id,
    parentSessionId: row.parentSessionId,
    childSessionId: row.childSessionId,
    runId: row.runId,
    depth: row.depth,
    status: row.status as ChildLink['status'],
    ...(row.result !== null ? { result: row.result } : {}),
    ...(row.error !== null ? { error: row.error } : {}),
  };
}

/** Persisted parent-child session registry with fresh-context guarantee. */
export class ChildRegistry {
  private readonly repo: ReturnType<typeof createAgentChildrenRepository>;

  constructor(db: ConduitDatabase) {
    this.repo = createAgentChildrenRepository(db);
  }

  async link(input: {
    parentSessionId: string;
    childSessionId: string;
    runId: string;
    depth: number;
  }): Promise<ChildLink> {
    const now = new Date().toISOString();
    return toLink(
      await this.repo.create({
        id: createId('agent'),
        parentSessionId: input.parentSessionId,
        childSessionId: input.childSessionId,
        runId: input.runId,
        depth: input.depth,
        status: 'running',
        result: null,
        error: null,
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  async finish(linkId: string, status: ChildLink['status'], payload?: string): Promise<ChildLink> {
    const row = await this.repo.update(linkId, {
      status,
      ...(status === 'failed' ? { error: payload ?? 'child failed' } : { result: payload ?? '' }),
    });
    if (row === undefined) throw new NotFoundError('child link not found', { details: { linkId } });
    return toLink(row);
  }

  async byParent(sessionId: string): Promise<ChildLink[]> {
    return (await this.repo.listBy(childrenTable.parentSessionId, sessionId, { limit: 1000 })).map(
      toLink,
    );
  }

  async byChild(sessionId: string): Promise<ChildLink | undefined> {
    const rows = await this.repo.listBy(childrenTable.childSessionId, sessionId, { limit: 1 });
    return rows[0] === undefined ? undefined : toLink(rows[0]);
  }

  async resumable(childSessionId: string): Promise<ChildLink> {
    const link = await this.byChild(childSessionId);
    if (link === undefined)
      throw new NotFoundError('child link not found', { details: { childSessionId } });
    return link;
  }
}
