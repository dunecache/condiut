import type { ConduitDatabase } from '../db/connection.js';
import { teamMembers } from '../schema/work.js';
import { createCrudRepository } from './factory.js';

/** Repository for teamMembers. */
export function createTeamMembersRepository(db: ConduitDatabase) {
  return createCrudRepository(db, teamMembers, teamMembers.teamId, {});
}
