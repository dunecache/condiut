import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';

export const spawnAgentInputSchema = z.object({
  name: z.string().min(1),
  systemPrompt: z.string().min(1),
  prompt: z.string().min(1),
  providerConnectionId: z.string().optional(),
  model: z.object({ providerType: z.string(), modelId: z.string() }).optional(),
  tools: z.array(z.string()).optional(),
  permissions: z
    .array(
      z.object({
        tool: z.string(),
        effect: z.enum(['allow', 'ask', 'deny']),
        resources: z.array(z.string()),
      }),
    )
    .optional(),
  parentSessionId: z.string().min(1),
  workspaceId: z.string().optional(),
  depth: z.number().int().nonnegative().default(0),
  background: z.boolean().default(false),
});

export type SpawnAgentToolInput = z.infer<typeof spawnAgentInputSchema>;

export interface SpawnedChild {
  childSessionId: string;
  status: 'running' | 'completed';
  result?: unknown;
  error?: string;
}

export interface SpawnToolDeps {
  spawn(input: SpawnAgentToolInput, sessionId?: string): Promise<SpawnedChild>;
}

/** agent.spawn — fresh context by default; inheritance happens only via explicit fields. */
export function createSpawnAgentTool(
  deps: SpawnToolDeps,
): ToolDefinition<SpawnAgentToolInput, SpawnedChild> {
  return {
    name: 'agent.spawn',
    description: 'Spawn a child agent with its own prompt and optional provider/model.',
    inputSchema: spawnAgentInputSchema,
    execute: (input, context) => deps.spawn(input, context.sessionId),
  };
}
