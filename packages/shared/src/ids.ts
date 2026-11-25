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
} as const;

export type IdKind = keyof typeof ID_PREFIXES;
export type EntityId<K extends IdKind> = `${(typeof ID_PREFIXES)[K]}_${string}`;

/** Zod schema for one ID kind; rejects IDs carrying another entity's prefix. */
export const idSchema = <K extends IdKind>(kind: K) =>
  z
    .string()
    .startsWith(`${ID_PREFIXES[kind]}_`)
    .transform((value): EntityId<K> => value as EntityId<K>);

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

export type AgentId = z.infer<typeof agentIdSchema>;
export type SessionId = z.infer<typeof sessionIdSchema>;
export type TaskId = z.infer<typeof taskIdSchema>;
export type RunId = z.infer<typeof runIdSchema>;
export type TeamId = z.infer<typeof teamIdSchema>;
export type WorkspaceId = z.infer<typeof workspaceIdSchema>;
export type ProjectId = z.infer<typeof projectIdSchema>;
export type ConnectionId = z.infer<typeof connectionIdSchema>;
export type ProviderId = z.infer<typeof providerIdSchema>;
export type ToolId = z.infer<typeof toolIdSchema>;
export type SkillId = z.infer<typeof skillIdSchema>;
export type MessageId = z.infer<typeof messageIdSchema>;
export type ArtifactId = z.infer<typeof artifactIdSchema>;

/** Create a fresh prefixed ID from an entity kind or a raw prefix. */
export function createId<K extends IdKind>(kind: K): EntityId<K>;
export function createId(kind: (typeof ID_PREFIXES)[IdKind]): string;
export function createId(kind: IdKind | string): string {
  const prefix = ID_PREFIXES[kind as IdKind] ?? kind;
  return `${prefix}_${randomUUID()}`;
}
