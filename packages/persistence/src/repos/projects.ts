import type { ConduitDatabase } from '../db/connection.js';
import { projects } from '../schema/core.js';
import { createCrudRepository } from './factory.js';

/** Repository for projects. */
export function createProjectsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, projects, projects.id, {});
}
