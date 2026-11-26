import type { ConduitDatabase } from '../db/connection.js';
import { agentChildren } from '../schema/orchestration.js';
import { createCrudRepository } from './factory.js';

export function createAgentChildrenRepository(db: ConduitDatabase) {
  return createCrudRepository(db, agentChildren, agentChildren.id);
}
