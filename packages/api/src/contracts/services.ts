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

/** Session operations the chat client needs beyond generic CRUD (M9). */
export interface ChatSessionService extends CrudService<Session, New<Session>> {
  history(id: string): Promise<Message[]>;
  rename(id: string, label: string): Promise<Session>;
  /** MVP soft delete: sets state to `closed`, which hides the conversation from lists. */
  remove(id: string): Promise<boolean>;
}

/**
 * Plain model chat — deliberately not the agent execution engine. Core owns context assembly,
 * message persistence and usage; the client only supplies an opaque request id for cancellation.
 */
export interface ChatSendInput {
  sessionId: string;
  requestId: string;
  prompt: string;
  /** Retry reuses the already-persisted user message instead of appending a duplicate. */
  userMessageId?: string;
  connectionId?: string;
  model?: string;
  parameters?: Record<string, unknown>;
}

export interface ChatSendResult {
  messageId?: string;
  text: string;
  usage: { inputTokens: number; outputTokens: number; cachedTokens: number };
  finishReason: string;
}

export interface ChatService {
  send(input: ChatSendInput): Promise<ChatSendResult>;
  cancel(requestId: string): Promise<boolean>;
}

/** Narrow write to the encrypted vault — returns only an opaque reference, never the secret. */
export interface SecretService {
  put(secret: string): Promise<{ credentialRef: string }>;
}

export interface AgentService extends CrudService<Agent, New<Agent>> {
  duplicate(id: string): Promise<Agent>;
}

export interface ApprovalRequestView {
  id: string;
  sessionId: string;
  tool: string;
  inputHash: string;
  rule: string;
  scope: 'once' | 'always-for-session';
}

export interface AgentExecutionInput {
  agentId: string;
  sessionId?: string;
  prompt: string;
  taskId?: string;
  signal?: AbortSignal;
}

export interface AgentExecutionResult {
  runId: string;
  sessionId: string;
  state: string;
  text: string;
  failureReason?: string;
}

export interface ApprovalService {
  list(): Promise<ApprovalRequestView[]>;
  approve(requestId: string, scope?: 'once' | 'always-for-session'): Promise<boolean>;
  deny(requestId: string): Promise<boolean>;
  execute(input: AgentExecutionInput): Promise<AgentExecutionResult>;
}

/** Extension surfaces and team orchestration exposed to clients (M6). */
export interface TeamService {
  list(): Promise<Array<{ id: string; name: string; managerAgentId: string }>>;
  get(id: string): Promise<{ id: string; name: string; managerAgentId: string } | undefined>;
  create(input: {
    name: string;
    managerAgentId: string;
    memberAgentIds: string[];
  }): Promise<{ id: string; name: string; managerAgentId: string }>;
  status(id: string): Promise<Array<{ agentId: string; sessionId?: string; taskState?: string }>>;
  run(id: string, objective: string): Promise<{ taskId: string; status: string }>;
}

export interface SkillService {
  summaries(): Promise<Array<{ name: string; description: string }>>;
  load(name: string): Promise<{ name: string; description: string; body: string }>;
}

export interface ToolService {
  list(): Promise<string[]>;
  loadCustom(agentId?: string): Promise<{ loaded: string[]; errors: string[] }>;
}

export interface ProjectService {
  list(): Promise<Project[]>;
  get(id: string): Promise<Project | undefined>;
  create(path: string): Promise<Project>;
  remove(id: string): Promise<boolean>;
  unregister(id: string): Promise<boolean>;
}

export interface WorkspaceService extends CrudService<Workspace, New<Workspace>> {
  assign(input: {
    projectId: string;
    worktreeName: string;
    projectPath: string;
    sessionId?: string;
    agentId?: string;
  }): Promise<Workspace>;
  info(sessionId: string): Promise<{ path: string; branch: string; status: string[] }>;
  orphans(projectId: string): Promise<{ unregisteredPaths: string[]; missingPaths: string[] }>;
  conflicts(projectId: string): Promise<{ contestedFiles: string[] }>;
  remove(id: string, discard?: boolean): Promise<boolean>;
}

export interface McpService {
  start(config: {
    name: string;
    command: string;
    args?: string[];
  }): Promise<{ name: string; status: string }>;
  status(name: string): Promise<string>;
  enable(name: string): Promise<boolean>;
  disable(name: string): Promise<boolean>;
}

/** Every service group a client may call. */
export interface ConduitApiServices {
  agents: AgentService;
  sessions: ChatSessionService;
  messages: CrudService<Message, New<Message>>;
  chat: ChatService;
  secrets: SecretService;
  tasks: CrudService<Task, New<Task>>;
  runs: CrudService<Run, New<Run>>;
  teams: TeamService;
  providers: ProviderRuntimeService;
  models: CrudService<ModelDefinition, ModelRef>;
  tools: ToolService;
  skills: SkillService;
  workspaces: WorkspaceService;
  approvals: ApprovalService;
  usage: CrudService<UsageRecord, Omit<UsageRecord, 'id'>>;
  projects: ProjectService;
  artifacts: CrudService<Artifact, New<Artifact>>;
  definitions: CrudService<ProviderDefinition, New<ProviderDefinition>>;
  mcp: McpService;
}
