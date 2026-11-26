import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
};

/** Append-only: tool execution history is never updated or deleted. */
export const toolExecutions = sqliteTable('tool_executions', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  toolName: text('tool_name').notNull(),
  input: text('input').notNull().default('{}'),
  output: text('output'),
  outcome: text('outcome').notNull(),
  durationMs: integer('duration_ms').notNull().default(0),
  ...stamps,
});

/** Append-only: usage records are immutable audit data. */
export const usageRecords = sqliteTable(
  'usage_records',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    runId: text('run_id'),
    providerConnectionId: text('provider_connection_id').notNull(),
    model: text('model').notNull().default('unknown'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cachedTokens: integer('cached_tokens').notNull().default(0),
    cost: integer('cost_micros').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    retryCount: integer('retry_count').notNull().default(0),
    ...stamps,
  },
  (table) => [index('usage_session_id_idx').on(table.sessionId)],
);

/** Append-only: approval/audit log. */
export const approvals = sqliteTable('approvals', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  toolName: text('tool_name').notNull(),
  decision: text('decision').notNull(),
  requestedAt: text('requested_at').notNull(),
  resolvedAt: text('resolved_at'),
  ...stamps,
});

export const artifacts = sqliteTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    sha256: text('sha256').notNull(),
    path: text('path').notNull(),
    size: integer('size').notNull(),
    mime: text('mime').notNull(),
    ownerSessionId: text('owner_session_id'),
    ownerRunId: text('owner_run_id'),
    ...stamps,
  },
  (table) => [index('artifacts_sha256_idx').on(table.sha256)],
);
