import { fileURLToPath } from 'node:url';
import {
  closeDatabase,
  createProviderConnectionsRepository,
  createProviderDefinitionsRepository,
  openDatabase,
  resolveDataLayout,
  runMigrations,
  type DatabaseHandle,
} from '@conduit/persistence';
import { createCredentialVault, ProviderRegistry, type CredentialVault } from '@conduit/providers';
import { EventBus } from '@conduit/runtime';
import { redactSecrets } from '@conduit/shared';
import { ProviderService } from '../providers/service.js';
import { ProjectService } from '../projects/service.js';
import { SessionManager } from '../sessions/manager.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));

export interface ConduitCoreOptions {
  dataDir: string;
  /** Fixture hook for provider HTTP calls (tests pass a recorded-fetch implementation). */
  fetch?: typeof globalThis.fetch;
  vault?: CredentialVault;
  adapterFactory?: ConstructorParameters<typeof ProviderService>[2]['adapterFactory'];
}

export interface CoreEventEnvelope {
  type: string;
  payload: unknown;
  timestamp: string;
}

export interface SimpleCrud<T = Record<string, unknown>> {
  list(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  create(input: never): Promise<T>;
  remove(id: string): Promise<boolean>;
}

function emptyCrud(): SimpleCrud {
  return {
    async list() {
      return [];
    },
    async get() {
      return undefined;
    },
    async create() {
      throw new Error('service arrives in a later milestone');
    },
    async remove() {
      return false;
    },
  };
}

/** Headless composition root: repos, services, event bus, and the API-shaped service surface. */
export interface ConduitCore {
  readonly handle: DatabaseHandle;
  readonly events: EventBus;
  readonly services: Record<string, unknown>;
  readonly registry: ProviderRegistry;
  readonly providers: ProviderService;
  readonly vault: CredentialVault;
  readonly eventStream: AsyncIterable<CoreEventEnvelope>;
  close(): void;
}

export function createConduitCore(options: ConduitCoreOptions): ConduitCore {
  const handle = openDatabase(resolveDataLayout(options.dataDir));
  runMigrations(handle.db, migrationsDir);
  const events = new EventBus();
  const vault = options.vault ?? createCredentialVault(resolveDataLayout(options.dataDir).root);
  const registry = new ProviderRegistry(
    createProviderDefinitionsRepository(handle.db),
    createProviderConnectionsRepository(handle.db),
  );
  const providerOptions = {
    dataDir: options.dataDir,
    events,
    fetch: options.fetch,
    vault,
    adapterFactory: options.adapterFactory,
  };
  const providers = new ProviderService(registry, handle.db, providerOptions);
  const projects = new ProjectService(handle.db);
  const sessions = new SessionManager(handle.db, events);

  async function* eventStream(): AsyncIterableIterator<CoreEventEnvelope> {
    const source = events.all();
    const refs = await vault.refs();
    const secrets = (await Promise.all(refs.map((ref) => vault.get(ref)))).filter(
      (secret): secret is string => typeof secret === 'string',
    );
    for await (const event of source) {
      yield redactSecrets(
        { type: event.type, payload: event.payload, timestamp: event.timestamp },
        secrets,
      );
    }
  }

  const services: Record<string, unknown> = {
    projects: {
      list: () => projects.list(),
      get: (id: string) => projects.get(id).catch(() => undefined),
      create: (input: string) => projects.register(input),
      remove: (id: string) => projects.unregister(id),
    },
    sessions: {
      list: () => sessions.list(),
      get: (id: string) => sessions.get(id).catch(() => undefined),
      create: (input: Parameters<SessionManager['create']>[0]) => sessions.create(input),
      remove: async () => false,
    },
    agents: emptyCrud(),
    messages: emptyCrud(),
    tasks: emptyCrud(),
    runs: emptyCrud(),
    teams: emptyCrud(),
    providers: {
      list: () => registry.listConnections(),
      get: (id: string) => registry.getConnection(id).catch(() => undefined),
      create: (input: Parameters<ProviderRegistry['createConnection']>[0]) =>
        registry.createConnection(input),
      remove: (id: string) => registry.deleteConnection(id).then(() => true),
      complete: (input: Parameters<ProviderService['complete']>[0]) => providers.complete(input),
      stream: (input: Parameters<ProviderService['stream']>[0]) => providers.stream(input),
      testConnection: (id: string) => providers.testConnection(id),
    },
    models: emptyCrud(),
    tools: emptyCrud(),
    skills: emptyCrud(),
    workspaces: emptyCrud(),
    approvals: emptyCrud(),
    usage: emptyCrud(),
    artifacts: emptyCrud(),
    definitions: emptyCrud(),
  };

  return {
    handle,
    events,
    services,
    registry,
    providers,
    vault,
    eventStream: eventStream(),
    close() {
      void events.dispose();
      closeDatabase(handle);
    },
  };
}
