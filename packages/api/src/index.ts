/**
 * Public entrypoint for @conduit/api.
 *
 * The only boundary between core and any UI (AGENTS.md §5).
 */
export const PACKAGE_NAME = '@conduit/api' as const;

export * from './contracts/index.js';
export * from './inprocess.js';
export * from './create-core.js';
