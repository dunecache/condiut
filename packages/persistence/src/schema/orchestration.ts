import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
};

/** Parent-child session links; persisted across restarts (M4). */
export const agentChildren = sqliteTable('agent_children', {
  id: text('id').primaryKey(),
  parentSessionId: text('parent_session_id').notNull(),
  childSessionId: text('child_session_id').notNull(),
  runId: text('run_id').notNull(),
  depth: integer('depth').notNull().default(0),
  status: text('status').notNull().default('running'),
  result: text('result'),
  error: text('error'),
  ...stamps,
});

/** Aggregated outcome of a parent run's delegation (M4-LC-T2). */
export const childAggregates = sqliteTable('child_aggregates', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull(),
  aggregate: text('aggregate').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
