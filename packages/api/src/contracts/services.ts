/**
 * Application API contract. Types come only from @conduit/shared so clients never import core.
 * Frozen at M1-LC-T3; later changes need join-task review (AGENTS.md §13).
 */
import type {
  Agent,
  Artifact,
  Message,
  ModelRef,
  Project,
  ProviderConnection,
  ProviderDefinition,
  Run,
  Session,
  SkillMeta,
  Task,
  Team,
  ToolDefinitionMeta,
  Workspace,
} from '@conduit/shared';

export interface CrudService<T, TCreate> {
  list(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  create(input: TCreate): Promise<T>;
  remove(id: string): Promise<boolean>;
}

export type New<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'>;

export interface ApprovalRecord {
  id: string;
  sessionId: string;
  toolName: string;
  decision: string;
}

export interface UsageRecord {
  id: string;
  sessionId: string;
  inputTokens: number;
  outputTokens: number;
}

/** Catalog entries carry an ID even though their metadata types do not. */
export interface ModelDefinition extends ModelRef {
  id: string;
}
export interface ToolDefinition extends ToolDefinitionMeta {
  id: string;
}
export interface Skill extends SkillMeta {
  id: string;
}

/** Provider runtime calls exposed alongside connection CRUD (M2). */
export interface ProviderChatInput {
  connectionId?: string;
  providerType?: string;
  model?: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }>;
  parameters?: Record<string, unknown>;
  requestConfig?: Record<string, unknown>;
  sessionId?: string;
  runId?: string;
}

export interface ProviderChatResult {
  text: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  usage: { inputTokens: number; outputTokens: number; cachedTokens: number };
  finishReason: string;
}

export interface ProviderRuntimeService extends CrudService<
  ProviderConnection,
  New<ProviderConnection>
> {
  complete(input: ProviderChatInput): Promise<ProviderChatResult>;
  stream(input: ProviderChatInput): Promise<ProviderChatResult>;
  testConnection(id: string): Promise<{ ok: boolean; message: string }>;
}

/** Every service group a client may call. */
export interface ConduitApiServices {
  agents: CrudService<Agent, New<Agent>>;
  sessions: CrudService<Session, New<Session>>;
  messages: CrudService<Message, New<Message>>;
  tasks: CrudService<Task, New<Task>>;
  runs: CrudService<Run, New<Run>>;
  teams: CrudService<Team, New<Team>>;
  providers: ProviderRuntimeService;
  models: CrudService<ModelDefinition, ModelRef>;
  tools: CrudService<ToolDefinition, ToolDefinitionMeta>;
  skills: CrudService<Skill, SkillMeta>;
  workspaces: CrudService<Workspace, New<Workspace>>;
  approvals: CrudService<ApprovalRecord, Omit<ApprovalRecord, 'id'>>;
  usage: CrudService<UsageRecord, Omit<UsageRecord, 'id'>>;
  projects: CrudService<Project, New<Project>>;
  artifacts: CrudService<Artifact, New<Artifact>>;
  definitions: CrudService<ProviderDefinition, New<ProviderDefinition>>;
}
