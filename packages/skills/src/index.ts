/**
 * Public entrypoint for @conduit/skills.
 *
 * Markdown skill discovery and lazy loading.
 */
export const PACKAGE_NAME = '@conduit/skills' as const;

export * from './discovery/discover.js';
export * from './lazy/catalog.js';
