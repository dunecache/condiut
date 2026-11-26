import { ValidationError } from '@conduit/shared';
import type { ToolDefinition } from './definition.js';

/** Register/unregister tools. Entry point for M4 delegation, M6 custom tools and MCP. */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<unknown, unknown>>();

  register(tool: ToolDefinition<unknown, unknown>): void {
    if (this.tools.has(tool.name))
      throw new ValidationError(`tool already registered: ${tool.name}`);
    this.tools.set(tool.name, tool);
  }

  unregister(name: string): boolean {
    return this.tools.delete(name);
  }

  get(name: string): ToolDefinition<unknown, unknown> | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition<unknown, unknown>[] {
    return [...this.tools.values()];
  }

  names(): string[] {
    return [...this.tools.keys()];
  }
}
