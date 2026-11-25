import { fileURLToPath } from 'node:url';
import {
  closeDatabase,
  openDatabase,
  resolveDataLayout,
  runMigrations,
  type DatabaseHandle,
} from '@conduit/persistence';
import { EventBus } from '@conduit/runtime';
import { ProjectService } from '../projects/service.js';
import { SessionManager } from '../sessions/manager.js';

const migrationsDir = fileURLToPath(new URL('../../../persistence/drizzle', import.meta.url));

export interface ConduitCoreOptions {
  dataDir: string;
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
  readonly eventStream: AsyncIterable<CoreEventEnvelope>;
  close(): void;
}

export function createConduitCore(options: ConduitCoreOptions): ConduitCore {
  const handle = openDatabase(resolveDataLayout(options.dataDir));
  runMigrations(handle.db, migrationsDir);
  const events = new EventBus();
  const projects = new ProjectService(handle.db);
  const sessions = new SessionManager(handle.db, events);

  async function* eventStream(): AsyncIterableIterator<CoreEventEnvelope> {
    for await (const event of events.streamAll()) {
      yield { type: event.type, payload: event.payload, timestamp: event.timestamp };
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
    providers: emptyCrud(),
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
    eventStream: eventStream(),
    close() {
      void events.dispose();
      closeDatabase(handle);
    },
  };
}
