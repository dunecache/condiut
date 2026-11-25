import { DatabaseSync } from 'node:sqlite';
import { drizzle, type NodeSQLiteDatabase } from 'drizzle-orm/node-sqlite';
import { ensureDataLayout, type DataLayout } from './layout.js';

export type ConduitDatabase = NodeSQLiteDatabase;
export interface DatabaseHandle {
  sqlite: DatabaseSync;
  db: ConduitDatabase;
  layout: DataLayout;
}

/** Open a WAL-mode SQLite database with foreign keys enforced. */
export function openDatabase(layout: DataLayout): DatabaseHandle {
  ensureDataLayout(layout);
  const sqlite = new DatabaseSync(layout.dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  return { sqlite, db: drizzle({ client: sqlite }), layout };
}

export function closeDatabase(handle: DatabaseHandle): void {
  handle.sqlite.close();
}

/** Verify pragmas on an open connection — used by acceptance tests. */
export function readPragmas(sqlite: DatabaseSync): { journalMode: string; foreignKeys: number } {
  const journalMode = sqlite.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
  const foreignKeys = sqlite.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
  return {
    journalMode: String(journalMode.journal_mode),
    foreignKeys: Number(foreignKeys.foreign_keys),
  };
}
