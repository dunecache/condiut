/**
 * Zod is the single source of truth for domain shapes (AGENTS.md §7). Static types are derived
 * in `types/entities.ts`; do not hand-maintain duplicates.
 */
import { z } from 'zod';
export declare const taskStateSchema: z.ZodEnum<{
  pending: 'pending';
  assigned: 'assigned';
  running: 'running';
  waiting: 'waiting';
  completed: 'completed';
  failed: 'failed';
  cancelled: 'cancelled';
}>;
export declare const executionStateSchema: z.ZodEnum<{
  CREATED: 'CREATED';
  QUEUED: 'QUEUED';
  RUNNING: 'RUNNING';
  STREAMING: 'STREAMING';
  WAITING_FOR_TOOL: 'WAITING_FOR_TOOL';
  WAITING_FOR_APPROVAL: 'WAITING_FOR_APPROVAL';
  WAITING_FOR_CHILD: 'WAITING_FOR_CHILD';
  COMPLETED: 'COMPLETED';
  FAILED: 'FAILED';
  CANCELLED: 'CANCELLED';
}>;
export declare const modelRefSchema: z.ZodObject<
  {
    providerType: z.ZodString;
    modelId: z.ZodString;
    displayName: z.ZodOptional<z.ZodString>;
  },
  z.core.$strip
>;
export declare const permissionRuleSchema: z.ZodObject<
  {
    tool: z.ZodString;
    effect: z.ZodEnum<{
      allow: 'allow';
      ask: 'ask';
      deny: 'deny';
    }>;
    resources: z.ZodArray<z.ZodString>;
  },
  z.core.$strip
>;
export declare const toolDefinitionMetaSchema: z.ZodObject<
  {
    name: z.ZodString;
    description: z.ZodString;
    permissionLevel: z.ZodEnum<{
      allow: 'allow';
      ask: 'ask';
      deny: 'deny';
    }>;
    inputSchemaRef: z.ZodOptional<z.ZodString>;
  },
  z.core.$strip
>;
export declare const skillMetaSchema: z.ZodObject<
  {
    name: z.ZodString;
    description: z.ZodString;
    path: z.ZodOptional<z.ZodString>;
  },
  z.core.$strip
>;
/** Reusable configuration. NOT a conversation — one agent definition can back many sessions. */
export declare const agentSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`agent_${string}`, string>>;
    name: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    prompt: z.ZodString;
    providerConnectionId: z.ZodPipe<z.ZodString, z.ZodTransform<`conn_${string}`, string>>;
    model: z.ZodObject<
      {
        providerType: z.ZodString;
        modelId: z.ZodString;
        displayName: z.ZodOptional<z.ZodString>;
      },
      z.core.$strip
    >;
    tools: z.ZodArray<z.ZodString>;
    permissions: z.ZodArray<
      z.ZodObject<
        {
          tool: z.ZodString;
          effect: z.ZodEnum<{
            allow: 'allow';
            ask: 'ask';
            deny: 'deny';
          }>;
          resources: z.ZodArray<z.ZodString>;
        },
        z.core.$strip
      >
    >;
    status: z.ZodDefault<
      z.ZodEnum<{
        active: 'active';
        archived: 'archived';
        deleted: 'deleted';
      }>
    >;
  },
  z.core.$strip
>;
/** A conversation/execution context of one agent definition. Never merge with Agent or Task. */
export declare const sessionSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`sess_${string}`, string>>;
    agentId: z.ZodPipe<z.ZodString, z.ZodTransform<`agent_${string}`, string>>;
    workspaceId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<`ws_${string}`, string>>>;
    label: z.ZodOptional<z.ZodString>;
    state: z.ZodDefault<
      z.ZodEnum<{
        idle: 'idle';
        running: 'running';
        closed: 'closed';
      }>
    >;
  },
  z.core.$strip
>;
/** One message in a session's history. */
export declare const messageSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`msg_${string}`, string>>;
    sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<`sess_${string}`, string>>;
    role: z.ZodEnum<{
      tool: 'tool';
      user: 'user';
      assistant: 'assistant';
      system: 'system';
    }>;
    content: z.ZodString;
    metadata: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
  },
  z.core.$strip
>;
/** An objective assigned to an agent or team. Has states, never messages. */
export declare const taskSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`task_${string}`, string>>;
    objective: z.ZodString;
    agentId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<`agent_${string}`, string>>>;
    teamId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<`team_${string}`, string>>>;
    state: z.ZodDefault<
      z.ZodEnum<{
        pending: 'pending';
        assigned: 'assigned';
        running: 'running';
        waiting: 'waiting';
        completed: 'completed';
        failed: 'failed';
        cancelled: 'cancelled';
      }>
    >;
  },
  z.core.$strip
