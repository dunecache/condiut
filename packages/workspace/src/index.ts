/**
 * Public entrypoint for @conduit/workspace.
 *
 * Git project detection, worktree lifecycle, and workspace registry types.
 */
export const PACKAGE_NAME = '@conduit/workspace' as const;

export * from './projects/index.js';
export * from './worktree/index.js';
export * from './registry/index.js';
