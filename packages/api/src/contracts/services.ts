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

type New<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'>;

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

/** Every service group a client may call. */
export interface ConduitApiServices {
  agents: CrudService<Agent, New<Agent>>;
  sessions: CrudService<Session, New<Session>>;
  messages: CrudService<Message, New<Message>>;
  tasks: CrudService<Task, New<Task>>;
  runs: CrudService<Run, New<Run>>;
  teams: CrudService<Team, New<Team>>;
  providers: CrudService<ProviderConnection, New<ProviderConnection>>;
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
