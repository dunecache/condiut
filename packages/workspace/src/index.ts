/**
 * Public entrypoint for @conduit/workspace.
 *
 * Git project detection and (from M5) worktree management.
 */
export const PACKAGE_NAME = '@conduit/workspace' as const;

export * from './projects/index.js';
