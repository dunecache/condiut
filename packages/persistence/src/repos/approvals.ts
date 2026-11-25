import type { ConduitDatabase } from '../db/connection.js';
import { approvals } from '../schema/operations.js';
import { createCrudRepository } from './factory.js';

/** Repository for approvals. */
export function createApprovalsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, approvals, approvals.id, {
    appendOnly: true,
  });
}
