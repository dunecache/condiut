import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { projects } from './core.js';

const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
};

export const teams = sqliteTable('teams', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  managerAgentId: text('manager_agent_id').notNull(),
  ...stamps,
});

export const teamMembers = sqliteTable('team_members', {
  teamId: text('team_id')
    .notNull()
    .references(() => teams.id),
  agentId: text('agent_id').notNull(),
  role: text('role').notNull(),
  ...stamps,
});

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id),
  path: text('path').notNull(),
  branch: text('branch').notNull(),
  agentId: text('agent_id'),
  sessionId: text('session_id'),
  readOnly: integer('read_only', { mode: 'boolean' }).notNull().default(false),
  ...stamps,
});
