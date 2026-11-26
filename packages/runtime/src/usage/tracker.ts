import { randomUUID } from 'node:crypto';
import {
  createSessionsRepository,
  createUsageRecordsRepository,
  sessions as sessionsTable,
  type ConduitDatabase,
} from '@conduit/persistence';
import type { AdapterUsage } from '../llm/adapter.js';

/** Placeholder per-million-token pricing; user-editable in a later milestone. */
export type PricingTable = Record<string, { inputMicros: number; outputMicros: number }>;

export interface RecordUsageInput {
  sessionId: string;
  connectionId: string;
  model: string;
  runId?: string;
  usage: AdapterUsage;
  durationMs: number;
  retryCount?: number;
  costMicros?: number;
}

export interface UsageTotals {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costMicros: number;
}

export interface TotalsFilter {
  sessionId?: string;
  connectionId?: string;
  agentId?: string;
  since?: Date;
}

/** Append-only per-request usage with aggregates for cost views (runtime owns usage). */
export class UsageTracker {
  private readonly repo: ReturnType<typeof createUsageRecordsRepository>;

  constructor(
    private readonly db: ConduitDatabase,
    private readonly pricing: PricingTable = {},
  ) {
    this.repo = createUsageRecordsRepository(db);
  }

  async record(input: RecordUsageInput): Promise<void> {
    const now = new Date().toISOString();
    const price = this.pricing[input.model];
    const costMicros =
      input.costMicros ??
      (price === undefined
        ? 0
        : Math.round(
            (input.usage.inputTokens * price.inputMicros +
              input.usage.outputTokens * price.outputMicros) /
              1_000_000,
          ));
    await this.repo.create({
      id: `usage_${randomUUID()}`,
      sessionId: input.sessionId,
      runId: input.runId ?? null,
      providerConnectionId: input.connectionId,
      model: input.model,
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      cachedTokens: input.usage.cachedTokens,
      cost: costMicros,
      durationMs: input.durationMs,
      retryCount: input.retryCount ?? 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  async totals(filter: TotalsFilter = {}): Promise<UsageTotals> {
    let rows = await this.repo.list({ limit: 100_000 });
    if (filter.sessionId !== undefined)
      rows = rows.filter((row) => row.sessionId === filter.sessionId);
    if (filter.connectionId !== undefined) {
      rows = rows.filter((row) => row.providerConnectionId === filter.connectionId);
    }
    const since = filter.since;
    if (since !== undefined) rows = rows.filter((row) => new Date(row.createdAt) >= since);
    if (filter.agentId !== undefined) {
      const sessions = createSessionsRepository(this.db);
      const owned = await sessions.listBy(sessionsTable.agentId, filter.agentId, {
        limit: 100_000,
      });
      const sessionIds = new Set(owned.map((row) => row.id));
      rows = rows.filter((row) => sessionIds.has(row.sessionId));
    }
    return rows.reduce<UsageTotals>(
      (total, row) => ({
        requests: total.requests + 1,
        inputTokens: total.inputTokens + row.inputTokens,
        outputTokens: total.outputTokens + row.outputTokens,
        cachedTokens: total.cachedTokens + row.cachedTokens,
        costMicros: total.costMicros + row.cost,
      }),
      { requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, costMicros: 0 },
    );
  }

  /** Append-only guard: a usage row cannot be updated or deleted through its repository. */
  async assertAppendOnly(id: string): Promise<boolean> {
    try {
      await this.repo.update(id, { inputTokens: 0 });
      return false;
    } catch {
      return true;
    }
  }
}
