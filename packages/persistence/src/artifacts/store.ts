import { createHash } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { createId } from '@conduit/shared';
import type { ConduitDatabase } from '../db/connection.js';
import type { DataLayout } from '../db/layout.js';
import { createArtifactsRepository } from '../repos/artifacts.js';

export interface PutArtifactInput {
  data: Buffer | string;
  mime: string;
  ownerSessionId?: string;
  ownerRunId?: string;
}

/** Content-addressed blob store under <dataDir>/artifacts with DB pointer records. */
export class ArtifactStore {
  private readonly repo: ReturnType<typeof createArtifactsRepository>;

  constructor(
    private readonly db: ConduitDatabase,
    private readonly layout: DataLayout,
  ) {
    this.repo = createArtifactsRepository(db);
  }

  /** Store bytes once by sha256 and create the pointer row. */
  async put(input: PutArtifactInput): Promise<{ id: string; sha256: string; size: number }> {
    const bytes = typeof input.data === 'string' ? Buffer.from(input.data) : input.data;
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const relPath = join(sha256.slice(0, 2), sha256.slice(2));
    const absolute = join(this.layout.artifactsDir, relPath);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, bytes, { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    const now = new Date().toISOString();
    const row = await this.repo.create({
      id: createId('art'),
      sha256,
      path: relPath,
      size: bytes.length,
      mime: input.mime,
      ownerSessionId: input.ownerSessionId ?? null,
      ownerRunId: input.ownerRunId ?? null,
      createdAt: now,
      updatedAt: now,
    });
    return { id: row.id, sha256: row.sha256, size: row.size };
  }

  /** Read a stored blob, verifying its integrity against the pointer row. */
  async get(id: string): Promise<{ data: Buffer; mime: string }> {
    const record = await this.repo.findById(id);
    if (record === undefined) throw new Error(`artifact not found: ${id}`);
    const data = await readFile(join(this.layout.artifactsDir, record.path));
    const sha256 = createHash('sha256').update(data).digest('hex');
    if (sha256 !== record.sha256) throw new Error(`artifact integrity check failed: ${id}`);
    return { data, mime: record.mime };
  }

  async stat(id: string) {
    return this.repo.findById(id);
  }

  /** Remove blobs no longer referenced by a pointer row. Never touches referenced blobs. */
  async deleteOrphans(): Promise<number> {
    const records = await this.repo.list({ limit: 100_000 });
    const referenced = new Set(records.map((record) => record.path));
    let removed = 0;
    const walk = async (dir: string): Promise<void> => {
      let entries: Dirent<string>[] = [];
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const absolute = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(absolute);
          continue;
        }
        const rel = relative(this.layout.artifactsDir, absolute);
        if (!referenced.has(rel)) {
          await rm(absolute);
          removed += 1;
        }
      }
    };
    await walk(this.layout.artifactsDir);
    return removed;
  }

  /** File size on disk for a pointer row (used by integrity tests). */
  async fileSize(id: string): Promise<number> {
    const record = await this.repo.findById(id);
    if (record === undefined) throw new Error(`artifact not found: ${id}`);
    const info = await stat(join(this.layout.artifactsDir, record.path));
    return info.size;
  }
}

export function createArtifactStore(db: ConduitDatabase, layout: DataLayout): ArtifactStore {
  return new ArtifactStore(db, layout);
}
