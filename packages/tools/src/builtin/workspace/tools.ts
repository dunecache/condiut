import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';

export interface WorkspaceInfoDeps {
  info(
    sessionId: string,
  ): Promise<{ path: string; branch: string; status: string[]; readOnly: boolean }>;
}

/** workspace.info — agent-visible face of M5 assignments (read-only sessions included). */
export function createWorkspaceInfoTool(deps: WorkspaceInfoDeps): ToolDefinition<
  { sessionId?: string },
  {
    path: string;
    branch: string;
    status: string[];
    readOnly: boolean;
  }
> {
  return {
    name: 'workspace.info',
    description: 'Report the assigned worktree directory, branch, and git status.',
    inputSchema: z.object({ sessionId: z.string().optional() }) as unknown as z.ZodType<{
      sessionId?: string;
    }>,
    execute: (input) => deps.info(input.sessionId ?? ''),
  };
}
