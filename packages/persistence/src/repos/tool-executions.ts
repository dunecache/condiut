import type { ConduitDatabase } from '../db/connection.js';
import { toolExecutions } from '../schema/operations.js';
import { createCrudRepository } from './factory.js';

/** Repository for toolExecutions. */
export function createToolExecutionsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, toolExecutions, toolExecutions.id, {
    appendOnly: true,
  });
}
