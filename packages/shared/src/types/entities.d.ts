/** Static types derived from the Zod schemas — never maintained by hand. */
import type { z } from 'zod';
import type {
  agentSchema,
  artifactSchema,
  executionStateSchema,
  messageSchema,
  modelRefSchema,
  permissionRuleSchema,
  projectSchema,
  providerConnectionSchema,
  providerDefinitionSchema,
  runSchema,
  sessionSchema,
  skillMetaSchema,
  spawnAgentInputSchema,
  taskSchema,
  taskStateSchema,
  teamMemberSchema,
  teamSchema,
  toolDefinitionMetaSchema,
  workspaceSchema,
} from '../schemas/entities.js';
export type TaskState = z.infer<typeof taskStateSchema>;
export type ExecutionState = z.infer<typeof executionStateSchema>;
export type ModelRef = z.infer<typeof modelRefSchema>;
export type PermissionRule = z.infer<typeof permissionRuleSchema>;
export type ToolDefinitionMeta = z.infer<typeof toolDefinitionMetaSchema>;
export type SkillMeta = z.infer<typeof skillMetaSchema>;
export type Agent = z.infer<typeof agentSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Message = z.infer<typeof messageSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Run = z.infer<typeof runSchema>;
export type Team = z.infer<typeof teamSchema>;
export type TeamMember = z.infer<typeof teamMemberSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type Project = z.infer<typeof projectSchema>;
export type ProviderDefinition = z.infer<typeof providerDefinitionSchema>;
export type ProviderConnection = z.infer<typeof providerConnectionSchema>;
export type SpawnAgentInput = z.infer<typeof spawnAgentInputSchema>;
export type Artifact = z.infer<typeof artifactSchema>;
//# sourceMappingURL=entities.d.ts.map