>;
/** One execution attempt of a task. A task may have many runs. */
export declare const runSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`run_${string}`, string>>;
    taskId: z.ZodPipe<z.ZodString, z.ZodTransform<`task_${string}`, string>>;
    sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<`sess_${string}`, string>>;
    state: z.ZodDefault<
      z.ZodEnum<{
        CREATED: 'CREATED';
        QUEUED: 'QUEUED';
        RUNNING: 'RUNNING';
        STREAMING: 'STREAMING';
        WAITING_FOR_TOOL: 'WAITING_FOR_TOOL';
        WAITING_FOR_APPROVAL: 'WAITING_FOR_APPROVAL';
        WAITING_FOR_CHILD: 'WAITING_FOR_CHILD';
        COMPLETED: 'COMPLETED';
        FAILED: 'FAILED';
        CANCELLED: 'CANCELLED';
      }>
    >;
  },
  z.core.$strip
>;
/** Configured collection of agents with a manager. */
export declare const teamSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`team_${string}`, string>>;
    name: z.ZodString;
    managerAgentId: z.ZodPipe<z.ZodString, z.ZodTransform<`agent_${string}`, string>>;
  },
  z.core.$strip
>;
export declare const teamMemberSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    teamId: z.ZodPipe<z.ZodString, z.ZodTransform<`team_${string}`, string>>;
    agentId: z.ZodPipe<z.ZodString, z.ZodTransform<`agent_${string}`, string>>;
    role: z.ZodEnum<{
      manager: 'manager';
      member: 'member';
    }>;
  },
  z.core.$strip
>;
/** A Git/worktree execution environment bound to sessions (worktree logic arrives in M5). */
export declare const workspaceSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`ws_${string}`, string>>;
    projectId: z.ZodPipe<z.ZodString, z.ZodTransform<`proj_${string}`, string>>;
    path: z.ZodString;
    branch: z.ZodString;
  },
  z.core.$strip
>;
export declare const projectSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`proj_${string}`, string>>;
    name: z.ZodString;
    path: z.ZodString;
    defaultBranch: z.ZodString;
  },
  z.core.$strip
>;
/** How to talk to a provider type. Never use the type as a connection identifier. */
export declare const providerDefinitionSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`prov_${string}`, string>>;
    type: z.ZodString;
    name: z.ZodString;
  },
  z.core.$strip
>;
/** A named, configured instance of a ProviderDefinition. */
export declare const providerConnectionSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`conn_${string}`, string>>;
    providerDefinitionId: z.ZodPipe<z.ZodString, z.ZodTransform<`prov_${string}`, string>>;
    name: z.ZodString;
    config: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    status: z.ZodDefault<
      z.ZodEnum<{
        active: 'active';
        deleted: 'deleted';
        disabled: 'disabled';
      }>
    >;
  },
  z.core.$strip
>;
/** Delegation input: children get fresh context unless a field is explicitly omitted. */
export declare const spawnAgentInputSchema: z.ZodObject<
  {
    agentId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<`agent_${string}`, string>>>;
    prompt: z.ZodString;
    model: z.ZodOptional<
      z.ZodObject<
        {
          providerType: z.ZodString;
          modelId: z.ZodString;
          displayName: z.ZodOptional<z.ZodString>;
        },
        z.core.$strip
      >
    >;
    tools: z.ZodOptional<z.ZodArray<z.ZodString>>;
    permissions: z.ZodOptional<
      z.ZodArray<
        z.ZodObject<
          {
            tool: z.ZodString;
            effect: z.ZodEnum<{
              allow: 'allow';
              ask: 'ask';
              deny: 'deny';
            }>;
            resources: z.ZodArray<z.ZodString>;
          },
          z.core.$strip
        >
      >
    >;
    inheritContext: z.ZodDefault<z.ZodBoolean>;
  },
  z.core.$strip
>;
export declare const artifactSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
    id: z.ZodPipe<z.ZodString, z.ZodTransform<`art_${string}`, string>>;
    sha256: z.ZodString;
    path: z.ZodString;
    size: z.ZodNumber;
    mime: z.ZodString;
    ownerSessionId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<`sess_${string}`, string>>>;
    ownerRunId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<`run_${string}`, string>>>;
  },
  z.core.$strip
>;
//# sourceMappingURL=entities.d.ts.map
