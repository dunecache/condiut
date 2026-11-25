import type { ConduitDatabase } from '../db/connection.js';
import { tasks } from '../schema/core.js';
import { createCrudRepository } from './factory.js';

/** Repository for tasks. */
export function createTasksRepository(db: ConduitDatabase) {
  return createCrudRepository(db, tasks, tasks.id, {});
}
