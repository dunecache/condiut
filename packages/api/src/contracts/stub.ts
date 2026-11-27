import {
  createId,
  type Agent,
  type IdKind,
  type ModelRef,
  type Project,
  type ProviderConnection,
  type Workspace,
} from '@conduit/shared';
import type { ConduitEventEnvelope } from './events.js';
import type {
  AgentExecutionResult,
  ApprovalRequestView,
  ConduitApiServices,
  CrudService,
  ModelDefinition,
  New,
  ProviderChatResult,
} from './services.js';

/** Minimal in-memory event stream so the contract is testable before services exist. */
export interface StubEventStream extends AsyncIterable<ConduitEventEnvelope> {
  emit(event: ConduitEventEnvelope): void;
  close(): void;
}

export function createStubEventStream(): StubEventStream {
  const queue: ConduitEventEnvelope[] = [];
  const waiters: Array<(result: IteratorResult<ConduitEventEnvelope>) => void> = [];
  let closed = false;
  const flush = (): void => {
    while (waiters.length > 0 && queue.length > 0) {
      const resolve = waiters.shift() as (r: IteratorResult<ConduitEventEnvelope>) => void;
      resolve({ value: queue.shift() as ConduitEventEnvelope, done: false });
    }
  };
  return {
    emit(event) {
      if (closed) return;
      queue.push(event);
      flush();
    },
    close() {
      closed = true;
      while (waiters.length > 0) {
        (waiters.shift() as (r: IteratorResult<ConduitEventEnvelope>) => void)({
          value: undefined,
          done: true,
        });
      }
    },
    [Symbol.asyncIterator]() {
      return {
        next: (): Promise<IteratorResult<ConduitEventEnvelope>> => {
          if (queue.length > 0)
            return Promise.resolve({ value: queue.shift() as ConduitEventEnvelope, done: false });
          if (closed) return Promise.resolve({ value: undefined, done: true });
          return new Promise((resolve) => waiters.push(resolve));
        },
      };
    },
  };
}

function inMemoryCrud<T extends { id: string }, TCreate>(prefix: IdKind): CrudService<T, TCreate> {
  const rows = new Map<string, T>();
  return {
    async list() {
      return [...rows.values()];
    },
    async get(id) {
      return rows.get(id);
    },
    async create(input) {
      const now = new Date().toISOString();
      const row = {
        ...input,
        id: createId(prefix),
        createdAt: now,
        updatedAt: now,
      } as unknown as T;
      rows.set(row.id, row);
      return row;
    },
    async remove(id) {
      return rows.delete(id);
    },
  };
}

/** Stub core: in-memory CRUD for every service group, used only by the contract tests. */
export function createStubCore(): {
  services: ConduitApiServices;
  events: StubEventStream;
} {
  return {
    services: {
      agents: {
        ...inMemoryCrud<Agent, New<Agent>>('agent'),
        async duplicate(id: string): Promise<Agent> {
          const source = await this.get(id);
          if (source === undefined) throw new Error(`agent not found: ${id}`);
          return this.create({ ...source, name: `${source.name} (copy)` } as New<Agent>);
        },
      },
      sessions: {
        ...inMemoryCrud('session'),
        async history() {
          return [];
        },
        async rename(id: string) {
          const session = await this.get(id);
          if (session === undefined) throw new Error(`session not found: ${id}`);
          return session;
        },
      },
      messages: inMemoryCrud('message'),
      chat: {
        async send(): Promise<import('./services.js').ChatSendResult> {
          throw new Error('chat requires a configured core');
        },
        async cancel() {
          return false;
        },
      },
      secrets: {
        async put() {
          return { credentialRef: 'cred_stub' };
        },
      },
      tasks: inMemoryCrud('task'),
      runs: inMemoryCrud('run'),
      providers: {
        ...inMemoryCrud<ProviderConnection, New<ProviderConnection>>('connection'),
        async complete(): Promise<ProviderChatResult> {
          throw new Error('provider runtime requires a configured core');
        },
        async stream(): Promise<ProviderChatResult> {
          throw new Error('provider runtime requires a configured core');
        },
        async testConnection(): Promise<{ ok: boolean; message: string }> {
          return { ok: false, message: 'no provider connection configured' };
        },
      },
      models: inMemoryCrud<ModelDefinition, ModelRef>('provider'),
      workspaces: {
        ...inMemoryCrud<Workspace, New<Workspace>>('workspace'),
        assign: async () => {
          throw new Error('workspaces require a configured core');
        },
        info: async () => ({ path: '', branch: '', status: [] }),
        orphans: async () => ({ unregisteredPaths: [], missingPaths: [] }),
        conflicts: async () => ({ contestedFiles: [] }),
        remove: async () => false,
      },
      approvals: {
        async list(): Promise<ApprovalRequestView[]> {
          return [];
        },
        async approve(): Promise<boolean> {
          return false;
        },
        async deny(): Promise<boolean> {
          return false;
        },
        async execute(): Promise<AgentExecutionResult> {
          throw new Error('agent execution requires a configured core');
        },
      },
      usage: inMemoryCrud('agent'),
      projects: {
        ...inMemoryCrud<Project, string>('project'),
        create: async (path: string) =>
          ({
            id: createId('project'),
            name: path.split('/').pop() ?? 'project',
            path,
            defaultBranch: 'main',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }) as Project,
        unregister: async () => false,
      },
      artifacts: inMemoryCrud('artifact'),
      definitions: inMemoryCrud('provider'),
      teams: {
        async list() {
          return [];
        },
        async get() {
          return undefined;
        },
        async create() {
          throw new Error('teams require a configured core');
        },
        async status() {
          return [];
        },
        async run() {
          throw new Error('teams require a configured core');
        },
      },
      skills: {
        async summaries() {
          return [];
        },
        async load(name: string) {
          return { name, description: '', body: '' };
        },
      },
      tools: {
        async list() {
          return [];
        },
        async loadCustom() {
          return { loaded: [], errors: [] };
        },
      },
      mcp: {
        async start(config: { name: string }) {
          return { name: config.name, status: 'running' };
        },
        async status() {
          return 'stopped';
        },
        async enable() {
          return true;
        },
        async disable() {
          return true;
        },
      },
    },
    events: createStubEventStream(),
  };
}
