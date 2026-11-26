import type { ConduitDatabase } from '../db/connection.js';
import { childAggregates } from '../schema/orchestration.js';
import { createCrudRepository } from './factory.js';

export function createChildAggregatesRepository(db: ConduitDatabase) {
  return createCrudRepository(db, childAggregates, childAggregates.id);
}
