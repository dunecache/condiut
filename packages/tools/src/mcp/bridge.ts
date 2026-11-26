import type { ToolDefinition } from '../registry/definition.js';
import type { ToolRegistry } from '../registry/registry.js';
import { jsonSchemaToZod } from './schema.js';
import { McpClient, type McpServerConfig } from './client.js';

/** Bridge MCP tools into the M3 registry; permission checks apply via the executor. */
export async function bridgeMcpTools(
  client: McpClient,
  registry: ToolRegistry,
  options: { namePrefix?: string; enabled?: readonly string[] } = {},
): Promise<ToolDefinition<unknown, unknown>[]> {
  const tools = await client.listTools();
  const bridged: ToolDefinition<unknown, unknown>[] = [];
  for (const tool of tools) {
    const name =
      options.namePrefix === undefined ? tool.name : `${options.namePrefix}.${tool.name}`;
    if (options.enabled !== undefined && !options.enabled.includes(name)) continue;
    const definition: ToolDefinition<unknown, unknown> = {
      name,
      description: tool.description,
      inputSchema: jsonSchemaToZod(tool.inputSchema ?? { type: 'object', properties: {} }),
      execute: (input: unknown) => client.callTool(tool.name, input as Record<string, unknown>),
    };
    if (registry.get(name) === undefined) registry.register(definition);
    bridged.push(definition);
  }
  return bridged;
}

export interface McpManager {
  start(config: McpServerConfig): Promise<McpClient>;
  clients(): McpClient[];
}

export function createMcpManager(
  registry: ToolRegistry,
  emitStatus: (server: string, status: string) => void,
): McpManager {
  const clients: McpClient[] = [];
  return {
    async start(config) {
      const client = new McpClient(config, {
        emitStatus: (server, status) => emitStatus(server, status),
      });
      await client.start();
      if (config.enabled === false) return client;
      await bridgeMcpTools(client, registry, { namePrefix: config.name });
      clients.push(client);
      return client;
    },
    clients: () => clients,
  };
}
