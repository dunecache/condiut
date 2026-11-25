import type { ConduitDatabase } from '../db/connection.js';
import { usageRecords } from '../schema/operations.js';
import { createCrudRepository } from './factory.js';

/** Repository for usageRecords. */
export function createUsageRecordsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, usageRecords, usageRecords.id, {
    appendOnly: true,
  });
}
