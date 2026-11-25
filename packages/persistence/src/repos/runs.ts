import type { ConduitDatabase } from '../db/connection.js';
import { runs } from '../schema/core.js';
import { createCrudRepository } from './factory.js';

/** Repository for runs. */
export function createRunsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, runs, runs.id, {});
}
