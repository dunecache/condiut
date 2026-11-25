import type { ConduitDatabase } from '../db/connection.js';
import { artifacts } from '../schema/operations.js';
import { createCrudRepository } from './factory.js';

/** Repository for artifacts. */
export function createArtifactsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, artifacts, artifacts.id, {});
}
