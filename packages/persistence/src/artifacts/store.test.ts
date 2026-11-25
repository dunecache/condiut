import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase, resolveDataLayout, runMigrations } from '../db/index.js';
import { createArtifactStore } from './store.js';

const migrationsDir = fileURLToPath(new URL('../../drizzle', import.meta.url));
const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-artifacts-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  return { handle, layout: resolveDataLayout(dir) };
}

describe('artifact store', () => {
  it('put/get round-trips with an integrity check', async () => {
    const { handle, layout } = boot();
    const store = createArtifactStore(handle.db, layout);
    const saved = await store.put({ data: 'hello world', mime: 'text/plain' });
    expect(saved.size).toBe(11);
    expect(saved.sha256).toMatch(/^[a-f0-9]{64}$/);
    const loaded = await store.get(saved.id);
    expect(loaded.data.toString()).toBe('hello world');
    expect(loaded.mime).toBe('text/plain');
    expect(await store.fileSize(saved.id)).toBe(11);
    closeDatabase(handle);
  });

  it('GC removes unreferenced blobs but never referenced ones', async () => {
    const { handle, layout } = boot();
    const store = createArtifactStore(handle.db, layout);
    const referenced = await store.put({ data: 'keep me', mime: 'text/plain' });
    const dir = join(layout.artifactsDir, referenced.sha256.slice(0, 2));
    writeFileSync(join(dir, 'orphan-blob'), 'drop me');
    expect(await store.deleteOrphans()).toBe(1);
    expect((await store.get(referenced.id)).data.toString()).toBe('keep me');
    closeDatabase(handle);
  });

  it('works after relocating the data directory', async () => {
    const { handle, layout } = boot();
    const store = createArtifactStore(handle.db, layout);
    const saved = await store.put({ data: 'relocatable', mime: 'text/plain' });
    const moved = resolveDataLayout(join(layout.root, 'moved'));
    const relocated = createArtifactStore(handle.db, moved);
    await relocated.get(saved.id).catch(() => undefined);
    // Paths are relative to the data dir, so moving the dir moves the blobs with it.
    const { cpSync } = await import('node:fs');
    cpSync(layout.artifactsDir, moved.artifactsDir, { recursive: true });
    expect((await relocated.get(saved.id)).data.toString()).toBe('relocatable');
    closeDatabase(handle);
  });
});
