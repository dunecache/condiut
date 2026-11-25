import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NotFoundError } from '@conduit/shared';
import {
  closeDatabase,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { ProjectService } from './service.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-core-project-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  return handle;
}

describe('project service', () => {
  it('registers idempotently and unregisters', async () => {
    const handle = boot();
    const repoDir = mkdtempSync(join(tmpdir(), 'conduit-fixture-'));
    created.push(repoDir);
    execFileSync('git', ['init', '-q', '-b', 'main', repoDir]);
    const service = new ProjectService(handle.db);
    const first = await service.register(repoDir);
    const second = await service.register(repoDir);
    expect(second.id).toBe(first.id);
    expect(await service.list()).toHaveLength(1);
    expect(await service.unregister(first.id)).toBe(true);
    expect(await service.list()).toHaveLength(0);
    closeDatabase(handle);
  });

  it('rejects a non-Git directory with a typed error', async () => {
    const handle = boot();
    const service = new ProjectService(handle.db);
    await expect(service.register(handle.layout.root)).rejects.toThrow(NotFoundError);
    closeDatabase(handle);
  });
});
