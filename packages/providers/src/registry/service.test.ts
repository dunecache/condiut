import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ValidationError } from '@conduit/shared';
import {
  closeDatabase,
  createProviderConnectionsRepository,
  createProviderDefinitionsRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
} from '@conduit/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderRegistry } from './service.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));
const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-registry-'));
  created.push(dir);
  const handle = openDatabase(resolveDataLayout(dir));
  runMigrations(handle.db, migrationsDir);
  return handle;
}

describe('provider registry', () => {
  it('keeps two same-type named connections independent', async () => {
    const handle = await boot();
    const registry = new ProviderRegistry(
      createProviderDefinitionsRepository(handle.db),
      createProviderConnectionsRepository(handle.db),
    );
    const definition = await registry.createDefinition({
      type: 'openai-compatible',
      name: 'OpenAI-compatible',
    });
    const a = await registry.createConnection({
      providerDefinitionId: definition.id,
      name: 'alpha',
      baseUrl: 'https://a/v1',
    });
    const b = await registry.createConnection({
      providerDefinitionId: definition.id,
      name: 'beta',
      baseUrl: 'https://b/v1',
    });
    expect(a.id).not.toBe(b.id);
    expect(await registry.listConnections(definition.id)).toHaveLength(2);
    expect((await registry.getConnection(a.id)).baseUrl).toBe('https://a/v1');
    await registry.updateConnection(b.id, { isDefault: true });
    expect((await registry.defaultConnection(definition.id))?.id).toBe(b.id);
    closeDatabase(handle);
  });

  it('rejects duplicate names and soft-deletes connections', async () => {
    const handle = await boot();
    const registry = new ProviderRegistry(
      createProviderDefinitionsRepository(handle.db),
      createProviderConnectionsRepository(handle.db),
    );
    const definition = await registry.createDefinition({
      type: 'openai-compatible',
      name: 'OpenAI-compatible',
    });
    const connection = await registry.createConnection({
      providerDefinitionId: definition.id,
      name: 'alpha',
    });
    await expect(
      registry.createConnection({ providerDefinitionId: definition.id, name: 'alpha' }),
    ).rejects.toThrow(ValidationError);
    await registry.deleteConnection(connection.id);
    expect((await registry.getConnection(connection.id)).status).toBe('deleted');
    closeDatabase(handle);
  });
});
