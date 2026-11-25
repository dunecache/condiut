import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import type { ConduitDatabase } from './connection.js';

/** Apply all pending append-only migrations. */
export function runMigrations(db: ConduitDatabase, migrationsFolder: string): void {
  migrate(db, { migrationsFolder });
}
