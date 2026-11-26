import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ToolExecutor } from '../executor/executor.js';
import { ToolRegistry } from '../registry/registry.js';
import { McpClient } from './client.js';
import { bridgeMcpTools } from './bridge.js';
import { jsonSchemaToZod } from './schema.js';
import { McpLifecycle } from './lifecycle.js';

const server = fileURLToPath(new URL('./__fixtures__/server.mjs', import.meta.url));
const config = { name: 'fixture', command: process.execPath, args: [server], timeoutMs: 15000 };

describe('MCP client and bridging', () => {
  it('converts nested JSON Schema to Zod', () => {
    const schema = jsonSchemaToZod({
      type: 'object',
      properties: {
        text: { type: 'string' },
        nested: { type: 'object', properties: { n: { type: 'number' } } },
      },
      required: ['text'],
    });
    expect(schema.safeParse({ text: 'ok' }).success).toBe(true);
    expect(schema.safeParse({ nested: { n: 1 } }).success).toBe(false);
    expect(schema.safeParse({ text: 'x', nested: { n: 2 } }).success).toBe(true);
  });

  it('lists and calls tools over stdio', async () => {
    const client = new McpClient(config);
    await client.start();
    expect((await client.listTools())[0]?.name).toBe('echo');
    expect(await client.callTool('echo', { text: 'hi' })).toMatchObject({ content: 'hi' });
    client.stop();
  });

  it('bridges tools into the registry with permission checks', async () => {
    const client = new McpClient(config);
    await client.start();
    const registry = new ToolRegistry();
    await bridgeMcpTools(client, registry, { namePrefix: 'fixture' });
    expect(registry.names()).toContain('fixture.echo');
    let denied = 0;
    const executor = new ToolExecutor({
      registry,
      history: async () => undefined,
      checkAccess: async () => {
        denied += 1;
        return { allowed: false, reason: 'denied by policy' };
      },
    });
    const result = await executor.execute(
      'fixture.echo',
      { text: 'hi' },
      { workspaceRoot: '/tmp' },
    );
    expect(result.ok).toBe(false);
    expect(denied).toBe(1);
    client.stop();
  });

  it('surfaces status changes and recovers after a server crash', async () => {
    const statuses: string[] = [];
    const lifecycle = new McpLifecycle((_server, status) => statuses.push(status));
    const client = await lifecycle.start(config);
    expect(lifecycle.status('fixture')).toBe('running');
    client.stop();
    await lifecycle.restart('fixture');
    expect(lifecycle.status('fixture')).toBe('running');
    expect(statuses).toContain('running');
    lifecycle.disable('fixture');
    expect(lifecycle.status('fixture')).toBe('stopped');
  });
});
