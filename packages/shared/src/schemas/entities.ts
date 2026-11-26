/**
 * Zod is the single source of truth for domain shapes (AGENTS.md §7). Static types are derived
 * in `types/entities.ts`; do not hand-maintain duplicates.
 */
import { z } from 'zod';
import {
  agentIdSchema,
  artifactIdSchema,
  connectionIdSchema,
  messageIdSchema,
  projectIdSchema,
  providerIdSchema,
  runIdSchema,
  sessionIdSchema,
  taskIdSchema,
  teamIdSchema,
  workspaceIdSchema,
} from '../ids.js';
import { metadataSchema, timestampsSchema } from './common.js';

export const taskStateSchema = z.enum([
  'pending',
  'assigned',
  'running',
  'waiting',
  'completed',
  'failed',
  'cancelled',
]);

export const executionStateSchema = z.enum([
  'CREATED',
  'QUEUED',
  'RUNNING',
  'STREAMING',
  'WAITING_FOR_TOOL',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_CHILD',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

export const modelRefSchema = z.object({
  providerType: z.string().min(1),
  modelId: z.string().min(1),
  displayName: z.string().optional(),
});

export const permissionRuleSchema = z.object({
  tool: z.string().min(1),
  effect: z.enum(['allow', 'ask', 'deny']),
  resources: z.array(z.string()),
});

export const toolDefinitionMetaSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  permissionLevel: z.enum(['allow', 'ask', 'deny']),
  inputSchemaRef: z.string().optional(),
});

export const skillMetaSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  path: z.string().optional(),
});

export const modelParametersSchema = z.object({
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
  topP: z.number().min(0).max(1).optional(),
});

export const executionConfigSchema = z.object({
  timeoutMs: z.number().int().positive().default(60_000),
  maxIterations: z.number().int().positive().default(10),
  budgetTokens: z.number().int().nonnegative().optional(),
});

/**
 * Reusable configuration. NOT a conversation — one agent definition can back many sessions.
 * managerAgentId/parentAgentId are reserved for M4/M6 and are not used to merge runtime state.
 */
export const agentSchema = z.object({
  id: agentIdSchema,
  name: z.string().min(1),
  description: z.string().default(''),
  prompt: z.string(),
  providerConnectionId: connectionIdSchema,
  model: modelRefSchema,
  modelParameters: modelParametersSchema.optional(),
  tools: z.array(z.string()),
  skills: z.array(z.string()).optional(),
  permissions: z.array(permissionRuleSchema),
  executionConfig: executionConfigSchema.optional(),
  managerAgentId: agentIdSchema.optional(),
  parentAgentId: agentIdSchema.optional(),
  status: z.enum(['active', 'archived', 'deleted']).default('active'),
  ...timestampsSchema.shape,
});

/** A conversation/execution context of one agent definition. Never merge with Agent or Task. */
export const sessionSchema = z.object({
  id: sessionIdSchema,
  agentId: agentIdSchema,
  workspaceId: workspaceIdSchema.optional(),
  label: z.string().optional(),
  state: z.enum(['idle', 'running', 'closed']).default('idle'),
  ...timestampsSchema.shape,
});

/** One message in a session's history. */
export const messageSchema = z.object({
  id: messageIdSchema,
  sessionId: sessionIdSchema,
  role: z.enum(['user', 'assistant', 'system', 'tool']),
  content: z.string(),
  metadata: metadataSchema.default({}),
  ...timestampsSchema.shape,
});

/** An objective assigned to an agent or team. Has states, never messages. */
export const taskSchema = z.object({
  id: taskIdSchema,
  objective: z.string().min(1),
  agentId: agentIdSchema.optional(),
  teamId: teamIdSchema.optional(),
  state: taskStateSchema.default('pending'),
  ...timestampsSchema.shape,
});

/** One execution attempt of a task. A task may have many runs. */
export const runSchema = z.object({
  id: runIdSchema,
  taskId: taskIdSchema,
  sessionId: sessionIdSchema,
  state: executionStateSchema.default('CREATED'),
  ...timestampsSchema.shape,
});

/** Configured collection of agents with a manager. */
export const teamSchema = z.object({
  id: teamIdSchema,
  name: z.string().min(1),
  managerAgentId: agentIdSchema,
  ...timestampsSchema.shape,
});

export const teamMemberSchema = z.object({
  teamId: teamIdSchema,
  agentId: agentIdSchema,
  role: z.enum(['manager', 'member']),
  ...timestampsSchema.shape,
});

/** A Git/worktree execution environment bound to sessions (worktree logic arrives in M5). */
export const workspaceSchema = z.object({
  id: workspaceIdSchema,
  projectId: projectIdSchema,
  path: z.string().min(1),
  branch: z.string().min(1),
  ...timestampsSchema.shape,
});

export const projectSchema = z.object({
  id: projectIdSchema,
  name: z.string().min(1),
  path: z.string().min(1),
  defaultBranch: z.string().min(1),
  ...timestampsSchema.shape,
});

/** How to talk to a provider type. Never use the type as a connection identifier. */
export const providerDefinitionSchema = z.object({
  id: providerIdSchema,
  type: z.string().min(1),
  name: z.string().min(1),
  ...timestampsSchema.shape,
});

/** A named, configured instance of a ProviderDefinition. */
export const providerConnectionSchema = z.object({
  id: connectionIdSchema,
  providerDefinitionId: providerIdSchema,
  name: z.string().min(1),
  baseUrl: z.string().optional(),
  /** Vault credential ID — never the secret itself (AGENTS.md §12). */
  credentialRef: z.string().optional(),
  modelIds: z.array(z.string()).default([]),
  isDefault: z.boolean().default(false),
  requestConfig: metadataSchema.default({}),
  config: metadataSchema,
  status: z.enum(['active', 'disabled', 'deleted']).default('active'),
  ...timestampsSchema.shape,
});

/** Delegation input: children get fresh context unless a field is explicitly omitted. */
export const spawnAgentInputSchema = z.object({
  agentId: agentIdSchema.optional(),
  prompt: z.string().min(1),
  model: modelRefSchema.optional(),
  tools: z.array(z.string()).optional(),
  permissions: z.array(permissionRuleSchema).optional(),
  inheritContext: z.boolean().default(false),
});

export const artifactSchema = z.object({
  id: artifactIdSchema,
  sha256: z.string().length(64),
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  mime: z.string(),
  ownerSessionId: sessionIdSchema.optional(),
  ownerRunId: runIdSchema.optional(),
  ...timestampsSchema.shape,
});
