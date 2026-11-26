import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
};

export const providerDefinitions = sqliteTable('provider_definitions', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  name: text('name').notNull(),
  ...stamps,
});

export const providerConnections = sqliteTable('provider_connections', {
  id: text('id').primaryKey(),
  providerDefinitionId: text('provider_definition_id')
    .notNull()
    .references(() => providerDefinitions.id),
  name: text('name').notNull(),
  baseUrl: text('base_url'),
  credentialRef: text('credential_ref'),
  modelIds: text('model_ids').notNull().default('[]'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  requestConfig: text('request_config').notNull().default('{}'),
  config: text('config').notNull().default('{}'),
  status: text('status').notNull().default('active'),
  ...stamps,
});
