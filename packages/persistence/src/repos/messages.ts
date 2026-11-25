import type { ConduitDatabase } from '../db/connection.js';
import { messages } from '../schema/core.js';
import { createCrudRepository } from './factory.js';

/** Repository for messages. */
export function createMessagesRepository(db: ConduitDatabase) {
  return createCrudRepository(db, messages, messages.id, {});
}
