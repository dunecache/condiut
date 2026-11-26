/**
 * Public entrypoint for @conduit/core.
 *
 * User-facing services: projects, sessions, agents, tasks, teams, composition root.
 */
export const PACKAGE_NAME = '@conduit/core' as const;

export * from './projects/index.js';
export * from './sessions/index.js';
export * from './composition/create-core.js';
export * from './providers/index.js';
export * from './agents/index.js';
export * from './engine/index.js';
export * from './orchestration/index.js';
export * from './workspaces/index.js';
export * from './teams/index.js';
