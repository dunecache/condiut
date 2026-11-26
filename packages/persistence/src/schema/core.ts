import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
};

export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    path: text('path').notNull(),
    defaultBranch: text('default_branch').notNull(),
    ...stamps,
  },
  (table) => [index('projects_path_idx').on(table.path)],
);

export const agents = sqliteTable('agents', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  prompt: text('prompt').notNull(),
  providerConnectionId: text('provider_connection_id').notNull(),
  model: text('model').notNull(),
  modelParameters: text('model_parameters'),
  tools: text('tools').notNull().default('[]'),
  skills: text('skills').notNull().default('[]'),
  permissions: text('permissions').notNull().default('[]'),
  executionConfig: text('execution_config'),
  managerAgentId: text('manager_agent_id'),
  parentAgentId: text('parent_agent_id'),
  status: text('status').notNull().default('active'),
  ...stamps,
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agents.id),
    workspaceId: text('workspace_id'),
    label: text('label'),
    state: text('state').notNull().default('idle'),
    ...stamps,
  },
  (table) => [index('sessions_agent_id_idx').on(table.agentId)],
);

export const messages = sqliteTable(
  'messages',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id),
    role: text('role').notNull(),
    content: text('content').notNull(),
    metadata: text('metadata').notNull().default('{}'),
    ...stamps,
  },
  (table) => [index('messages_session_id_idx').on(table.sessionId)],
);

export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),
  objective: text('objective').notNull(),
  agentId: text('agent_id'),
  teamId: text('team_id'),
  state: text('state').notNull().default('pending'),
  ...stamps,
});

export const runs = sqliteTable(
  'runs',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id),
    state: text('state').notNull().default('CREATED'),
    failureReason: text('failure_reason'),
    ...stamps,
  },
  (table) => [index('runs_task_id_idx').on(table.taskId)],
);
