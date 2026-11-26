/**
 * Public entrypoint for @conduit/tools.
 *
 * Tool registry/executor contract, built-ins, and permission primitives.
 */
export const PACKAGE_NAME = '@conduit/tools' as const;

import { filesystemTools, gitTools, searchTools, terminalTools } from './builtin/index.js';

export * from './registry/definition.js';
export * from './registry/registry.js';
export * from './executor/executor.js';
export * from './permissions/index.js';
export * from './builtin/index.js';
export * from './custom/loader.js';
export * from './mcp/index.js';

/** Names of the built-in tools available to agent definitions. */
export const BUILTIN_TOOL_NAMES: readonly string[] = [
  ...filesystemTools,
  ...terminalTools,
  ...gitTools,
  ...searchTools,
]
  .map((tool) => tool.name)
  .concat(['agent.spawn', 'agent.wait', 'workspace.info']);
