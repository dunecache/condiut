import type { ConduitDatabase } from '../db/connection.js';
import { agents } from '../schema/core.js';
import { createCrudRepository } from './factory.js';

/** Repository for agents. */
export function createAgentsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, agents, agents.id, {
    softDelete: { field: 'status', value: 'deleted' },
  });
}
