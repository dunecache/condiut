import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFixtureFetch, type FixtureMode } from '@conduit/providers';
import { UsageTracker } from '@conduit/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import { createConduitCore } from '../../src/index.js';

interface ProvidersLike {
  create(input: {
    providerDefinitionId: string;
    name: string;
    baseUrl: string;
    modelIds: string[];
  }): Promise<{ id: string }>;
  complete(input: {
    connectionId: string;
    model: string;
    messages: Array<{ role: 'user'; content: string }>;
  }): Promise<{ text: string }>;
  testConnection(id: string): Promise<{ ok: boolean; message: string }>;
}

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function boot(mode: FixtureMode = 'complete') {
  const dir = mkdtempSync(join(tmpdir(), 'conduit-m2-gate-'));
  created.push(dir);
  const fixture = createFixtureFetch(mode);
  return { core: createConduitCore({ dataDir: dir, fetch: fixture.fetch }), fixture };
}

async function seed(core: ReturnType<typeof boot>['core'], name: string, baseUrl: string) {
  const definition = await core.registry.createDefinition({
    type: 'openai-compatible',
    name: 'OpenAI-compatible',
  });
  const providers = core.services.providers as ProvidersLike;
  return providers.create({
    providerDefinitionId: definition.id,
    name,
    baseUrl,
    modelIds: ['gpt-5'],
  });
}

describe('M2-J1 provider gate', () => {
  it('completes a prompt on two same-type named connections (MVP criterion 1)', async () => {
    const { core, fixture } = boot();
    const alpha = await seed(core, 'alpha', 'https://alpha.example/v1');
    const beta = await seed(core, 'beta', 'https://beta.example/v1');
    const providers = core.services.providers as ProvidersLike;
    const input = { model: 'gpt-5', messages: [{ role: 'user' as const, content: 'hi' }] };

    expect((await providers.complete({ ...input, connectionId: alpha.id })).text).toBe(
      'Hello world',
    );
    expect((await providers.complete({ ...input, connectionId: beta.id })).text).toBe(
      'Hello world',
    );
    expect(fixture.calls).toHaveLength(2);
    const totals = await new UsageTracker(core.handle.db).totals();
    expect(totals.requests).toBe(2);
    expect(totals.inputTokens).toBe(10);
    await core.close();
  });

  it('reports distinct, actionable connection failures', async () => {
    const results: string[] = [];
    for (const mode of ['auth-error', 'rate-limit', 'complete'] as FixtureMode[]) {
      const { core } = boot(mode);
      const connection = await seed(core, `conn-${mode}`, 'https://fixture.example/v1');
      const providers = core.services.providers as ProvidersLike;
      results.push((await providers.testConnection(connection.id)).message);
      await core.close();
    }
    expect(results[0]).toMatch(/credential/);
    expect(results[1]).toMatch(/rate limit/i);
    expect(results[2]).toMatch(/connected/i);
    expect(new Set(results).size).toBe(3);
  });
});
