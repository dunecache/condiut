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
import { BUILTIN_TOOL_NAMES } from '@conduit/tools';
import { AgentManager } from '../agents/manager.js';
import { EngineService } from '../engine/service.js';
import { ProviderService } from '../providers/service.js';
import { ProjectService } from '../projects/service.js';
import { SessionManager } from '../sessions/manager.js';
import { createWorkspaceRecovery } from '../workspaces/recovery.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));

export interface ConduitCoreOptions {
  dataDir: string;
  /** Fixture hook for provider HTTP calls (tests pass a recorded-fetch implementation). */
  fetch?: typeof globalThis.fetch;
  vault?: CredentialVault;
  adapterFactory?: ConstructorParameters<typeof ProviderService>[2]['adapterFactory'];
  /** Root used by filesystem/terminal tools until M5 worktrees replace it. */
  workspaceRoot?: string;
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
  readonly agents: AgentManager;
  readonly engine: EngineService;
  readonly workspaces: ReturnType<typeof createWorkspaceRecovery>;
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
  const agents = new AgentManager({
    db: handle.db,
    knownConnection: async (id) => {
      try {
        await registry.getConnection(id);
        return true;
      } catch {
        return false;
      }
    },
    knownTool: (name) => (BUILTIN_TOOL_NAMES as readonly string[]).includes(name),
  });
  const workspaces = createWorkspaceRecovery(handle.db);
  const engine = new EngineService({
    db: handle.db,
    events,
    agents,
    sessions,
    providers,
    workspaceRoot: options.workspaceRoot ?? resolveDataLayout(options.dataDir).root,
    workspaceInfo: (sessionId) => workspaces.info(sessionId),
  });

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
      unregister: (id: string) => projects.unregister(id),
    },
    sessions: {
      list: () => sessions.list(),
      get: (id: string) => sessions.get(id).catch(() => undefined),
      create: (input: Parameters<SessionManager['create']>[0]) => sessions.create(input),
      remove: async () => false,
    },
    agents: {
      list: () => agents.list(),
      get: (id: string) => agents.get(id).catch(() => undefined),
      create: (input: Parameters<AgentManager['create']>[0]) => agents.create(input),
      remove: (id: string) => agents.remove(id),
      duplicate: (id: string) => agents.duplicate(id),
    },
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
    workspaces: {
      list: () => workspaces.registry.list(),
      get: (id: string) => workspaces.registry.require(id).catch(() => undefined),
      assign: (input: Parameters<typeof workspaces.registry.assign>[0]) =>
        workspaces.registry.assign(input),
      remove: (id: string, discard = false) => workspaces.cleanup(id, discard).then(() => true),
      info: (sessionId: string) => workspaces.info(sessionId),
      orphans: (projectId: string) => workspaces.orphans(projectId),
      conflicts: (projectId: string) => workspaces.conflicts(projectId),
    },
    approvals: {
      list: () => engine.pendingApprovals(),
      approve: (requestId: string, scope: 'once' | 'always-for-session' = 'once') =>
        engine.resolveApproval({ requestId, decision: 'approved', scope }),
      deny: (requestId: string) =>
        engine.resolveApproval({ requestId, decision: 'denied', scope: 'once' }),
      execute: (input: Parameters<EngineService['execute']>[0]) => engine.execute(input),
    },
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
    agents,
    engine,
    workspaces,
    vault,
    eventStream: eventStream(),
    close() {
      void events.dispose();
      closeDatabase(handle);
    },
  };
}
