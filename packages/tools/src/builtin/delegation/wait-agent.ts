import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';

export const waitAgentInputSchema = z.object({
  sessionIds: z.array(z.string().min(1)).min(1),
  timeoutMs: z.number().int().positive().default(30_000),
});

export interface ChildResult {
  childSessionId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  finalResult: string;
  artifacts: string[];
  error?: string;
}

export interface WaitToolDeps {
  wait(sessionIds: string[], timeoutMs: number, sessionId?: string): Promise<ChildResult[]>;
}

/** agent.wait — returns structured results (including partial/failed) to the parent model. */
export function createWaitAgentTool(
  deps: WaitToolDeps,
): ToolDefinition<z.infer<typeof waitAgentInputSchema>, { children: ChildResult[] }> {
  return {
    name: 'agent.wait',
    description: 'Wait for child agents and return their structured results.',
    inputSchema: waitAgentInputSchema,
    execute: async (input, context) => ({
      children: await deps.wait(input.sessionIds, input.timeoutMs, context.sessionId),
    }),
  };
}
