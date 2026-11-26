import { DomainError } from '@conduit/shared';
import { McpClient, type McpServerConfig } from './client.js';

/** Server crash/restart recovery, per-server enable/disable, and status surfacing. */
export class McpLifecycle {
  private readonly clients = new Map<string, McpClient>();
  private readonly disabled = new Set<string>();

  constructor(private readonly emitStatus: (server: string, status: string) => void) {}

  async start(config: McpServerConfig): Promise<McpClient> {
    if (config.enabled === false || this.disabled.has(config.name)) {
      throw new DomainError(`MCP server is disabled: ${config.name}`);
    }
    const client = new McpClient(config, {
      emitStatus: (server, status) => this.emitStatus(server, status),
    });
    await client.start();
    this.clients.set(config.name, client);
    return client;
  }

  async restart(name: string): Promise<McpClient> {
    const existing = this.clients.get(name);
    existing?.stop();
    const config = (existing as unknown as { config?: McpServerConfig })?.config;
    if (config === undefined) throw new DomainError(`unknown MCP server: ${name}`);
    return this.start(config);
  }

  disable(name: string): void {
    this.clients.get(name)?.stop();
    this.disabled.add(name);
  }

  enable(name: string): void {
    this.disabled.delete(name);
  }

  status(name: string): string {
    return this.clients.get(name)?.currentStatus() ?? 'stopped';
  }
}
