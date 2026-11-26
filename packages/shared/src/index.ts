/**
 * Public entrypoint for @conduit/shared.
 *
 * Domain types, Zod schemas, IDs, and errors. No internal dependencies (AGENTS.md §5).
 */
export const PACKAGE_NAME = '@conduit/shared' as const;

export * from './ids.js';
export * from './schemas/common.js';
export * from './schemas/entities.js';
export * from './types/entities.js';
export * from './errors/index.js';
export * from './redact.js';
