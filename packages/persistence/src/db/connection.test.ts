import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  closeDatabase,
  openDatabase,
  readPragmas,
  resolveDataLayout,
  runMigrations,
} from './index.js';

const migrationsDir = fileURLToPath(new URL('../../drizzle', import.meta.url));
const created: string[] = [];

function freshLayout() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-db-'));
  created.push(dir);
  return resolveDataLayout(dir);
}

afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('SQLite bootstrap', () => {
  it('migrates a fresh data dir and enforces WAL and foreign keys', () => {
    const layout = freshLayout();
    const handle = openDatabase(layout);
    runMigrations(handle.db, migrationsDir);
    expect(existsSync(layout.dbPath)).toBe(true);
    expect(existsSync(layout.artifactsDir)).toBe(true);
    expect(existsSync(layout.logsDir)).toBe(true);
    expect(readPragmas(handle.sqlite)).toEqual({ journalMode: 'wal', foreignKeys: 1 });
    expect(() =>
      handle.sqlite.exec(
        "INSERT INTO sessions (id, agent_id, state, created_at, updated_at) VALUES ('sess_x','agent_missing','idle','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')",
      ),
    ).toThrow();
    closeDatabase(handle);
  });

  it('lets two connections share one file without corruption', () => {
    const layout = freshLayout();
    const first = openDatabase(layout);
    runMigrations(first.db, migrationsDir);
    const second = openDatabase(layout);
    const now = '2026-01-01T00:00:00.000Z';
    first.sqlite.exec(
      `INSERT INTO projects (id,name,path,default_branch,created_at,updated_at) VALUES ('proj_a','a','/a','main','${now}','${now}')`,
    );
    const seen = second.sqlite.prepare('SELECT count(*) AS n FROM projects').get() as { n: number };
    expect(seen.n).toBe(1);
    closeDatabase(second);
    closeDatabase(first);
  });
});
