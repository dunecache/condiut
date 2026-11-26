import {
  createId,
  type Agent,
  type IdKind,
  type ModelRef,
  type ProviderConnection,
  type SkillMeta,
  type ToolDefinitionMeta,
} from '@conduit/shared';
import type { ConduitEventEnvelope } from './events.js';
import type {
  AgentExecutionResult,
  ApprovalRequestView,
  ConduitApiServices,
  CrudService,
  ModelDefinition,
  New,
  Skill,
  ToolDefinition,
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
      sessions: inMemoryCrud('session'),
      messages: inMemoryCrud('message'),
      tasks: inMemoryCrud('task'),
      runs: inMemoryCrud('run'),
      teams: inMemoryCrud('team'),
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
      tools: inMemoryCrud<ToolDefinition, ToolDefinitionMeta>('tool'),
      skills: inMemoryCrud<Skill, SkillMeta>('skill'),
      workspaces: inMemoryCrud('workspace'),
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
      projects: inMemoryCrud('project'),
      artifacts: inMemoryCrud('artifact'),
      definitions: inMemoryCrud('provider'),
    },
    events: createStubEventStream(),
  };
}
