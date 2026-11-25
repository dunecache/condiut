import type { ConduitDatabase } from '../db/connection.js';
import { providerDefinitions } from '../schema/providers.js';
import { createCrudRepository } from './factory.js';

/** Repository for providerDefinitions. */
export function createProviderDefinitionsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, providerDefinitions, providerDefinitions.id, {});
}
