import type { ConduitDatabase } from '../db/connection.js';
import { teams } from '../schema/work.js';
import { createCrudRepository } from './factory.js';

/** Repository for teams. */
export function createTeamsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, teams, teams.id, {});
}
