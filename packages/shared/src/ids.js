/** Prefixed entity IDs. The prefix is part of the type, so entities cannot be mixed up. */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
export const ID_PREFIXES = {
  agent: 'agent',
  session: 'sess',
  task: 'task',
  run: 'run',
  team: 'team',
  workspace: 'ws',
  project: 'proj',
  connection: 'conn',
  provider: 'prov',
  tool: 'tool',
  skill: 'skill',
  message: 'msg',
  artifact: 'art',
};
/** Zod schema for one ID kind; rejects IDs carrying another entity's prefix. */
export const idSchema = (kind) =>
  z
    .string()
    .startsWith(`${ID_PREFIXES[kind]}_`)
    .transform((value) => value);
export const agentIdSchema = idSchema('agent');
export const sessionIdSchema = idSchema('session');
export const taskIdSchema = idSchema('task');
export const runIdSchema = idSchema('run');
export const teamIdSchema = idSchema('team');
export const workspaceIdSchema = idSchema('workspace');
export const projectIdSchema = idSchema('project');
export const connectionIdSchema = idSchema('connection');
export const providerIdSchema = idSchema('provider');
export const toolIdSchema = idSchema('tool');
export const skillIdSchema = idSchema('skill');
export const messageIdSchema = idSchema('message');
export const artifactIdSchema = idSchema('artifact');
export function createId(kind) {
  const prefix = ID_PREFIXES[kind] ?? kind;
  return `${prefix}_${randomUUID()}`;
}
//# sourceMappingURL=ids.js.map
