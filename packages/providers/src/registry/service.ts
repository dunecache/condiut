import {
  createId,
  NotFoundError,
  ValidationError,
  type ProviderConnection,
  type ProviderDefinition,
} from '@conduit/shared';

export interface NewDefinition {
  type: string;
  name: string;
}

export interface NewConnection {
  providerDefinitionId: string;
  name: string;
  baseUrl?: string;
  credentialRef?: string;
  modelIds?: string[];
  isDefault?: boolean;
  requestConfig?: Record<string, unknown>;
}

export interface DefinitionRow {
  id: string;
  type: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectionRow {
  id: string;
  providerDefinitionId: string;
  name: string;
  baseUrl: string | null;
  credentialRef: string | null;
  modelIds: string;
  isDefault: boolean;
  requestConfig: string;
  config: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

/** Repositories are injected: providers must not import persistence (AGENTS.md §5). */
export interface DefinitionRepository {
  create(input: DefinitionRow): Promise<DefinitionRow>;
  list(options?: { limit?: number }): Promise<DefinitionRow[]>;
}

export interface ConnectionRepository {
  create(input: ConnectionRow): Promise<ConnectionRow>;
  list(options?: { limit?: number }): Promise<ConnectionRow[]>;
  findById(id: string): Promise<ConnectionRow | undefined>;
  update(id: string, patch: Partial<ConnectionRow>): Promise<ConnectionRow | undefined>;
  remove(id: string): Promise<boolean>;
}

function toConnection(row: ConnectionRow): ProviderConnection {
  return {
    id: row.id as ProviderConnection['id'],
    providerDefinitionId: row.providerDefinitionId as ProviderConnection['providerDefinitionId'],
    name: row.name,
    baseUrl: row.baseUrl ?? undefined,
    credentialRef: row.credentialRef ?? undefined,
    modelIds: JSON.parse(row.modelIds) as string[],
    isDefault: row.isDefault,
    requestConfig: JSON.parse(row.requestConfig) as Record<string, unknown>,
    config: JSON.parse(row.config) as Record<string, unknown>,
    status: row.status as ProviderConnection['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** ProviderDefinition vs ProviderConnection stay separate; type is never an ID (AGENTS.md §11). */
export class ProviderRegistry {
  constructor(
    private readonly definitions: DefinitionRepository,
    private readonly connections: ConnectionRepository,
  ) {}

  async createDefinition(input: NewDefinition): Promise<ProviderDefinition> {
    const now = new Date().toISOString();
    return (await this.definitions.create({
      id: createId('provider'),
      type: input.type,
      name: input.name,
      createdAt: now,
      updatedAt: now,
    })) as ProviderDefinition;
  }

  async listDefinitions(): Promise<ProviderDefinition[]> {
    return (await this.definitions.list({ limit: 1000 })) as ProviderDefinition[];
  }

  async createConnection(input: NewConnection): Promise<ProviderConnection> {
    await this.assertUniqueName(input.providerDefinitionId, input.name);
    const now = new Date().toISOString();
    if (input.isDefault === true) await this.clearDefaults(input.providerDefinitionId);
    const row = await this.connections.create({
      id: createId('connection'),
      providerDefinitionId: input.providerDefinitionId,
      name: input.name,
      baseUrl: input.baseUrl ?? null,
      credentialRef: input.credentialRef ?? null,
      modelIds: JSON.stringify(input.modelIds ?? []),
      isDefault: input.isDefault ?? false,
      requestConfig: JSON.stringify(input.requestConfig ?? {}),
      config: '{}',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    return toConnection(row);
  }

  async listConnections(providerDefinitionId?: string): Promise<ProviderConnection[]> {
    const rows = await this.connections.list({ limit: 1000 });
    return rows
      .filter(
        (row) =>
          providerDefinitionId === undefined || row.providerDefinitionId === providerDefinitionId,
      )
      .map(toConnection);
  }

  async getConnection(id: string): Promise<ProviderConnection> {
    const row = await this.connections.findById(id);
    if (row === undefined) throw new NotFoundError('connection not found', { details: { id } });
    return toConnection(row);
  }

  async updateConnection(id: string, patch: Partial<NewConnection>): Promise<ProviderConnection> {
    const current = await this.getConnection(id);
    if (patch.name !== undefined && patch.name !== current.name) {
      await this.assertUniqueName(current.providerDefinitionId, patch.name, id);
    }
    if (patch.isDefault === true) await this.clearDefaults(current.providerDefinitionId);
    const row = await this.connections.update(id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl } : {}),
      ...(patch.credentialRef !== undefined ? { credentialRef: patch.credentialRef } : {}),
      ...(patch.modelIds !== undefined ? { modelIds: JSON.stringify(patch.modelIds) } : {}),
      ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
      ...(patch.requestConfig !== undefined
        ? { requestConfig: JSON.stringify(patch.requestConfig) }
        : {}),
    });
    if (row === undefined) throw new NotFoundError('connection not found', { details: { id } });
    return toConnection(row);
  }

  async duplicateConnection(id: string, newName: string): Promise<ProviderConnection> {
    const source = await this.getConnection(id);
    return this.createConnection({
      providerDefinitionId: source.providerDefinitionId,
      name: newName,
      baseUrl: source.baseUrl,
      credentialRef: source.credentialRef,
      modelIds: source.modelIds,
      requestConfig: source.requestConfig,
    });
  }

  async deleteConnection(id: string): Promise<void> {
    await this.getConnection(id);
    await this.connections.remove(id);
  }

  async defaultConnection(providerDefinitionId: string): Promise<ProviderConnection | undefined> {
    return (await this.listConnections(providerDefinitionId)).find(
      (connection) => connection.isDefault,
    );
  }

  private async assertUniqueName(
    definitionId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = (await this.listConnections(definitionId)).filter(
      (connection) => connection.name === name && connection.id !== exceptId,
    );
    if (existing.length > 0) {
      throw new ValidationError(`connection name already exists: ${name}`, {
        details: { definitionId, name },
      });
    }
  }

  private async clearDefaults(definitionId: string): Promise<void> {
    for (const connection of await this.listConnections(definitionId)) {
      if (connection.isDefault) await this.connections.update(connection.id, { isDefault: false });
    }
  }
}
