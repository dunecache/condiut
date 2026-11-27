import { resolve } from 'node:path';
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
import {
  BUILTIN_TOOL_NAMES,
  McpLifecycle,
  bridgeMcpTools,
  enabledTools,
  loadCustomTools,
} from '@conduit/tools';
import { SkillCatalog, discoverSkills } from '@conduit/skills';
import { AgentManager } from '../agents/manager.js';
import { ChatService } from '../chat/index.js';
import { EngineService } from '../engine/service.js';
import { ProviderService } from '../providers/service.js';
import { ProjectService } from '../projects/service.js';
import { SessionManager } from '../sessions/manager.js';
import { TeamManager, TeamOrchestration } from '../teams/index.js';
import { createWorkspaceRecovery } from '../workspaces/recovery.js';

/** Locate migrations in source, from an explicit packaged path, or via the sidecar's temp dir. */
function defaultMigrationsDir(): string {
  const metaUrl = (import.meta as { url?: string }).url;
  if (typeof metaUrl === 'string' && metaUrl.length > 0) {
    return fileURLToPath(new URL('../../../persistence/drizzle', metaUrl));
  }
  return resolve(process.cwd(), 'drizzle');
}

export interface ConduitCoreOptions {
  dataDir: string;
  /** Fixture hook for provider HTTP calls (tests pass a recorded-fetch implementation). */
  fetch?: typeof globalThis.fetch;
  vault?: CredentialVault;
  adapterFactory?: ConstructorParameters<typeof ProviderService>[2]['adapterFactory'];
  /** Root used by filesystem/terminal tools until M5 worktrees replace it. */
  workspaceRoot?: string;
  /** Packaged location of the Drizzle migration folder (the sidecar materialises it in a temp dir). */
  migrationsDir?: string;
}

export interface CoreEventEnvelope {
  id?: string;
  sequence?: number;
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
  readonly chat: ChatService;
  readonly engine: EngineService;
  readonly workspaces: ReturnType<typeof createWorkspaceRecovery>;
  readonly teams: TeamManager;
  readonly teamRuns: TeamOrchestration;
  readonly vault: CredentialVault;
  readonly eventStream: AsyncIterable<CoreEventEnvelope>;
  close(): void;
}

