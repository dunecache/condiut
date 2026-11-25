/**
 * Public entrypoint for @conduit/persistence.
 *
 * SQLite/Drizzle persistence, repositories, and the artifact store.
 */
export const PACKAGE_NAME = '@conduit/persistence' as const;

export * from './db/index.js';
export * from './schema/index.js';
export * from './repos/index.js';
export * from './artifacts/index.js';
