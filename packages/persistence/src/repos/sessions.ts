import type { ConduitDatabase } from '../db/connection.js';
import { sessions } from '../schema/core.js';
import { createCrudRepository } from './factory.js';

/** Repository for sessions. */
export function createSessionsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, sessions, sessions.id, {});
}
