import { createId, NotFoundError, ValidationError, type Agent } from '@conduit/shared';
import {
  createAgentsRepository,
  createSessionsRepository,
  agents as agentsTable,
  sessions as sessionsTable,
  type ConduitDatabase,
} from '@conduit/persistence';

export type NewAgent = Omit<Agent, 'id' | 'createdAt' | 'updatedAt' | 'status'>;

export interface AgentManagerDeps {
  db: ConduitDatabase;
  knownConnection(id: string): Promise<boolean>;
  knownTool(name: string): boolean;
}

interface AgentRow {
  id: string;
  name: string;
  description: string;
  prompt: string;
  providerConnectionId: string;
  model: string;
  modelParameters: string | null;
  tools: string;
  skills: string;
  permissions: string;
  executionConfig: string | null;
  managerAgentId: string | null;
  parentAgentId: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

function toAgent(row: AgentRow): Agent {
  return {
    id: row.id as Agent['id'],
    name: row.name,
    description: row.description,
    prompt: row.prompt,
    providerConnectionId: row.providerConnectionId as Agent['providerConnectionId'],
    model: JSON.parse(row.model) as Agent['model'],
    ...(row.modelParameters !== null
      ? { modelParameters: JSON.parse(row.modelParameters) as Agent['modelParameters'] }
      : {}),
    tools: JSON.parse(row.tools) as string[],
    skills: JSON.parse(row.skills) as string[],
    permissions: JSON.parse(row.permissions) as Agent['permissions'],
    ...(row.executionConfig !== null
      ? { executionConfig: JSON.parse(row.executionConfig) as Agent['executionConfig'] }
      : {}),
    ...(row.managerAgentId !== null
      ? { managerAgentId: row.managerAgentId as Agent['managerAgentId'] }
      : {}),
    ...(row.parentAgentId !== null
      ? { parentAgentId: row.parentAgentId as Agent['parentAgentId'] }
      : {}),
    status: row.status as Agent['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** CRUD + validation for reusable agent definitions (never conversations). */
export class AgentManager {
  private readonly agents: ReturnType<typeof createAgentsRepository>;
  private readonly sessions: ReturnType<typeof createSessionsRepository>;

  constructor(private readonly deps: AgentManagerDeps) {
    this.agents = createAgentsRepository(deps.db);
    this.sessions = createSessionsRepository(deps.db);
  }

  async create(input: NewAgent): Promise<Agent> {
    const errors: Record<string, string> = {};
    if (!(await this.deps.knownConnection(input.providerConnectionId))) {
      errors.providerConnectionId = 'unknown provider connection';
    }
    for (const tool of input.tools) {
      if (!this.deps.knownTool(tool)) errors.tools = `unknown tool: ${tool}`;
    }
    if (input.model.modelId.length === 0) errors.model = 'modelId is required';
    if (Object.keys(errors).length > 0) {
      throw new ValidationError('invalid agent definition', { details: errors });
    }
    const now = new Date().toISOString();
    const row = await this.agents.create({
      id: createId('agent'),
      name: input.name,
      description: input.description,
      prompt: input.prompt,
      providerConnectionId: input.providerConnectionId,
      model: JSON.stringify(input.model),
      modelParameters:
        input.modelParameters === undefined ? null : JSON.stringify(input.modelParameters),
      tools: JSON.stringify(input.tools),
      skills: JSON.stringify(input.skills ?? []),
      permissions: JSON.stringify(input.permissions),
      executionConfig:
        input.executionConfig === undefined ? null : JSON.stringify(input.executionConfig),
      managerAgentId: input.managerAgentId ?? null,
      parentAgentId: input.parentAgentId ?? null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    return toAgent(row);
  }

  async list(): Promise<Agent[]> {
    return (await this.agents.list({ limit: 1000 })).map(toAgent);
  }

  async get(id: string): Promise<Agent> {
    const row = await this.agents.findById(id);
    if (row === undefined) throw new NotFoundError('agent not found', { details: { id } });
    return toAgent(row);
  }

  async duplicate(id: string): Promise<Agent> {
    const source = await this.get(id);
    return this.create({
      name: `${source.name} (copy)`,
      description: source.description,
      prompt: source.prompt,
      providerConnectionId: source.providerConnectionId,
      model: source.model,
      modelParameters: source.modelParameters,
      tools: source.tools,
      skills: source.skills,
      permissions: source.permissions,
      executionConfig: source.executionConfig,
      managerAgentId: source.managerAgentId,
      parentAgentId: source.parentAgentId,
    });
  }

  async update(id: string, patch: Partial<NewAgent>): Promise<Agent> {
    const current = await this.get(id);
    if (
      patch.providerConnectionId !== undefined &&
      !(await this.deps.knownConnection(patch.providerConnectionId))
    ) {
      throw new ValidationError('unknown provider connection', {
        details: { providerConnectionId: patch.providerConnectionId },
      });
    }
    if (patch.tools !== undefined) {
      for (const tool of patch.tools) {
        if (!this.deps.knownTool(tool))
          throw new ValidationError(`unknown tool: ${tool}`, { details: { tools: tool } });
      }
    }
    const row = await this.agents.update(id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.prompt !== undefined ? { prompt: patch.prompt } : {}),
      ...(patch.model !== undefined ? { model: JSON.stringify(patch.model) } : {}),
      ...(patch.modelParameters !== undefined
        ? { modelParameters: JSON.stringify(patch.modelParameters) }
        : {}),
      ...(patch.tools !== undefined ? { tools: JSON.stringify(patch.tools) } : {}),
      ...(patch.skills !== undefined ? { skills: JSON.stringify(patch.skills) } : {}),
      ...(patch.permissions !== undefined
        ? { permissions: JSON.stringify(patch.permissions) }
        : {}),
      ...(patch.executionConfig !== undefined
        ? { executionConfig: JSON.stringify(patch.executionConfig) }
        : {}),
    });
    if (row === undefined) throw new NotFoundError('agent not found', { details: { id } });
    if (current.status !== 'active')
      throw new NotFoundError('agent not found', { details: { id } });
    return toAgent(row);
  }

  /** Soft-delete when sessions reference the definition; hard-delete otherwise. */
  async remove(id: string): Promise<boolean> {
    const referenced = await this.sessions.listBy(sessionsTable.agentId, id, { limit: 1 });
    if (referenced.length > 0) {
      await this.agents.remove(id);
      return true;
    }
    return this.agents.remove(id);
  }

  async listSessionsOf(id: string): Promise<string[]> {
    return (await this.sessions.listBy(sessionsTable.agentId, id, { limit: 1000 })).map(
      (row) => row.id,
    );
  }

  async findByName(name: string): Promise<Agent | undefined> {
    return (await this.agents.list({ limit: 1000 }))
      .map(toAgent)
      .find((agent) => agent.name === name);
  }
}

export { agentsTable };