export function createConduitCore(options: ConduitCoreOptions): ConduitCore {
  const handle = openDatabase(resolveDataLayout(options.dataDir));
  runMigrations(handle.db, options.migrationsDir ?? defaultMigrationsDir());
  // Reserved agent for plain chat sessions created by the desktop client. Sessions carry an
  // agentId FK; chat does not execute an agent, so this row is only a stable owner for history.
  const seededAt = new Date().toISOString();
  handle.sqlite
    .prepare(
      `INSERT OR IGNORE INTO agents
        (id, name, description, prompt, provider_connection_id, model, tools, skills,
         permissions, execution_config, manager_agent_id, parent_agent_id, status,
         created_at, updated_at)
       VALUES (?, 'Desktop chat', '', '', 'conn_unbound', '{}', '[]', '[]', '[]',
               NULL, NULL, NULL, 'active', ?, ?)`,
    )
    .run('agent_desktop', seededAt, seededAt);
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
    // Namespaced tools come from custom packages or MCP bridges (M6).
    knownTool: (name) =>
      (BUILTIN_TOOL_NAMES as readonly string[]).includes(name) || name.includes('.'),
  });
  const workspaces = createWorkspaceRecovery(handle.db);
  const teams = new TeamManager(handle.db);
  const mcpLifecycle = new McpLifecycle((server, status) => {
    events.publish('mcp.status.changed', { server, status: status as 'running' });
  });
  const skillCatalog = new SkillCatalog(
    discoverSkills(options.workspaceRoot ?? resolveDataLayout(options.dataDir).root).skills,
  );
  const engine = new EngineService({
    db: handle.db,
    events,
    agents,
    sessions,
    providers,
    workspaceRoot: options.workspaceRoot ?? resolveDataLayout(options.dataDir).root,
    workspaceInfo: (sessionId) => workspaces.info(sessionId),
    workspaceRootForSession: async (sessionId) => {
      const assignment = await workspaces.registry.bySession(sessionId);
      return assignment?.path ?? options.workspaceRoot ?? resolveDataLayout(options.dataDir).root;
    },
  });
  const teamRuns = new TeamOrchestration(handle.db, events, teams, engine, engine.scheduler);
  const chat = new ChatService({ sessions, providers, events });

  // Secrets added after boot through `secrets.put` are registered here synchronously, so the
  // event stream can redact them without doing filesystem IO while an event is in flight.
  const liveSecrets = new Set<string>();

  async function* eventStream(): AsyncIterableIterator<CoreEventEnvelope> {
    const source = events.all();
    const refs = await vault.refs();
    const stored = await Promise.all(refs.map((ref) => vault.get(ref)));
    for (const secret of stored) {
      if (typeof secret === 'string') liveSecrets.add(secret);
    }
    let sequence = 0;
    for await (const event of source) {
      sequence += 1;
      const envelope = { type: event.type, payload: event.payload, timestamp: event.timestamp };
      yield {
        ...redactSecrets(envelope, liveSecrets),
        id: `evt_${sequence}_${Date.now()}`,
        sequence,
      };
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
      // Soft delete: closed conversations disappear from the list but keep their history.
      list: async () => (await sessions.list()).filter((session) => session.state !== 'closed'),
      get: (id: string) => sessions.get(id).catch(() => undefined),
      create: (input: Parameters<SessionManager['create']>[0]) => sessions.create(input),
      history: (id: string) => sessions.history(id),
      rename: (id: string, label: string) => sessions.rename(id, label),
      remove: async (id: string) => {
        await sessions.close(id);
        return true;
      },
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
    teams: {
      list: () => teams.list(),
      get: (id: string) => teams.get(id).catch(() => undefined),
      create: (input: Parameters<TeamManager['create']>[0]) => teams.create(input),
      status: (id: string) => teams.status(id),
      run: (
        id: string,
        objective: string,
        constraints?: string[],
        sessionsByAgent?: ReadonlyMap<string, string>,
      ) => teamRuns.run(id, objective, constraints, sessionsByAgent),
    },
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
    chat: {
      send: (input: Parameters<ChatService['send']>[0]) => chat.send(input),
      cancel: (requestId: string) => chat.cancel(requestId),
    },
    // Only the opaque reference leaves the vault; the secret itself is never returned.
    secrets: {
      put: async (secret: string) => {
        const credentialRef = await vault.put(secret);
        liveSecrets.add(secret);
        return { credentialRef };
      },
    },
    models: emptyCrud(),
    tools: {
      list: () => engine.tools.names(),
      loadCustom: async (agentId?: string) => {
        const result = await loadCustomTools(
          options.workspaceRoot ?? resolveDataLayout(options.dataDir).root,
        );
        const enableList = agentId === undefined ? undefined : (await agents.get(agentId)).tools;
        for (const tool of enabledTools(result.tools, enableList)) {
          if (engine.tools.get(tool.name) === undefined) engine.tools.register(tool);
        }
        for (const error of result.errors) {
          events.publish('tool.call.failed', {
            runId: 'custom-tool-loader',
            tool: 'custom',
            error: {
              name: 'ValidationError',
              code: 'validation',
              message: error,
              cancelled: false,
              details: {},
            },
          });
        }
        return { loaded: result.tools.map((tool) => tool.name), errors: result.errors };
      },
    },
    skills: {
      summaries: async () => skillCatalog.summaries(),
      load: async (name: string) => {
        const skill = skillCatalog.load(name);
        return { name: skill.name, description: skill.description, body: skill.body };
      },
    },
    mcp: {
      start: async (config: { name: string; command: string; args?: string[] }) => {
        const client = await mcpLifecycle.start(config);
        for (const tool of await bridgeMcpTools(client, engine.tools, {
          namePrefix: config.name,
        })) {
          if (engine.tools.get(tool.name) === undefined) engine.tools.register(tool);
        }
        return { name: config.name, status: client.currentStatus() };
      },
      status: async (name: string) => mcpLifecycle.status(name),
      enable: async (name: string) => {
        mcpLifecycle.enable(name);
        return true;
      },
      disable: async (name: string) => {
        mcpLifecycle.disable(name);
        return true;
      },
    },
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
    definitions: {
      list: () => registry.listDefinitions(),
      get: (id: string) =>
        registry.listDefinitions().then((all) => all.find((item) => item.id === id)),
      create: (input: Parameters<ProviderRegistry['createDefinition']>[0]) =>
        registry.createDefinition(input),
      remove: async () => false,
    },
  };

  return {
    handle,
    events,
    services,
    registry,
    providers,
    agents,
    chat,
    engine,
    workspaces,
    teams,
    teamRuns,
    vault,
    eventStream: eventStream(),
    close() {
      void events.dispose();
      closeDatabase(handle);
    },
  };
}
