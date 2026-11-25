import { z } from 'zod';
export declare const ID_PREFIXES: {
  readonly agent: 'agent';
  readonly session: 'sess';
  readonly task: 'task';
  readonly run: 'run';
  readonly team: 'team';
  readonly workspace: 'ws';
  readonly project: 'proj';
  readonly connection: 'conn';
  readonly provider: 'prov';
  readonly tool: 'tool';
  readonly skill: 'skill';
  readonly message: 'msg';
  readonly artifact: 'art';
};
export type IdKind = keyof typeof ID_PREFIXES;
export type EntityId<K extends IdKind> = `${(typeof ID_PREFIXES)[K]}_${string}`;
/** Zod schema for one ID kind; rejects IDs carrying another entity's prefix. */
export declare const idSchema: <K extends IdKind>(
  kind: K,
) => z.ZodPipe<
  z.ZodString,
  z.ZodTransform<
    Awaited<`${{
      readonly agent: 'agent';
      readonly session: 'sess';
      readonly task: 'task';
      readonly run: 'run';
      readonly team: 'team';
      readonly workspace: 'ws';
      readonly project: 'proj';
      readonly connection: 'conn';
      readonly provider: 'prov';
      readonly tool: 'tool';
      readonly skill: 'skill';
      readonly message: 'msg';
      readonly artifact: 'art';
    }[K]}_${string}`>,
    string
  >
>;
export declare const agentIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`agent_${string}`, string>
>;
export declare const sessionIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`sess_${string}`, string>
>;
export declare const taskIdSchema: z.ZodPipe<z.ZodString, z.ZodTransform<`task_${string}`, string>>;
export declare const runIdSchema: z.ZodPipe<z.ZodString, z.ZodTransform<`run_${string}`, string>>;
export declare const teamIdSchema: z.ZodPipe<z.ZodString, z.ZodTransform<`team_${string}`, string>>;
export declare const workspaceIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`ws_${string}`, string>
>;
export declare const projectIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`proj_${string}`, string>
>;
export declare const connectionIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`conn_${string}`, string>
>;
export declare const providerIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`prov_${string}`, string>
>;
export declare const toolIdSchema: z.ZodPipe<z.ZodString, z.ZodTransform<`tool_${string}`, string>>;
export declare const skillIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`skill_${string}`, string>
>;
export declare const messageIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`msg_${string}`, string>
>;
export declare const artifactIdSchema: z.ZodPipe<
  z.ZodString,
  z.ZodTransform<`art_${string}`, string>
>;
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
export declare function createId<K extends IdKind>(kind: K): EntityId<K>;
export declare function createId(kind: (typeof ID_PREFIXES)[IdKind]): string;
//# sourceMappingURL=ids.d.ts.map
