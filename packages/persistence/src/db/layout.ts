import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Data directory layout (AGENTS.md §8): one SQLite file plus artifacts and logs. */
export interface DataLayout {
  root: string;
  dbPath: string;
  artifactsDir: string;
  logsDir: string;
  migrationsDir: string;
}

export function resolveDataLayout(dataDir: string): DataLayout {
  return {
    root: dataDir,
    dbPath: join(dataDir, 'conduit.db'),
    artifactsDir: join(dataDir, 'artifacts'),
    logsDir: join(dataDir, 'logs'),
    migrationsDir: join(dataDir, 'migrations'),
  };
}

/** Create the data directory tree if absent. */
export function ensureDataLayout(layout: DataLayout): void {
  for (const dir of [layout.root, layout.artifactsDir, layout.logsDir]) {
    mkdirSync(dir, { recursive: true });
  }
}
