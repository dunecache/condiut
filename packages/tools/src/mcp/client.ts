import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { DomainError, ToolError } from '@conduit/shared';

export interface McpServerConfig {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  enabled?: boolean;
  timeoutMs?: number;
}

export interface McpToolSummary {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type McpStatus = 'stopped' | 'starting' | 'running' | 'failed';

export interface McpClientDeps {
  emitStatus?(server: string, status: McpStatus): void;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Minimal stdio MCP client (tools only — resources/prompts deferred). */
export class McpClient {
  private child?: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private buffer = '';
  private status: McpStatus = 'stopped';

  constructor(
    readonly config: McpServerConfig,
    private readonly deps: McpClientDeps = {},
  ) {}

  currentStatus(): McpStatus {
    return this.status;
  }

  async start(): Promise<void> {
    if (this.status === 'running') return;
    this.setStatus('starting');
    const child = spawn(this.config.command, this.config.args ?? [], {
      env: { ...process.env, ...(this.config.env ?? {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.consume(chunk));
    child.on('error', (error) => this.fail(error.message));
    child.on('exit', () => this.fail('MCP server exited'));
    try {
      await this.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        clientInfo: { name: 'conduit', version: '1' },
      });
      this.setStatus('running');
    } catch (error) {
      this.fail(error instanceof Error ? error.message : 'MCP initialize failed');
      throw error;
    }
  }

  async listTools(): Promise<McpToolSummary[]> {
    const result = (await this.request('tools/list', {})) as { tools?: McpToolSummary[] };
    return result.tools ?? [];
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    return this.request('tools/call', { name, arguments: args });
  }

  stop(): void {
    this.child?.kill();
    this.child = undefined;
    this.setStatus('stopped');
    this.fail('MCP server stopped');
  }

  private setStatus(status: McpStatus): void {
    this.status = status;
    this.deps.emitStatus?.(this.config.name, status);
  }

  private fail(message: string): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new ToolError(message));
    }
    this.pending.clear();
    this.child = undefined;
    if (this.status !== 'stopped') this.setStatus('failed');
  }

  private consume(chunk: string): void {
    this.buffer += chunk;
    for (;;) {
      const index = this.buffer.indexOf('\n');
      if (index < 0) break;
      const line = this.buffer.slice(0, index);
      this.buffer = this.buffer.slice(index + 1);
      if (line.trim().length === 0) continue;
      try {
        const message = JSON.parse(line) as {
          id?: number;
          result?: unknown;
          error?: { message?: string };
        };
        if (message.id === undefined) continue;
        const pending = this.pending.get(message.id);
        if (pending === undefined) continue;
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        if (message.error !== undefined)
          pending.reject(new DomainError(message.error.message ?? 'MCP error'));
        else pending.resolve(message.result ?? {});
      } catch {
        // Ignore non-JSON lines from the server.
      }
    }
  }

  private request(method: string, params: unknown): Promise<unknown> {
    if (this.child === undefined) return Promise.reject(new ToolError('MCP server is not running'));
    const id = this.nextId++;
    const timeoutMs = this.config.timeoutMs ?? 10_000;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new ToolError(`MCP request timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child?.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }
}
