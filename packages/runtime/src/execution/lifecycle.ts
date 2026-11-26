import { createId, DomainError, type ExecutionState } from '@conduit/shared';
import { createRunsRepository, type ConduitDatabase } from '@conduit/persistence';
import { EventBus } from '../events/bus.js';

/** Table-driven state machine for one execution attempt (AGENTS.md §11). */
export const ALLOWED_TRANSITIONS: Record<ExecutionState, readonly ExecutionState[]> = {
  CREATED: ['QUEUED', 'CANCELLED'],
  QUEUED: ['RUNNING', 'CANCELLED'],
  RUNNING: [
    'STREAMING',
    'WAITING_FOR_TOOL',
    'WAITING_FOR_APPROVAL',
    'WAITING_FOR_CHILD',
    'COMPLETED',
    'FAILED',
    'CANCELLED',
  ],
  STREAMING: [
    'RUNNING',
    'WAITING_FOR_TOOL',
    'WAITING_FOR_APPROVAL',
    'COMPLETED',
    'FAILED',
    'CANCELLED',
  ],
  WAITING_FOR_TOOL: ['RUNNING', 'WAITING_FOR_TOOL', 'COMPLETED', 'FAILED', 'CANCELLED'],
  WAITING_FOR_APPROVAL: ['RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'],
  WAITING_FOR_CHILD: ['RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
};

export function assertTransition(from: ExecutionState, to: ExecutionState): void {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw new DomainError(`illegal run transition ${from} -> ${to}`, { details: { from, to } });
  }
}

export interface RunState {
  id: string;
  state: ExecutionState;
  failureReason?: string;
}

/** Persist and publish every run transition; no in-memory-only state. */
export class RunLifecycle {
  private readonly repo: ReturnType<typeof createRunsRepository>;

  constructor(
    db: ConduitDatabase,
    private readonly events: EventBus,
  ) {
    this.repo = createRunsRepository(db);
  }

  async create(sessionId: string, taskId = 'task_unbound'): Promise<RunState> {
    const now = new Date().toISOString();
    const row = await this.repo.create({
      id: createId('run'),
      sessionId,
      taskId,
      state: 'CREATED',
      failureReason: null,
      createdAt: now,
      updatedAt: now,
    });
    return { id: row.id, state: 'CREATED' };
  }

  async transition(runId: string, to: ExecutionState, failureReason?: string): Promise<RunState> {
    const current = await this.repo.findById(runId);
    if (current === undefined) throw new DomainError('run not found', { details: { runId } });
    const from = current.state as ExecutionState;
    assertTransition(from, to);
    const row = await this.repo.update(runId, {
      state: to,
      ...(failureReason !== undefined ? { failureReason } : {}),
    });
    const state = (row?.state ?? to) as ExecutionState;
    this.events.publish('run.state.changed', { runId, sessionId: current.sessionId, state });
    return { id: runId, state, ...(failureReason !== undefined ? { failureReason } : {}) };
  }

  async get(runId: string): Promise<RunState> {
    const row = await this.repo.findById(runId);
    if (row === undefined) throw new DomainError('run not found', { details: { runId } });
    return {
      id: row.id,
      state: row.state as ExecutionState,
      ...(row.failureReason !== null ? { failureReason: row.failureReason } : {}),
    };
  }
}
