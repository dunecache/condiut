import type { ConduitDatabase } from '../db/connection.js';
import { providerConnections } from '../schema/providers.js';
import { createCrudRepository } from './factory.js';

/** Repository for providerConnections. */
export function createProviderConnectionsRepository(db: ConduitDatabase) {
  return createCrudRepository(db, providerConnections, providerConnections.id, {
    softDelete: { field: 'status', value: 'deleted' },
  });
}
