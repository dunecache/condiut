import type { ConduitDatabase } from '../db/connection.js';
import { workspaces } from '../schema/work.js';
import { createCrudRepository } from './factory.js';

/** Repository for workspaces. */
export function createWorkspacesRepository(db: ConduitDatabase) {
  return createCrudRepository(db, workspaces, workspaces.id, {});
}
